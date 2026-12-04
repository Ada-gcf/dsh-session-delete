/**
 * Browser half of the session-delete bundle.
 *
 * Adds one destructive item to the existing Session row menu and shows a
 * confirmation dialog in the shell overlay. Confirming calls the Host through
 * the authenticated Connection RPC channel registered by `index.js`.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-session-delete',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const CHANNEL = '/api'
    const ENDPOINT = 'plugin-session-delete'
    const ICON_KEY = 'session-delete.trash'
    const TITLE_ID = 'session-delete-dialog-title'

    /** Copy for the two languages this build ships; Chinese is the default here. */
    function copy() {
      const language = String((navigator.languages && navigator.languages[0]) || navigator.language || 'en')
      if (!language.toLowerCase().startsWith('zh')) {
        return {
          menu: 'Delete session…',
          title: 'Delete this session?',
          body: (name) => `“${name}” and its local log and cache on this computer will be removed permanently. This cannot be undone.`,
          hint: 'Note: if your DSH data folder sits inside the app install directory, updating the app can wipe it too. Back up important sessions first.',
          orphan: 'Also remove leftover caches of already-deleted sessions (existing sessions are kept)',
          cancel: 'Cancel',
          confirm: 'Delete',
          deleting: 'Deleting…',
          done: (name) => `Deleted “${name}”`,
          doneOrphans: (name, count) => `Deleted “${name}” and cleaned up ${count} leftover cache file(s)`,
          queued: (name) => `“${name}” is open in this app; it will be deleted automatically the next time the app starts.`,
          failed: 'Could not delete the session',
        }
      }
      return {
        menu: '删除会话…',
        title: '删除这个会话？',
        body: (name) => `「${name}」以及它在这台电脑上的会话日志、缓存都会被永久删除，无法恢复。若该会话正开着，删除会在下次启动应用时完成。`,
        hint: '提醒：如果你把数据目录放在应用安装目录里，升级应用时可能连数据一起被清空。重要会话建议先备份 sessions 目录。',
        orphan: '同时清理其他已删除会话遗留的缓存（不影响现有会话）',
        cancel: '取消',
        confirm: '删除',
        deleting: '正在删除…',
        done: (name) => `已删除「${name}」`,
        doneOrphans: (name, count) => `已删除「${name}」，并清理了 ${count} 个残留缓存`,
        queued: (name) => `「${name}」正在使用中，已加入删除队列；下次启动应用时会自动清除它的数据。`,
        failed: '删除会话失败',
      }
    }

    /** One dialog at a time; the overlay component subscribes to this store. */
    let dialog = null
    const listeners = new Set()
    function publish(next) {
      dialog = next
      for (const listener of [...listeners]) listener()
    }
    function subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    }
    function snapshot() {
      return dialog
    }

    function focusRing() {
      return { outline: 'none' }
    }

    const styles = {
      backdrop: {
        position: 'fixed', inset: 0, zIndex: 2147483000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.42)',
      },
      panel: {
        width: 'min(400px, calc(100vw - 48px))',
        borderRadius: 12,
        padding: '18px 18px 14px',
        background: 'var(--dsw-alias-bg-elevated, #2a2a2a)',
        color: 'var(--dsw-alias-text-primary, #ededed)',
        boxShadow: '0 18px 48px rgba(0, 0, 0, 0.45)',
        border: '1px solid var(--dsw-alias-border-secondary, rgba(255, 255, 255, 0.12))',
        font: '400 13px/1.55 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
      },
      title: { font: '600 15px/1.4 inherit', marginBottom: 8 },
      body: { color: 'var(--dsw-alias-text-secondary, rgba(235, 235, 235, 0.78))', marginBottom: 10 },
      hint: { color: 'var(--dsw-alias-text-tertiary, rgba(235, 235, 235, 0.55))', fontSize: 12, marginBottom: 10 },
      check: {
        display: 'flex', alignItems: 'flex-start', gap: 6, cursor: 'pointer',
        color: 'var(--dsw-alias-text-secondary, rgba(235, 235, 235, 0.78))', fontSize: 12, marginBottom: 14,
      },
      error: { color: '#ff8585', marginBottom: 12, whiteSpace: 'pre-wrap' },
      actions: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
      button: {
        height: 30, padding: '0 14px', borderRadius: 8, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-secondary, rgba(255, 255, 255, 0.16))',
        background: 'transparent', color: 'inherit', font: 'inherit',
      },
      danger: {
        height: 30, padding: '0 14px', borderRadius: 8, cursor: 'pointer',
        border: '1px solid transparent', background: '#d93a3a', color: '#fff', font: 'inherit',
      },
    }

    /** The confirmation surface, mounted once in `shell.overlay`. */
    function DeleteDialog() {
      const state = React.useSyncExternalStore(subscribe, snapshot)
      const cancelRef = React.useRef(null)

      React.useEffect(() => {
        if (!state) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape' && !dialog?.busy) closeDialog()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => { document.removeEventListener('keydown', onKeyDown) }
      }, [state === null])

      if (!state) return null
      const text = copy()
      const disabled = state.busy === true
      return h('div', {
        style: styles.backdrop,
        onMouseDown: (event) => {
          if (event.target === event.currentTarget && !disabled) closeDialog()
        },
      }, h('div', {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': TITLE_ID,
        style: styles.panel,
      },
      h('div', { id: TITLE_ID, style: styles.title }, text.title),
      h('div', { style: styles.body }, text.body(state.displayTitle || state.sessionId)),
      h('div', { style: styles.hint }, text.hint),
      h('label', { style: styles.check },
        h('input', {
          type: 'checkbox',
          checked: state.orphan === true,
          disabled,
          onChange: (event) => {
            if (!disabled) publish({ ...state, orphan: event.target.checked })
          },
        }),
        h('span', null, text.orphan)),
      state.error ? h('div', { style: styles.error }, state.error) : null,
      h('div', { style: styles.actions },
        h('button', {
          type: 'button',
          ref: cancelRef,
          autoFocus: true,
          disabled,
          style: disabled ? { ...styles.button, opacity: 0.5 } : styles.button,
          onClick: () => { if (!disabled) closeDialog() },
        }, text.cancel),
        h('button', {
          type: 'button',
          disabled,
          style: disabled ? { ...styles.danger, opacity: 0.6, cursor: 'default' } : styles.danger,
          onClick: () => { void confirmDelete() },
        }, disabled ? text.deleting : text.confirm),
      )))
    }

    function closeDialog() {
      publish(null)
    }

    function openDialog(ctx, target) {
      publish({
        ctx,
        sessionId: target.sessionId,
        displayTitle: target.displayTitle,
        busy: false,
        error: undefined,
        orphan: false,
      })
    }

    async function confirmDelete() {
      const state = dialog
      if (!state || state.busy) return
      const text = copy()
      publish({ ...state, busy: true, error: undefined })
      let result
      try {
        result = await state.ctx.connection.rpc.call(CHANNEL, ENDPOINT, {
          sessionId: state.sessionId,
          cleanOrphanCache: state.orphan === true,
        })
      } catch (error) {
        publish({ ...state, busy: false, error: error instanceof Error ? error.message : String(error) })
        return
      }
      if (!result.ok) {
        publish({ ...state, busy: false, error: result.error.message })
        return
      }
      const value = result.value
      const name = state.displayTitle || state.sessionId
      const cleaned = typeof value?.cleanedOrphanCaches === 'number' ? value.cleanedOrphanCaches : 0
      publish(null)
      if (value?.queued) {
        state.ctx.contextMenus.notify(text.queued(name), true)
        return
      }
      try {
        await state.ctx.sessions.refresh()
      } catch {
        // A failed refresh only delays the sidebar update; the data is already gone.
      }
      state.ctx.contextMenus.notify(cleaned > 0 ? text.doneOrphans(name, cleaned) : text.done(name), true)
    }

    /** Trash glyph used by the menu row. */
    function TrashIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M4 7h16' }),
      h('path', { d: 'M9 7V5.2c0-.7.5-1.2 1.2-1.2h3.6c.7 0 1.2.5 1.2 1.2V7' }),
      h('path', { d: 'M6.2 7l.8 11.3c.1 1 .9 1.7 1.9 1.7h6.2c1 0 1.8-.7 1.9-1.7L17.8 7' }),
      h('path', { d: 'M10 11v5.2M14 11v5.2' }))
    }

    return {
      inject: ['contextMenus', 'slots', 'connection', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-delete.dialog',
          order: 900,
        }, DeleteDialog), 'session-delete: confirmation dialog')

        ctx.effect(() => ctx.slots.register({
          name: 'contextMenu.icon',
          key: ICON_KEY,
        }, TrashIcon), 'session-delete: menu icon')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session-delete.session',
          target: 'session',
          order: 700,
          resolve: (target) => [{
            id: 'delete',
            label: copy().menu,
            icon: { key: ICON_KEY },
            danger: true,
            separatorBefore: true,
            failureLabel: copy().failed,
            run: () => { openDialog(ctx, target) },
          }],
        }), 'session-delete: session menu item')
      },
    }
  },
})
