import React from 'react'
import { createPortal } from 'react-dom'
import {
  clampFloatingLeft,
  clampFloatingRect,
  computeBubblePosition,
  computeFloatingLeft,
  computeResize,
  DEFAULT_DOCK,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  DOCK_POSITIONS,
  resolveSnapDock,
} from './geometry.mjs'

const STYLE_ATTR = 'data-dsh-floating-chat-css'
const STORAGE_KEY = 'dsh-floating-chat:prefs:v1'
const CSS_TEXT = typeof __DSH_FLOATING_CHAT_CSS__ === 'string' ? __DSH_FLOATING_CHAT_CSS__ : ''

const EXEMPT_OUTSIDE_SELECTORS = [
  '[data-dsh-fc-portal="1"]',
  '[data-dsh-fc-chrome="1"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[data-radix-popper-content-wrapper]',
  '[data-floating-ui-portal]',
  '.ca-sb-picker-backdrop',
  '.dsh-fc-menu',
].join(', ')

const RESIZE_EDGES = ['left', 'top-left', 'top', 'top-right', 'right']

function getService(ctx, key) {
  try {
    return typeof ctx?.get === 'function' ? (ctx.get(key) ?? null) : (ctx?.[key] ?? null)
  } catch {
    return null
  }
}

function readPrefs() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

function writePrefs(next) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {}
}

function mountStyles() {
  if (typeof document === 'undefined' || !document.head || !CSS_TEXT) return () => {}
  let el = document.head.querySelector(`style[${STYLE_ATTR}="1"]`)
  if (!el) {
    el = document.createElement('style')
    el.setAttribute(STYLE_ATTR, '1')
    document.head.appendChild(el)
  }
  el.textContent = CSS_TEXT
  return () => {
    try { el?.remove?.() } catch {}
  }
}

function findConversationContext() {
  if (typeof document === 'undefined') return { fullscreen: false, convRoot: null, phase: 'active' }
  const rightbarCol = document.querySelector('[data-rightbar-col]')
  const frame = rightbarCol?.parentElement || null
  const isFullscreenFrame = Boolean(frame?.hasAttribute('data-rightbar-fullscreen'))
  const wideEnough = (window.innerWidth || 1440) >= 768
  const centerCol = rightbarCol?.previousElementSibling || null
  const mainPanel = centerCol?.firstElementChild || null
  const isGlobalPanel = Boolean(mainPanel?.hasAttribute('data-global-panel'))
  const convRoot = (!isGlobalPanel && mainPanel) ? mainPanel.querySelector('[data-phase]') : null
  return {
    fullscreen: Boolean(isFullscreenFrame && wideEnough && convRoot),
    convRoot,
    phase: convRoot?.getAttribute('data-phase') || 'active',
  }
}

function DragGripIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      <circle cx="3.25" cy="2.5" r="1.1" />
      <circle cx="3.25" cy="6" r="1.1" />
      <circle cx="3.25" cy="9.5" r="1.1" />
      <circle cx="7.75" cy="2.5" r="1.1" />
      <circle cx="7.75" cy="6" r="1.1" />
      <circle cx="7.75" cy="9.5" r="1.1" />
    </svg>
  )
}

function ChatBubbleIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4C7.03 4 3 7.36 3 11.5c0 2.08 1.02 3.96 2.67 5.32-.18 1.32-.78 2.58-1.56 3.39-.17.18-.02.47.22.43 1.56-.24 3.31-.82 4.49-1.53.99.25 2.07.39 3.18.39 4.97 0 9-3.36 9-7.5S16.97 4 12 4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function MinimizeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function SplitRestoreIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.25" y="3" width="11.5" height="10" rx="1.8" stroke="currentColor" strokeWidth="1.35" />
      <path d="M9.5 3v10" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.25 6.25 8 10l3.75-3.75" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function formatSessionTitle(s, langIsEn) {
  if (!s) return langIsEn ? 'New Chat' : '新会话'
  const explicit = typeof s.title === 'string' ? s.title.trim() : ''
  if (explicit) return explicit
  if (s.blank) return langIsEn ? 'New Chat' : '新会话'
  const fallback = typeof s.displayTitle === 'string' ? s.displayTitle.trim() : ''
  if (fallback && fallback !== 'workspace') return fallback
  return langIsEn ? 'Untitled' : '未命名'
}

export function apply(ctx) {
  if (typeof ctx?.inject !== 'function') return () => {}
  const stopCss = mountStyles()

  const FloatingChatOverlay = () => {
    const saved = React.useMemo(() => readPrefs(), [])
    const [viewport, setViewport] = React.useState(() => ({
      width: typeof window !== 'undefined' ? (window.innerWidth || 1440) : 1440,
      height: typeof window !== 'undefined' ? (window.innerHeight || 900) : 900,
    }))
    const [dock, setDock] = React.useState(() => DOCK_POSITIONS.includes(saved?.dock) ? saved.dock : DEFAULT_DOCK)
    const [size, setSize] = React.useState(() => clampFloatingRect({
      width: saved?.width ?? DEFAULT_WIDTH,
      height: saved?.height ?? DEFAULT_HEIGHT,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 900,
    }))
    const [customLeft, setCustomLeft] = React.useState(() => (typeof saved?.left === 'number' ? saved.left : null))
    const [mode, setMode] = React.useState('expanded') // 'expanded' | 'compact' | 'minimized'
    const [env, setEnv] = React.useState(() => findConversationContext())
    const [boxRect, setBoxRect] = React.useState(null)
    const [menuOpen, setMenuOpen] = React.useState(false)
    const [dragHoverDock, setDragHoverDock] = React.useState(null)
    const [interacting, setInteracting] = React.useState(false)
    const [sessionSnap, setSessionSnap] = React.useState(() => {
      const s = getService(ctx, 'sessions')
      return s?.list?.getSnapshot?.() || null
    })
    const [workspaceSnap, setWorkspaceSnap] = React.useState(() => {
      const ws = getService(ctx, 'workspaces')
      return ws?.list?.getSnapshot?.() || null
    })
    const [mountedSid, setMountedSid] = React.useState(() => {
      const sr = getService(ctx, 'sidebarRight')
      return sr?.mounted?.getSnapshot?.() || ''
    })

    const menuRef = React.useRef(null)
    const sessionBtnRef = React.useRef(null)
    const modeRef = React.useRef(mode)
    modeRef.current = mode
    const envRef = React.useRef(env)
    envRef.current = env
    const gestureCleanupRef = React.useRef(null)

    // Persist size, customLeft & dock once gesture settles (never per-frame during drag/resize)
    React.useEffect(() => {
      if (interacting) return
      writePrefs({ dock, width: size.width, height: size.height, left: customLeft })
    }, [dock, size.width, size.height, customLeft, interacting])

    // Subscribe to sessions + workspaces + mounted rightbar session
    React.useEffect(() => {
      const s = getService(ctx, 'sessions')
      const ws = getService(ctx, 'workspaces')
      const sr = getService(ctx, 'sidebarRight')
      const unsubs = []
      if (s?.list?.subscribe) {
        setSessionSnap(s.list.getSnapshot?.() || null)
        unsubs.push(s.list.subscribe(() => setSessionSnap(s.list.getSnapshot?.() || null)))
      }
      if (ws?.list?.subscribe) {
        setWorkspaceSnap(ws.list.getSnapshot?.() || null)
        unsubs.push(ws.list.subscribe(() => setWorkspaceSnap(ws.list.getSnapshot?.() || null)))
      }
      if (sr?.mounted?.subscribe) {
        setMountedSid(sr.mounted.getSnapshot?.() || '')
        unsubs.push(sr.mounted.subscribe(() => setMountedSid(sr.mounted.getSnapshot?.() || '')))
      }
      return () => { for (const u of unsubs) try { u?.() } catch {} }
    }, [])

    // Observe fullscreen frame transitions & viewport resizes with rAF coalescing and re-attachment
    React.useEffect(() => {
      if (typeof document === 'undefined') return undefined
      let syncRaf = null
      let observedTarget = null
      const obs = new MutationObserver(() => {
        if (syncRaf !== null) return
        syncRaf = requestAnimationFrame(() => {
          syncRaf = null
          sync()
        })
      })

      const attachObserver = () => {
        const rightbarCol = document.querySelector('[data-rightbar-col]')
        const target = rightbarCol?.parentElement || document.body
        if (target === observedTarget && observedTarget?.isConnected) return
        obs.disconnect()
        observedTarget = target
        const isFrame = Boolean(rightbarCol?.parentElement)
        obs.observe(target, isFrame
          ? { attributes: true, childList: true, subtree: true, attributeFilter: ['data-rightbar-fullscreen', 'data-global-panel', 'data-phase'] }
          : { childList: true, subtree: true })
      }

      const sync = () => {
        attachObserver()
        const next = findConversationContext()
        setEnv(prev => (
          prev.fullscreen === next.fullscreen
          && prev.convRoot === next.convRoot
          && prev.phase === next.phase
            ? prev
            : next
        ))
      }

      sync()
      const onResize = () => {
        sync()
        const vw = window.innerWidth || 1440
        const vh = window.innerHeight || 900
        setViewport(prev => (prev.width === vw && prev.height === vh ? prev : { width: vw, height: vh }))
        setSize(cur => {
          const next = clampFloatingRect({
            width: cur.width,
            height: cur.height,
            viewportWidth: vw,
            viewportHeight: vh,
          })
          return next.width === cur.width && next.height === cur.height ? cur : next
        })
      }
      window.addEventListener('resize', onResize)
      return () => {
        if (syncRaf !== null) cancelAnimationFrame(syncRaf)
        obs.disconnect()
        window.removeEventListener('resize', onResize)
      }
    }, [])

    // Listen for cross-plugin native expand signal (from dsh-niuma-broker)
    React.useEffect(() => {
      const onExpand = () => {
        setMenuOpen(false)
        setMode('expanded')
      }
      window.addEventListener('dsh:floating-chat-expand', onExpand)
      return () => window.removeEventListener('dsh:floating-chat-expand', onExpand)
    }, [])

    // Apply & clean up attributes/CSS vars on native convRoot + measure rect for aligned chrome overlay
    const clearConvRootAttrs = React.useCallback(el => {
      if (!el) return
      el.removeAttribute('data-dsh-fc-active')
      el.removeAttribute('data-dsh-fc-mode')
      el.removeAttribute('data-dsh-fc-dock')
      el.removeAttribute('data-dsh-fc-interacting')
      el.style.removeProperty('--dsh-fc-w')
      el.style.removeProperty('--dsh-fc-h')
      el.style.removeProperty('--dsh-fc-left')
    }, [])

    const clampedSize = clampFloatingRect({
      width: size.width,
      height: size.height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    })
    const activeLeft = typeof customLeft === 'number'
      ? clampFloatingLeft({ left: customLeft, width: clampedSize.width, viewportWidth: viewport.width })
      : computeFloatingLeft({ dock, width: clampedSize.width, viewportWidth: viewport.width })

    React.useEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen || !el) {
        clearConvRootAttrs(el)
        setBoxRect(null)
        setMenuOpen(false)
        return undefined
      }

      el.setAttribute('data-dsh-fc-active', '1')
      el.setAttribute('data-dsh-fc-mode', mode)
      el.setAttribute('data-dsh-fc-dock', dock)
      if (interacting) el.setAttribute('data-dsh-fc-interacting', '1')
      else el.removeAttribute('data-dsh-fc-interacting')
      el.style.setProperty('--dsh-fc-w', `${clampedSize.width}px`)
      el.style.setProperty('--dsh-fc-h', `${clampedSize.height}px`)
      el.style.setProperty('--dsh-fc-left', `${activeLeft}px`)

      const measure = () => {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) {
          setBoxRect({ top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) })
        }
      }
      measure()
      const ro = new ResizeObserver(measure)
      ro.observe(el)

      let expandRaf = null
      if (mode === 'expanded') {
        expandRaf = requestAnimationFrame(() => {
          expandRaf = null
          const scroller = el.querySelector('[data-conversation-scroll]')
          if (scroller) {
            const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
            if (scroller.scrollTop > maxTop) scroller.scrollTop = maxTop
          }
        })
      }

      return () => {
        if (expandRaf !== null) cancelAnimationFrame(expandRaf)
        ro.disconnect()
      }
    }, [env.fullscreen, env.convRoot, mode, dock, viewport.width, viewport.height, clampedSize.width, clampedSize.height, activeLeft, interacting, clearConvRootAttrs])

    // Full cleanup whenever fullscreen closes, convRoot swaps, or plugin unmounts
    React.useEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen) {
        gestureCleanupRef.current?.()
        clearConvRootAttrs(el)
        return undefined
      }
      return () => {
        gestureCleanupRef.current?.()
        clearConvRootAttrs(el)
      }
    }, [env.fullscreen, env.convRoot, clearConvRootAttrs])

    // Click-outside -> collapse expanded -> compact; click inside composer -> expand compact -> expanded
    React.useEffect(() => {
      if (!env.fullscreen || !env.convRoot) return undefined
      const el = env.convRoot
      const onPointerDown = event => {
        const target = event.target
        if (!(target instanceof Node)) return
        if (menuRef.current?.contains(target) || sessionBtnRef.current?.contains(target)) return
        setMenuOpen(false)
        if (el.contains(target) || target instanceof Element && target.closest(EXEMPT_OUTSIDE_SELECTORS)) {
          if (modeRef.current === 'compact' && (el.contains(target) || target instanceof Element && target.closest('.dsh-fc-header') && !target.closest('.dsh-fc-actions'))) {
            setMode('expanded')
          }
          return
        }
        if (modeRef.current === 'expanded') {
          setMode('compact')
        }
      }
      document.addEventListener('pointerdown', onPointerDown, true)
      return () => document.removeEventListener('pointerdown', onPointerDown, true)
    }, [env.fullscreen, env.convRoot])

    // Escape closes dropdown menu or collapses expanded -> compact
    React.useEffect(() => {
      if (!env.fullscreen) return undefined
      const onKeyDown = event => {
        if (event.key !== 'Escape') return
        if (menuOpen) {
          event.stopPropagation()
          setMenuOpen(false)
        }
      }
      document.addEventListener('keydown', onKeyDown, true)
      return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [env.fullscreen, menuOpen])

    // Drag header -> snap across 3 bottom presets
    const startHeaderDrag = event => {
      if (event.button !== 0) return
      if (event.target instanceof Element && event.target.closest('button')) return
      event.preventDefault()
      const el = env.convRoot
      if (!el || !envRef.current?.fullscreen) return
      gestureCleanupRef.current?.()
      setInteracting(true)
      const startX = event.clientX
      const vw = viewport.width
      const startLeft = activeLeft
      const startCenter = startLeft + clampedSize.width / 2
      let liveDock = dock
      const captureTarget = event.currentTarget
      try { captureTarget?.setPointerCapture?.(event.pointerId) } catch {}

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        try {
          if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
        } catch {}
        if (gestureCleanupRef.current === cleanup) gestureCleanupRef.current = null
        setInteracting(false)
        setDragHoverDock(null)
      }

      const onMove = ev => {
        if (!envRef.current?.fullscreen) { cleanup(); return }
        const dx = ev.clientX - startX
        const nextLeft = Math.max(16, Math.min(vw - clampedSize.width - 16, startLeft + dx))
        el.style.setProperty('--dsh-fc-left', `${Math.round(nextLeft)}px`)
        const r = el.getBoundingClientRect()
        setBoxRect({ top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) })
        liveDock = resolveSnapDock(startCenter + dx, vw)
        setDragHoverDock(liveDock)
      }
      const onUp = () => {
        const commit = Boolean(envRef.current?.fullscreen)
        cleanup()
        if (commit) {
          setCustomLeft(null)
          setDock(liveDock)
        }
      }
      gestureCleanupRef.current = cleanup
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    // 5-edge resize pointer capture + rAF
    const startEdgeResize = (edge, event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      if (!envRef.current?.fullscreen) return
      gestureCleanupRef.current?.()
      const startRect = { left: activeLeft, width: clampedSize.width, height: clampedSize.height }
      const startX = event.clientX
      const startY = event.clientY
      setInteracting(true)
      if (modeRef.current === 'compact') setMode('expanded')
      let raf = null
      let latestEv = event
      const captureTarget = event.currentTarget
      try { captureTarget?.setPointerCapture?.(event.pointerId) } catch {}

      const applyResize = ev => {
        if (!envRef.current?.fullscreen) return
        const next = computeResize({
          edge,
          dock,
          startRect,
          dx: ev.clientX - startX,
          dy: ev.clientY - startY,
          viewportWidth: window.innerWidth || viewport.width,
          viewportHeight: window.innerHeight || viewport.height,
        })
        setSize({ width: next.width, height: next.height })
        setCustomLeft(next.left)
      }

      const cleanup = () => {
        if (raf !== null) { cancelAnimationFrame(raf); raf = null }
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        try {
          if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
        } catch {}
        if (gestureCleanupRef.current === cleanup) gestureCleanupRef.current = null
        setInteracting(false)
      }

      const onMove = ev => {
        if (!envRef.current?.fullscreen) { cleanup(); return }
        latestEv = ev
        if (raf === null) {
          raf = requestAnimationFrame(() => {
            raf = null
            applyResize(latestEv)
          })
        }
      }
      const onUp = ev => {
        if (envRef.current?.fullscreen) applyResize(ev)
        cleanup()
      }
      gestureCleanupRef.current = cleanup
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    const handleExitFullscreen = () => {
      const sr = getService(ctx, 'sidebarRight')
      try {
        if (typeof sr?.toggleFullscreen === 'function') {
          const target = typeof sr?.commandTarget === 'function' ? sr.commandTarget(null) : undefined
          sr.toggleFullscreen(target)
          return
        }
      } catch {}
      const btn = document.querySelector('[data-sidebar-right-panel="fullscreen"] button[aria-label*="全屏"], [data-sidebar-right-panel="fullscreen"] button[aria-label*="Fullscreen"], [data-sidebar-right-panel="fullscreen"] button[aria-label*="退出"]')
      btn?.click?.()
    }

    const archivedIds = React.useMemo(
      () => new Set(Array.isArray(workspaceSnap?.archivedSessionIds) ? workspaceSnap.archivedSessionIds : []),
      [workspaceSnap],
    )
    const activeSid = env.convRoot?.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session') || sessionSnap?.selectedId || mountedSid || ''
    const allSessions = React.useMemo(() => {
      const byId = sessionSnap?.byId || {}
      return Object.values(byId)
        .filter(s => s && s.id && !s.archivedAt && !archivedIds.has(s.id) && !s.parentId)
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
        .slice(0, 14)
    }, [sessionSnap, archivedIds])
    const activeSummary = allSessions.find(s => s.id === activeSid) || sessionSnap?.byId?.[activeSid] || null
    const langIsEn = typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().startsWith('en')
    const headerTitle = formatSessionTitle(activeSummary, langIsEn)

    if (!env.fullscreen || typeof document === 'undefined' || !document.body) return null

    const bubblePos = computeBubblePosition({
      dock,
      viewportWidth: viewport.width,
    })

    const snapLabels = langIsEn
      ? { 'bottom-left': 'Bottom Left', 'bottom-center': 'Bottom Center', 'bottom-right': 'Bottom Right' }
      : { 'bottom-left': '左下角', 'bottom-center': '中下方', 'bottom-right': '右下角' }

    return createPortal(
      <>
        {dragHoverDock && (
          <div className="dsh-fc-snap-grid" data-dsh-fc-portal="1" aria-hidden="true">
            {DOCK_POSITIONS.map(pos => (
              <div key={pos} className={`dsh-fc-snap-zone${dragHoverDock === pos ? ' is-hot' : ''}`}>
                {snapLabels[pos]}
              </div>
            ))}
          </div>
        )}

        {mode === 'minimized' ? (
          <button
            type="button"
            className="dsh-fc-bubble"
            data-dsh-fc-portal="1"
            style={{ left: `${bubblePos.left}px`, bottom: `${bubblePos.bottom}px` }}
            aria-label={langIsEn ? 'Restore floating chat' : '展开悬浮对话'}
            title={headerTitle}
            onClick={() => setMode('expanded')}
          >
            <ChatBubbleIcon />
          </button>
        ) : boxRect && (
          <div
            data-dsh-fc-chrome="1"
            data-dsh-fc-mode={mode}
            data-dsh-fc-phase={env.phase}
            data-dsh-fc-portal="1"
            style={{
              top: `${boxRect.top}px`,
              left: `${boxRect.left}px`,
              width: `${boxRect.width}px`,
              height: `${boxRect.height}px`,
            }}
          >
            {(env.phase === 'hero' ? ['left', 'right'] : RESIZE_EDGES).map(edge => (
              <div
                key={edge}
                className="dsh-fc-resize"
                data-edge={edge}
                onPointerDown={e => startEdgeResize(edge, e)}
              />
            ))}

            <div className="dsh-fc-header" onPointerDown={startHeaderDrag}>
              <div className="dsh-fc-leading">
                <span className="dsh-fc-grip" aria-hidden="true">
                  <DragGripIcon />
                </span>
                <button
                  ref={sessionBtnRef}
                  type="button"
                  className="dsh-fc-session-btn"
                  aria-expanded={menuOpen}
                  onClick={() => {
                    if (mode === 'compact') setMode('expanded')
                    setMenuOpen(cur => !cur)
                  }}
                >
                  <span className="dsh-fc-session-title">{headerTitle}</span>
                  <ChevronDownIcon />
                </button>
              </div>

              <div className="dsh-fc-actions">
                <button
                  type="button"
                  className="dsh-fc-icon-btn"
                  aria-label={langIsEn ? 'Minimize chat' : '最小化悬浮窗'}
                  title={langIsEn ? 'Minimize' : '最小化'}
                  onClick={() => {
                    setMenuOpen(false)
                    setMode('minimized')
                  }}
                >
                  <MinimizeIcon />
                </button>
                <button
                  type="button"
                  className="dsh-fc-icon-btn"
                  aria-label={langIsEn ? 'Exit sidebar fullscreen' : '退出全屏回到分栏对话'}
                  title={langIsEn ? 'Exit fullscreen' : '恢复分栏对话'}
                  onClick={handleExitFullscreen}
                >
                  <SplitRestoreIcon />
                </button>
              </div>
            </div>
          </div>
        )}

        {menuOpen && boxRect && (() => {
          const vh = window.innerHeight || 900
          const vw = window.innerWidth || 1440
          const downTop = boxRect.top + 38
          const availAbove = Math.max(0, boxRect.top - 22)
          const availBelow = Math.max(0, vh - downTop - 16)
          const openUp = env.phase === 'hero'
            ? availAbove >= 160 || availAbove >= availBelow
            : availBelow < 220 && availAbove > availBelow
          const maxHeight = Math.max(96, Math.min(340, openUp ? availAbove : availBelow))
          const menuStyle = openUp
            ? {
                bottom: `${Math.max(16, vh - boxRect.top + 6)}px`,
                left: `${Math.max(16, Math.min(vw - 316, boxRect.left + 8))}px`,
                maxHeight: `${maxHeight}px`,
              }
            : {
                top: `${downTop}px`,
                left: `${Math.max(16, Math.min(vw - 316, boxRect.left + 8))}px`,
                maxHeight: `${maxHeight}px`,
              }
          return (
          <div
            ref={menuRef}
            className="dsh-fc-menu"
            data-dsh-fc-portal="1"
            role="menu"
            style={menuStyle}
          >
            <button
              type="button"
              role="menuitem"
              className="dsh-fc-menu-item"
              onClick={() => {
                setMenuOpen(false)
                setMode('expanded')
                try { getService(ctx, 'uiWorkspace')?.startSession?.() } catch {}
              }}
            >
              <span>+ {langIsEn ? 'New Chat' : '新建对话'}</span>
            </button>
            <div className="dsh-fc-menu-sep" />
            {allSessions.map(s => (
              <button
                key={s.id}
                type="button"
                role="menuitem"
                className={`dsh-fc-menu-item${s.id === activeSid ? ' is-active' : ''}`}
                onClick={() => {
                  setMenuOpen(false)
                  setMode('expanded')
                  try { getService(ctx, 'uiWorkspace')?.openSession?.(s.id) } catch {}
                }}
              >
                <span className="dsh-fc-menu-title">{formatSessionTitle(s, langIsEn)}</span>
                {s.id === activeSid && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
          )
        })()}
      </>,
      document.body,
    )
  }

  const stopSlot = ctx.inject(['slots'], scope => {
    return scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'dsh-floating-chat/overlay',
    }, FloatingChatOverlay))
  })

  return () => {
    try { if (typeof stopSlot === 'function') stopSlot(); else stopSlot?.dispose?.() } catch {}
    stopCss()
  }
}
