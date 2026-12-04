/**
 * Host half of the session-delete bundle.
 *
 * Registers one exact Fetch route on the authenticated `/api` channel and
 * deletes the selected session's own files under the Harness home.
 *
 * The session log directory is `<DSH_HOME>/sessions/<project-key>/<encoded-id>/`,
 * its projection cache is `<DSH_HOME>/storages/session_projcache/sessions/<encoded-id>.json`.
 * Both are addressed by re-implementing the persistence backend's path-segment
 * escape, so an id that needed escaping still resolves to the same directory.
 *
 * A Session that is still loaded in this Host process holds its log file open,
 * so Windows refuses to remove it. Those ids are queued in
 * `<DSH_HOME>/session-delete-pending.json` and swept at the next startup,
 * before any Session is loaded again.
 */
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Stable Cordis plugin name. */
export const name = 'session-delete'

/** The Host registry this plugin answers through. */
export const inject = ['connection']

/** Exact Fetch route on the authenticated shared channel. */
const ROUTE_PATH = '/api/plugin-session-delete'

/** The endpoint name the browser sends inside the RPC envelope. */
const ENDPOINT = 'plugin-session-delete'

/** Conservative id shape: no separators, no dots-only, bounded length. */
const ID_PATTERN = /^[A-Za-z0-9._-]{1,200}$/

/** Windows file-lock failures that mean "still open in this process". */
const BUSY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES'])

/**
 * Escape one arbitrary string into a single filesystem-safe segment, matching
 * the JSONL persistence backend byte for byte.
 * @param {string} raw - session id.
 * @returns {string} the escaped segment.
 */
function encodeSegment(raw) {
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index)
    const character = String.fromCharCode(code)
    out += character !== '~' && /^[A-Za-z0-9._-]$/.test(character)
      ? character
      : `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

/** @returns {{ ok: true, value: unknown }} */
function succeeded(value) {
  return { ok: true, value }
}

/** @returns {{ ok: false, error: { code: string, message: string, details: object } }} */
function failed(code, message, details = {}) {
  return { ok: false, error: { code, message, details } }
}

/** @returns whether `candidate` is an existing directory. */
async function isDirectory(candidate) {
  try {
    return (await stat(candidate)).isDirectory()
  } catch {
    return false
  }
}

/** @returns whether `candidate` is an existing file. */
async function isFile(candidate) {
  try {
    return (await stat(candidate)).isFile()
  } catch {
    return false
  }
}

/** @returns a JSON response carrying one Connection envelope. */
function envelope(rpcId, result, status = 200) {
  return new Response(JSON.stringify({ type: 'server-response', rpcId, result }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 */
export async function apply(ctx) {
  const home = (process.env.DSH_HOME ?? '').trim() || join(homedir(), '.dsh')
  const sessionsRoot = join(home, 'sessions')
  const cacheRoot = join(home, 'storages', 'session_projcache', 'sessions')
  const pendingFile = join(home, 'session-delete-pending.json')

  /** Read ids waiting for the next startup. */
  async function readPending() {
    try {
      const parsed = JSON.parse(await readFile(pendingFile, 'utf8'))
      return Array.isArray(parsed?.ids) ? parsed.ids.filter(id => typeof id === 'string') : []
    } catch {
      return []
    }
  }

  /** Persist ids waiting for the next startup (empty list removes the file). */
  async function writePending(ids) {
    if (ids.length === 0) {
      await rm(pendingFile, { force: true })
      return
    }
    const temporary = `${pendingFile}.tmp`
    await writeFile(temporary, JSON.stringify({ ids }, null, 2), 'utf8')
    await rename(temporary, pendingFile)
  }

  /** Queue one id for the next startup. */
  async function queue(sessionId) {
    const ids = await readPending()
    if (!ids.includes(sessionId)) {
      ids.push(sessionId)
      await writePending(ids)
    }
  }

  /** Delete every persisted artifact of one session id. */
  async function removeFiles(sessionId) {
    const encoded = encodeSegment(sessionId)
    const directories = []
    let projects = []
    try {
      projects = await readdir(sessionsRoot, { withFileTypes: true })
    } catch {
      projects = []
    }
    for (const project of projects) {
      if (!project.isDirectory()) continue
      const candidate = join(sessionsRoot, project.name, encoded)
      if (await isDirectory(candidate)) directories.push(candidate)
    }
    const cacheFile = join(cacheRoot, `${encoded}.json`)
    const cacheExists = await isFile(cacheFile)

    if (directories.length === 0 && !cacheExists) return undefined

    const removedDirectories = []
    for (const directory of directories) {
      await rm(directory, { recursive: true, force: true })
      removedDirectories.push(directory)
    }
    if (cacheExists) await rm(cacheFile, { force: true })
    return { sessionId, removedDirectories, removedCache: cacheExists }
  }

  // Complete deletions queued by an earlier run before any Session can be
  // opened again in this process.
  const pending = await readPending()
  if (pending.length > 0) {
    const remaining = []
    for (const id of pending) {
      if (!ID_PATTERN.test(id)) continue
      try {
        await removeFiles(id)
      } catch (error) {
        if (!BUSY_CODES.has(error?.code)) ctx.logger?.warn?.(`session-delete: retrying ${id} later: ${String(error)}`)
        remaining.push(id)
      }
    }
    await writePending(remaining)
  }

  /** Delete now, or queue when this process still holds the log open. */
  async function deleteOrQueue(payload) {
    const sessionId = payload?.sessionId
    if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) {
      return failed('session-delete/invalid-id', '会话 id 不合法')
    }

    // A loaded Session still owns its writer claim; remove its files only when
    // this process no longer holds them.
    const sessions = ctx.get('sessions')
    const live = sessions?.get?.(sessionId) !== undefined

    if (!live) {
      const removed = await removeFiles(sessionId)
      if (removed === undefined) {
        return failed('session-delete/not-found', '找不到该会话的本机数据，可能已经被删除。', { sessionId })
      }
      ctx.emit('api-session/removed', sessionId)
      return succeeded(removed)
    }

    // A loaded Session may still hold its log open (Windows refuses the
    // removal) or may append later and recreate it. Try now, and always keep a
    // startup sweep queued as the safety net for either case.
    let removed
    try {
      removed = await removeFiles(sessionId)
    } catch (error) {
      if (!BUSY_CODES.has(error?.code)) throw error
      removed = undefined
    }
    await queue(sessionId)
    if (removed !== undefined) {
      ctx.emit('api-session/removed', sessionId)
      return succeeded({ ...removed, queuedSweep: true })
    }
    return succeeded({ sessionId, queued: true, reason: 'in-use' })
  }

  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let body
      try {
        body = await request.json()
      } catch {
        return envelope('invalid-request', failed('gateway/bad-request', 'body is not JSON'), 400)
      }
      if (body?.type !== 'client-request' || typeof body.rpcId !== 'string') {
        return envelope('invalid-request', failed('gateway/bad-request', 'invalid envelope'), 400)
      }
      if (body.method !== ENDPOINT) {
        return envelope(body.rpcId, failed('gateway/bad-request', `unknown method ${JSON.stringify(body.method)}`), 400)
      }
      try {
        return envelope(body.rpcId, await deleteOrQueue(body.payload))
      } catch (error) {
        return envelope(body.rpcId, failed('session-delete/internal', error instanceof Error ? error.message : String(error)))
      }
    },
  }), 'session-delete: authenticated api route')
}
