/**
 * Mentix for DeepSeek Harness — Client half.
 *
 * A compact bar above the composer opens the share panel for the current
 * Session: approve a pending invite (and choose read/comment vs. two-way),
 * copy the invite link, read the thread, reply, or ask the agent to answer.
 * All state comes from the package's Host half over the same-origin
 * /mentix/api routes; this module never touches the page outside its own slot.
 */
window.__ModuleLoader__.load({
  id: '@mentix/dsh',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const useState = React.useState
    const useEffect = React.useEffect
    const useRef = React.useRef

    const CLIENT_VERSION = '0.2.3'

    const DICTS = {
      zh: {
        title: '共享会话',
        subtitle: '把真实的人请进这个会话，共享上下文并一起对话',
        empty: '还没有共享会话。在对话里让 AI 邀请一个人，例如「把 Bob 拉进来看看这份方案」。',
        needsOk: '待确认',
        joined: '共享中',
        opened: '对方已打开',
        waitingOpen: '等待对方打开',
        ended: '已结束',
        preview: '预览将共享的内容',
        send: '确认共享',
        cancel: '取消',
        copy: '复制链接',
        copied: '已复制',
        reply: '发送',
        nudge: '让 AI 回应',
        nudgeDone: 'AI 已经收到',
        close: '结束共享',
        modeCopy: '只读 · 留言',
        modeEdit: '可对话 · AI 回应',
        messages: '条消息',
        newReplies: '条新回复',
        bar: '共享会话',
        noLink: '邀请服务未启动，请检查端口是否被占用。',
        hint: '同一网络的小伙伴直接打开链接；远程请用内网穿透转发这个端口。',
        guest: '对方',
        host: '发起人',
        ai: 'AI',
        system: '系统',
        approveHint: '确认后链接才会生效，对方看到的正是下面的预览；此后这个会话的新对话也会持续同步，直到你结束共享。',
        linkHint: '复制链接发给对方。对方打开之前，这条链接不会显示任何内容。',
        threadEmpty: '还没有消息。',
        compose: '在这里留言…',
        you: '你',
      },
      en: {
        title: 'Shared session',
        subtitle: 'Invite a real person in, share context, and talk together',
        empty: 'No shared sessions yet. Ask the agent to invite someone, e.g. "Bring Bob in to look at this plan".',
        needsOk: 'Needs your OK',
        joined: 'Sharing',
        opened: 'They joined',
        waitingOpen: 'Waiting for them to open',
        ended: 'Ended',
        preview: 'Preview what will be shared',
        send: 'Confirm',
        cancel: 'Cancel',
        copy: 'Copy link',
        copied: 'Copied',
        reply: 'Send',
        nudge: 'Ask the AI',
        nudgeDone: 'The AI was notified',
        close: 'End sharing',
        modeCopy: 'Read + comment',
        modeEdit: 'Two-way with AI',
        messages: 'messages',
        newReplies: 'new',
        bar: 'Shared session',
        noLink: 'The invite server is not running. Check whether its port is taken.',
        hint: 'People on your network can open the link directly; for remote people, forward this port through a tunnel.',
        guest: 'Guest',
        host: 'Host',
        ai: 'AI',
        system: 'System',
        approveHint:
          'The link only works after you confirm, and it shows exactly this preview. Later messages in this session keep syncing until you end the share.',
        linkHint: 'Copy the link and send it to them. Until they open it, the link shows nothing.',
        threadEmpty: 'No messages yet.',
        compose: 'Write a comment…',
        you: 'You',
      },
    }

    const CSS = `
.mx-root { width: 100%; font-size: 13px; }
.mx-bar { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 10px; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; text-align: left; }
.mx-bar:hover { border-color: var(--dsw-alias-border-l2); }
.mx-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); flex: none; }
.mx-dot.idle { background: var(--dsw-alias-state-idle-primary); }
.mx-strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.mx-spacer { flex: 1; }
.mx-badge { border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 600; }
.mx-badge.warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent); }
.mx-badge.info { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.mx-panel { margin-top: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 10px; max-height: 52vh; overflow-y: auto; }
.mx-head { display: flex; align-items: baseline; gap: 8px; }
.mx-head h3 { margin: 0; font-size: 14px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.mx-head span { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.mx-close { margin-left: auto; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 16px; line-height: 1; padding: 2px 4px; border-radius: 6px; }
.mx-close:hover { background: var(--dsw-alias-bg-layer-2); }
.mx-card { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.mx-card.pending { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, var(--dsw-alias-border-l1)); }
.mx-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mx-name { font-weight: 650; color: var(--dsw-alias-label-primary); font-size: 13.5px; }
.mx-note { margin: 0; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
.mx-seg { display: inline-flex; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow: hidden; }
.mx-seg button { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; padding: 4px 10px; cursor: pointer; }
.mx-seg button.on { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); font-weight: 600; }
.mx-btn { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 4px 12px; font: inherit; font-weight: 600; cursor: pointer; }
.mx-btn:hover { border-color: var(--dsw-alias-border-l2); }
.mx-btn.primary { background: var(--dsw-alias-label-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.mx-btn.ghost { background: transparent; font-weight: 500; }
.mx-btn.danger { color: var(--dsw-alias-state-error-primary); }
.mx-btn:disabled { opacity: .5; cursor: default; }
.mx-actions { display: flex; gap: 8px; align-items: center; }
.mx-link { display: flex; gap: 6px; }
.mx-link input { flex: 1; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 4px 8px; font: inherit; font-size: 12px; }
.mx-thread { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; }
.mx-msg { border-radius: 8px; padding: 6px 9px; background: var(--dsw-alias-bg-layer-2); white-space: pre-wrap; }
.mx-msg .who { font-size: 11px; color: var(--dsw-alias-label-secondary); margin-bottom: 2px; display: flex; gap: 6px; align-items: center; }
.mx-msg.friend { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-2)); }
.mx-msg.ai { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, var(--dsw-alias-bg-layer-2)); }
.mx-msg.host { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-2)); }
.mx-msg.system { background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.mx-compose { display: flex; gap: 6px; align-items: flex-end; }
.mx-compose textarea { flex: 1; min-height: 34px; max-height: 120px; resize: vertical; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 9px; font: inherit; }
.mx-meta { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.mx-note-warn { color: var(--dsw-alias-state-warn-primary); font-size: 12px; }
.mx-slice { border-left: 2px solid var(--dsw-alias-border-l2); padding-left: 8px; display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto; }
.mx-slice .who { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.mx-slice .body { white-space: pre-wrap; color: var(--dsw-alias-label-primary); }
.mx-details summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.mx-empty { color: var(--dsw-alias-label-secondary); margin: 0; line-height: 1.6; }
.mx-foot { color: var(--dsw-alias-label-secondary); font-size: 11.5px; display: flex; gap: 8px; flex-wrap: wrap; }
.mx-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }
.mx-hidden { display: none; }
`

    /** @param {string} path */
    async function getJson(path) {
      const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`)
      return body
    }

    /** @param {string} path @param {unknown} body */
    async function postJson(path, body) {
      const response = await fetch(path, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const value = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`)
      return value
    }

    function timeLabel(at) {
      const date = new Date(Number(at) || Date.now())
      const now = Date.now()
      const sameDay = new Date(now).toDateString() === date.toDateString()
      return sameDay
        ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : date.toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    /** @param {{ t: (key: string) => string }} props */
    function MentixDock(props) {
      const t = props.t
      const sessionId = props.sessionId
      const [open, setOpen] = useState(false)
      const [watch, setWatch] = useState(null)
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [drafts, setDrafts] = useState({})
      const [modes, setModes] = useState({})
      const [previews, setPreviews] = useState({})
      const [copied, setCopied] = useState('')
      const [nudged, setNudged] = useState('')
      const [watchError, setWatchError] = useState('')
      const mounted = useRef(true)

      useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      const loadWatch = React.useCallback(async () => {
        if (!sessionId) return
        try {
          const data = await getJson(`/api/mentix/watch?sessionId=${encodeURIComponent(sessionId)}`)
          if (mounted.current) {
            setWatch(data)
            setWatchError('')
          }
        } catch (cause) {
          if (mounted.current) setWatchError(cause instanceof Error ? cause.message : String(cause))
        }
      }, [sessionId])

      const loadState = React.useCallback(async () => {
        if (!sessionId) return
        try {
          const data = await getJson(`/api/mentix/state?sessionId=${encodeURIComponent(sessionId)}`)
          if (mounted.current) setState(data)
        } catch (cause) {
          if (mounted.current) setError(cause instanceof Error ? cause.message : String(cause))
        }
      }, [sessionId])

      useEffect(() => {
        let cancelled = false
        const tick = async () => {
          if (!cancelled) await loadWatch()
        }
        tick()
        const watchTimer = setInterval(tick, 3000)
        let stateTimer
        if (open) {
          const tickState = async () => {
            if (!cancelled) await loadState()
          }
          tickState()
          stateTimer = setInterval(tickState, 2000)
        }
        return () => {
          cancelled = true
          clearInterval(watchTimer)
          if (stateTimer) clearInterval(stateTimer)
        }
      }, [open, loadWatch, loadState])

      const act = async (kind, shareId, extra) => {
        const key = `${kind}:${shareId || ''}`
        setBusy(key)
        setError('')
        try {
          await postJson('/api/mentix/action', { kind, shareId, sessionId, ...(extra || {}) })
          await Promise.all([loadState(), loadWatch()])
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          if (mounted.current) setBusy('')
        }
      }

      const copyLink = async (share) => {
        try {
          await navigator.clipboard.writeText(share.inviteUrl || '')
          setCopied(share.id)
          setTimeout(() => {
            if (mounted.current) setCopied('')
          }, 1600)
        } catch {
          setError('复制失败，请手动选中链接。')
        }
      }

      const askAi = async (share) => {
        await act('nudge', share.id)
        setNudged(share.id)
        setTimeout(() => {
          if (mounted.current) setNudged('')
        }, 2000)
      }

      if (!sessionId) {
        return h(
          'div',
          { className: 'mx-root' },
          h(
            'div',
            { className: 'mx-bar' },
            h('span', { className: 'mx-dot idle' }),
            h('span', { className: 'mx-strong' }, 'Mentix'),
            h('span', null, `没有拿到会话 ID · v${CLIENT_VERSION}`),
          ),
        )
      }

      const watchShares = watch && Array.isArray(watch.shares) ? watch.shares : []
      const watchOthers = watch && Array.isArray(watch.others) ? watch.others : []
      const pendingCount = [...watchShares, ...watchOthers].filter((share) => share.status === 'pending').length
      const newReplies = watchShares.reduce((total, share) => total + (Number(share.newReplies) || 0), 0)
      const activeCount = watchShares.filter((share) => share.status === 'active').length
      const panel = state || watch || {}
      const shares = panel.shares || []
      const others = Array.isArray(panel.others) ? panel.others : []
      const debug = panel.debug || {}
      const guest = panel.guest || {}
      const dotClass = pendingCount > 0 || newReplies > 0 ? 'mx-dot' : 'mx-dot idle'

      const barLabel =
        pendingCount > 0
          ? `${pendingCount} ${t('needsOk')}`
          : newReplies > 0
            ? `${newReplies} ${t('newReplies')}`
            : activeCount > 0
              ? `${activeCount} ${t('joined')}`
              : t('bar')

      const renderSlice = (share) => {
        const slice = Array.isArray(share.slice) ? share.slice : []
        if (slice.length === 0) return h('p', { className: 'mx-meta' }, '这次共享没有附带会话片段。')
        return h(
          'div',
          { className: 'mx-slice' },
          slice.map((message, index) =>
            h(
              'div',
              { key: index },
              h('div', { className: 'who' }, message.role === 'user' ? message.author || t('host') : t('ai')),
              h('div', { className: 'body' }, message.text),
            ),
          ),
        )
      }

      const renderThread = (share) => {
        const thread = Array.isArray(share.thread) ? share.thread : []
        if (thread.length === 0) return h('p', { className: 'mx-meta' }, t('threadEmpty'))
        return h(
          'div',
          { className: 'mx-thread' },
          thread.map((message) => {
            const role = message.role || 'system'
            const who =
              role === 'ai'
                ? t('ai')
                : role === 'host'
                  ? message.author || t('host')
                  : role === 'friend'
                    ? message.author || t('guest')
                    : t('system')
            return h(
              'div',
              { key: message.id, className: `mx-msg ${role}` },
              h('div', { className: 'who' }, h('span', null, who), h('span', null, timeLabel(message.at))),
              message.role === 'system' ? h('div', null, message.text) : h('div', null, message.text),
            )
          }),
        )
      }

      const renderPending = (share) => {
        const mode = modes[share.id] || share.mode || 'copy'
        const expanded = previews[share.id] !== false
        const busyApprove = busy === `approve:${share.id}`
        return h(
          'div',
          { key: share.id, className: 'mx-card pending' },
          h(
            'div',
            { className: 'mx-row' },
            h('span', { className: 'mx-name' }, share.friend || t('guest')),
            h('span', { className: 'mx-badge warn' }, t('needsOk')),
            h('span', { className: 'mx-spacer' }),
            h('span', { className: 'mx-meta' }, `${(share.slice || []).length} ${t('messages')}`),
          ),
          share.note ? h('p', { className: 'mx-note' }, share.note) : null,
          h(
            'div',
            { className: 'mx-seg' },
            h(
              'button',
              {
                type: 'button',
                className: mode === 'copy' ? 'on' : '',
                onClick: () => setModes((current) => ({ ...current, [share.id]: 'copy' })),
              },
              t('modeCopy'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: mode === 'edit' ? 'on' : '',
                onClick: () => setModes((current) => ({ ...current, [share.id]: 'edit' })),
              },
              t('modeEdit'),
            ),
          ),
          h('p', { className: 'mx-meta' }, t('approveHint')),
          h(
            'details',
            {
              className: 'mx-details',
              open: expanded,
              onToggle: (event) => {
                const next = Boolean(event.currentTarget.open)
                setPreviews((current) => ({ ...current, [share.id]: next }))
              },
            },
            h('summary', null, `${t('preview')} · ${(share.slice || []).length} ${t('messages')}`),
            renderSlice(share),
          ),
          error ? h('p', { className: 'mx-note-warn' }, error) : null,
          h(
            'div',
            { className: 'mx-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'mx-btn primary',
                disabled: busyApprove,
                onClick: () => act('approve', share.id, { mode }),
              },
              busyApprove ? '…' : t('send'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'mx-btn ghost',
                onClick: () => act('cancel', share.id),
              },
              t('cancel'),
            ),
          ),
        )
      }

      const renderActive = (share) => {
        const draft = drafts[share.id] || ''
        const busyPost = busy === `post:${share.id}`
        return h(
          'div',
          { key: share.id, className: 'mx-card' },
          h(
            'div',
            { className: 'mx-row' },
            h('span', { className: 'mx-name' }, share.friend || t('guest')),
            h(
              'span',
              { className: `mx-badge ${share.openedAt ? 'info' : 'warn'}` },
              t(share.openedAt ? 'opened' : 'waitingOpen'),
            ),
            h('span', { className: 'mx-meta' }, t(share.mode === 'edit' ? 'modeEdit' : 'modeCopy')),
            h('span', { className: 'mx-spacer' }),
            h('span', { className: 'mx-meta' }, timeLabel(share.createdAt)),
          ),
          share.inviteUrl
            ? h(
                'div',
                { className: 'mx-link' },
                h('input', {
                  readOnly: true,
                  value: share.inviteUrl,
                  onFocus: (event) => event.currentTarget.select(),
                }),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'mx-btn ghost',
                    onClick: () => copyLink(share),
                  },
                  copied === share.id ? t('copied') : t('copy'),
                ),
              )
            : h('p', { className: 'mx-note-warn' }, t('noLink')),
          !share.openedAt && share.inviteUrl ? h('p', { className: 'mx-meta' }, t('linkHint')) : null,
          renderThread(share),
          h(
            'div',
            { className: 'mx-compose' },
            h('textarea', {
              value: draft,
              placeholder: t('compose'),
              onChange: (event) => {
                const value = event.currentTarget.value
                setDrafts((current) => ({ ...current, [share.id]: value }))
              },
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'mx-btn primary',
                disabled: busyPost || draft.trim().length === 0,
                onClick: async () => {
                  await act('post', share.id, { text: draft.trim() })
                  setDrafts((current) => ({ ...current, [share.id]: '' }))
                },
              },
              busyPost ? '…' : t('reply'),
            ),
          ),
          h(
            'div',
            { className: 'mx-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'mx-btn ghost',
                onClick: () => askAi(share),
              },
              nudged === share.id ? t('nudgeDone') : t('nudge'),
            ),
            h('span', { className: 'mx-spacer' }),
            h(
              'button',
              {
                type: 'button',
                className: 'mx-btn ghost danger',
                onClick: () => act('close', share.id),
              },
              t('close'),
            ),
          ),
        )
      }

      const body = open
        ? h(
            'div',
            { className: 'mx-panel' },
            h(
              'div',
              { className: 'mx-head' },
              h('h3', null, t('title')),
              h('span', null, t('subtitle')),
              h(
                'button',
                { type: 'button', className: 'mx-close', onClick: () => setOpen(false), 'aria-label': 'close' },
                '×',
              ),
            ),
            guest.error ? h('p', { className: 'mx-note-warn' }, `${t('noLink')} ${guest.error}`) : null,
            shares.length === 0 && others.length === 0 ? h('p', { className: 'mx-empty' }, t('empty')) : null,
            others.length > 0
              ? h(
                  'div',
                  { className: 'mx-card' },
                  h(
                    'p',
                    { className: 'mx-note-warn' },
                    '这个会话的 ID 和共享记录里的不一致，下面是待处理的共享。确认一次后，这个会话就会记住它。',
                  ),
                  h(
                    'p',
                    { className: 'mx-meta mx-code' },
                    `面板会话：${(debug.panelIds || []).join(', ') || sessionId}`,
                  ),
                  h('p', { className: 'mx-meta mx-code' }, `共享记录：${(debug.otherSessionIds || []).join(', ')}`),
                )
              : null,
            others.filter((share) => share.status === 'pending' && Array.isArray(share.slice)).map(renderPending),
            others.filter((share) => share.status === 'active' && Array.isArray(share.slice)).map(renderActive),
            shares.filter((share) => share.status === 'pending').map(renderPending),
            shares.filter((share) => share.status === 'active').map(renderActive),
            shares
              .filter((share) => share.status === 'closed')
              .map((share) =>
                h(
                  'div',
                  { key: share.id, className: 'mx-row' },
                  h('span', { className: 'mx-meta' }, `${share.friend || t('guest')} · ${t('ended')}`),
                ),
              ),
            error && shares.length > 0 ? h('p', { className: 'mx-note-warn' }, error) : null,
            watchError || error ? h('p', { className: 'mx-note-warn' }, `面板读取失败：${watchError || error}`) : null,
            h(
              'div',
              { className: 'mx-foot' },
              guest.base ? h('span', { className: 'mx-code' }, guest.base) : null,
              h('span', null, t('hint')),
            ),
            h(
              'div',
              { className: 'mx-foot mx-code' },
              `界面 v${CLIENT_VERSION} · 后端 v${panel.hostVersion || '旧版（未重启）'} · 会话 ${sessionId}`,
            ),
          )
        : null

      return h(
        'div',
        { className: 'mx-root' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h(
          'button',
          { type: 'button', className: 'mx-bar', onClick: () => setOpen(!open), 'aria-expanded': open },
          h('span', { className: dotClass }),
          h('span', { className: 'mx-strong' }, 'Mentix'),
          h('span', null, barLabel),
          watchError ? h('span', { className: 'mx-note-warn' }, '· 读取失败') : null,
          h('span', { className: 'mx-spacer' }),
          h('span', null, open ? '▾' : '▸'),
        ),
        body,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.locale.register('mentix', 'zh', DICTS.zh)
        ctx.locale.register('mentix', 'en', DICTS.en)
        let translate
        try {
          translate = ctx.locale.bind('mentix')
        } catch {
          translate = undefined
        }
        const t = (key) => {
          if (typeof translate === 'function') {
            try {
              const value = translate(key)
              if (typeof value === 'string' && value.length > 0 && value !== key) return value
            } catch {
              /* fall through to the built-in dictionaries */
            }
          }
          return DICTS.zh[key] || DICTS.en[key] || key
        }
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register({ name: 'conversation.input.dock', id: 'mentix', order: 30 }, (props) =>
            h(MentixDock, { sessionId: props.sessionId, t }),
          ),
        )
      },
    }
  },
})
