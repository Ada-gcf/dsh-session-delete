/**
 * Host half of the session-delete bundle.
 *
 * Registers one exact Fetch route on the authenticated `/api` channel and
 * deletes the selected session's own files. The location comes from the Host's
 * own persistence service (`ctx.sessionPersistence.stat/list`), so a custom
 * persistence root is honored instead of assuming a fixed data layout. Only
 * when that service is unavailable or reports nothing does the plugin fall
 * back to scanning `<DSH_HOME>/sessions`.
 *
 * A Session that is still loaded in this Host process holds its log file open,
 * so the removal may fail; those ids are queued in
 * `<DSH_HOME>/session-delete-pending.json` and swept at the next startup,
 * before any Session is loaded again.
 */
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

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
 * the JSONL persistence backend byte for byte. Used only by the fallback scan
 * and to recognize a session-owned directory.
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
  const fallbackRoot = join(home, 'sessions')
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

  /**
   * Turn one backend-reported artifact path into deletion targets. A session
   * directory named after the id takes the whole directory (all format
   * generations); anything else contributes only its own file.
   */
  async function addLocation(targets, sessionId, locationPath) {
    if (typeof locationPath !== 'string' || locationPath.length === 0) return
    let info
    try {
      info = await stat(locationPath)
    } catch {
      return
    }
    if (info.isDirectory()) {
      targets.directories.add(locationPath)
      return
    }
    const parent = dirname(locationPath)
    const encoded = encodeSegment(sessionId)
    if (basename(parent) === encoded || basename(parent) === sessionId) targets.directories.add(parent)
    else targets.files.add(locationPath)
  }

  /**
   * Resolve every persisted artifact of one session through the persistence
   * service, falling back to the default layout scan.
   * @returns {{ directories: Set<string>, files: Set<string>, cache: boolean }}
   */
  async function collectTargets(sessionId) {
    const targets = { directories: new Set(), files: new Set(), cache: false }
    const persistence = ctx.get('sessionPersistence')

    if (persistence !== undefined) {
      try {
        const snapshot = await persistence.stat(sessionId)
        await addLocation(targets, sessionId, snapshot?.location?.path)
      } catch {
        // A missing or unmaterialized Session falls through to the list probe.
      }
      if (targets.directories.size === 0 && targets.files.size === 0) {
        try {
          const snapshots = await persistence.list()
          for (const snapshot of snapshots) {
            if (snapshot?.header?.id !== sessionId) continue
            await addLocation(targets, sessionId, snapshot?.location?.path)
          }
        } catch {
          // Listing is best-effort; the default-layout scan still runs below.
        }
      }
    }

    if (targets.directories.size === 0 && targets.files.size === 0) {
      const encoded = encodeSegment(sessionId)
      let projects = []
      try {
        projects = await readdir(fallbackRoot, { withFileTypes: true })
      } catch {
        projects = []
      }
      for (const project of projects) {
        if (!project.isDirectory()) continue
        const candidate = join(fallbackRoot, project.name, encoded)
        if (await isDirectory(candidate)) targets.directories.add(candidate)
      }
    }

    const cacheFile = join(cacheRoot, `${encodeSegment(sessionId)}.json`)
    targets.cache = await isFile(cacheFile)
    targets.cacheFile = cacheFile
    return targets
  }

  /** Delete every target; returns the removed paths and whether the cache went. */
  async function removeTargets(sessionId, targets) {
    const removed = []
    for (const directory of targets.directories) {
      await rm(directory, { recursive: true, force: true })
      removed.push(directory)
    }
    for (const file of targets.files) {
      await rm(file, { force: true })
      removed.push(file)
    }
    if (targets.cache) await rm(targets.cacheFile, { force: true })
    return removed
  }

  /** @returns `undefined` when the session has no persisted artifact. */
  async function removeSessionFiles(sessionId) {
    const targets = await collectTargets(sessionId)
    if (targets.directories.size === 0 && targets.files.size === 0 && !targets.cache) return undefined
    const removed = await removeTargets(sessionId, targets)
    return { sessionId, removedPaths: removed, removedCache: targets.cache }
  }

  /**
   * Remove projection-cache files whose session no longer exists anywhere the
   * Host can see. Live and persisted sessions keep theirs.
   * @returns the removed cache file names.
   */
  async function cleanOrphanCaches() {
    const known = new Set()
    const persistence = ctx.get('sessionPersistence')
    if (persistence === undefined) return []
    try {
      for (const snapshot of await persistence.list()) {
        if (typeof snapshot?.header?.id === 'string') known.add(snapshot.header.id)
      }
    } catch {
      return []
    }
    const sessions = ctx.get('sessions')
    if (sessions !== undefined) {
      try {
        for (const session of sessions.list()) {
          if (typeof session?.id === 'string') known.add(session.id)
        }
      } catch {
        // A store without listing only narrows the known set; persisted ids still protect.
      }
    }
    const knownSegments = new Set([...known].map(encodeSegment))
    let entries = []
    try {
      entries = await readdir(cacheRoot)
    } catch {
      return []
    }
    const removed = []
    for (const name of entries) {
      if (!name.endsWith('.json')) continue
      const segment = name.slice(0, -'.json'.length)
      if (knownSegments.has(segment)) continue
      await rm(join(cacheRoot, name), { force: true })
      removed.push(name)
    }
    return removed
  }

  // Complete deletions queued by an earlier run before any Session can be
  // opened again in this process.
  async function sweepPending() {
    const pending = await readPending()
    if (pending.length === 0) return
    const remaining = []
    for (const id of pending) {
      if (!ID_PATTERN.test(id)) continue
      try {
        await removeSessionFiles(id)
      } catch (error) {
        if (!BUSY_CODES.has(error?.code)) ctx.logger?.warn?.(`session-delete: retrying ${id} later: ${String(error)}`)
        remaining.push(id)
      }
    }
    await writePending(remaining)
  }

  // Wait for the persistence service so the startup sweep can resolve custom roots.
  ctx.inject(['sessionPersistence'], () => { void sweepPending() })

  /** Delete now, or queue when this process still holds the log open. */
  async function deleteOrQueue(payload) {
    const sessionId = payload?.sessionId
    if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) {
      return failed('session-delete/invalid-id', '会话 id 不合法')
    }
    const cleanOrphans = payload?.cleanOrphanCache === true

    const sessions = ctx.get('sessions')
    const live = sessions?.get?.(sessionId) !== undefined
    const finish = async (result) => {
      if (cleanOrphans && result.ok === true && typeof result.value === 'object' && result.value !== null) {
        result.value.cleanedOrphanCaches = (await cleanOrphanCaches()).length
      }
      return result
    }

    if (!live) {
      const removed = await removeSessionFiles(sessionId)
      if (removed === undefined) {
        return failed('session-delete/not-found', '找不到该会话的本机数据，可能已经被删除。', { sessionId })
      }
      ctx.emit('api-session/removed', sessionId)
      return finish(succeeded(removed))
    }

    // A loaded Session may still hold its log open (Windows refuses the
    // removal) or may append later and recreate it. Try now, and always keep a
    // startup sweep queued as the safety net for either case.
    let removed
    try {
      removed = await removeSessionFiles(sessionId)
    } catch (error) {
      if (!BUSY_CODES.has(error?.code)) throw error
      removed = undefined
    }
    await queue(sessionId)
    if (removed !== undefined) {
      ctx.emit('api-session/removed', sessionId)
      return finish(succeeded({ ...removed, queuedSweep: true }))
    }
    return finish(succeeded({ sessionId, queued: true, reason: 'in-use' }))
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
