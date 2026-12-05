import React from 'react'
import { createPortal } from 'react-dom'
import {
  clampFloatingRect,
  computeBubblePosition,
  computeFloatingLeft,
  DEFAULT_DOCK,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  DOCK_POSITIONS,
  EDGE_MARGIN,
} from './geometry.mjs'
import { createSpringController } from './spring.mjs'
import { beginEdgeResize, beginHeaderDrag } from './gestures.mjs'
import {
  exitRightbarFullscreen,
  findConversationContext,
  formatSessionTitle,
  getService,
  readPrefsWithFallback,
  subscribeSessionInputAutoWake,
  writePrefsToStorage,
} from './dsh-bridge.mjs'
import {
  ChatBubbleIcon,
  ChevronDownIcon,
  DragGripIcon,
  MinimizeIcon,
  SplitRestoreIcon,
} from './icons.jsx'
import { SessionMenu } from './SessionMenu.jsx'

const STYLE_ATTR = 'data-dsh-duangduang-chat-css'
const STORAGE_KEY = 'dsh-duangduang-chat:prefs:v1'
const LEGACY_STORAGE_KEY = 'dsh-floating-chat:prefs:v1'
const CSS_TEXT = typeof __DSH_DUANGDUANG_CHAT_CSS__ === 'string' ? __DSH_DUANGDUANG_CHAT_CSS__ : ''

const EXEMPT_OUTSIDE_SELECTORS = [
  '[data-dsh-fc-portal="1"]',
  '[data-dsh-fc-chrome="1"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[data-radix-popper-content-wrapper]',
  '[data-floating-ui-portal]',
  '.dsh-fc-menu',
].join(', ')

const RESIZE_EDGES = ['left', 'top-left', 'top', 'top-right', 'right']

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function readPrefs() {
  return readPrefsWithFallback(
    typeof window !== 'undefined' ? window.localStorage : null,
    STORAGE_KEY,
    LEGACY_STORAGE_KEY,
  )
}

function writePrefs(next) {
  writePrefsToStorage(
    typeof window !== 'undefined' ? window.localStorage : null,
    STORAGE_KEY,
    next,
  )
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

function clearConvRootAttrs(el) {
  if (!el) return
  el.removeAttribute('data-dsh-fc-active')
  el.removeAttribute('data-dsh-fc-mode')
  el.removeAttribute('data-dsh-fc-dock')
  el.removeAttribute('data-dsh-fc-interacting')
  el.removeAttribute('data-dsh-fc-dragging')
  el.removeAttribute('data-dsh-fc-animating')
  el.style.removeProperty('--dsh-fc-w')
  el.style.removeProperty('--dsh-fc-h')
  el.style.removeProperty('--dsh-fc-left')
  el.style.removeProperty('--dsh-fc-bottom')
  el.style.transform = ''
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
    const [dock, setDock] = React.useState(() => (DOCK_POSITIONS.includes(saved?.dock) ? saved.dock : DEFAULT_DOCK))
    const [size, setSize] = React.useState(() => clampFloatingRect({
      width: saved?.width ?? DEFAULT_WIDTH,
      height: saved?.height ?? DEFAULT_HEIGHT,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 900,
    }))
    const [resizeLeft, setResizeLeft] = React.useState(null)
    const [mode, setMode] = React.useState('expanded') // 'expanded' | 'compact' | 'minimized'
    const [env, setEnv] = React.useState(() => findConversationContext())
    const [boxSize, setBoxSize] = React.useState(null)
    const [menuOpen, setMenuOpen] = React.useState(false)
    const [dragHoverDock, setDragHoverDock] = React.useState(null)
    const [interacting, setInteracting] = React.useState(false)
    const [dragging, setDragging] = React.useState(false)
    const [sessionSnap, setSessionSnap] = React.useState(() => getService(ctx, 'sessions')?.list?.getSnapshot?.() || null)
    const [workspaceSnap, setWorkspaceSnap] = React.useState(() => getService(ctx, 'workspaces')?.list?.getSnapshot?.() || null)
    const [mountedSid, setMountedSid] = React.useState(() => getService(ctx, 'sidebarRight')?.mounted?.getSnapshot?.() || '')

    const menuRef = React.useRef(null)
    const sessionBtnRef = React.useRef(null)
    const chromeElRef = React.useRef(null)
    const modeRef = React.useRef(mode)
    modeRef.current = mode
    const envRef = React.useRef(env)
    envRef.current = env
    const gestureCleanupRef = React.useRef(null)
    const pendingRestoreSpringRef = React.useRef(false)
    const pendingFocusComposerRef = React.useRef(false)
    const prevSidRef = React.useRef('')

    const clampedSize = clampFloatingRect({
      width: size.width,
      height: size.height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    })
    const dockLeft = computeFloatingLeft({ dock, width: clampedSize.width, viewportWidth: viewport.width })
    const activeLeft = typeof resizeLeft === 'number' ? resizeLeft : dockLeft
    const activeLeftRef = React.useRef(activeLeft)
    activeLeftRef.current = activeLeft
    const viewportRef = React.useRef(viewport)
    viewportRef.current = viewport

    const spring = React.useMemo(() => createSpringController({
      getElements: () => ({ conv: envRef.current?.convRoot, chrome: chromeElRef.current }),
      getViewport: () => ({
        width: (typeof window !== 'undefined' && window.innerWidth) || viewportRef.current.width,
        height: (typeof window !== 'undefined' && window.innerHeight) || viewportRef.current.height,
      }),
      isFullscreen: () => Boolean(envRef.current?.fullscreen),
      prefersReducedMotion,
    }), [])

    React.useEffect(() => {
      if (interacting) return
      writePrefs({ dock, width: size.width, height: size.height })
    }, [dock, size.width, size.height, interacting])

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
        gestureCleanupRef.current?.()
        spring.stop(true)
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
    }, [spring])

    const archivedIds = React.useMemo(
      () => new Set(Array.isArray(workspaceSnap?.archivedSessionIds) ? workspaceSnap.archivedSessionIds : []),
      [workspaceSnap],
    )
    const activeSid = env.convRoot?.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session') || sessionSnap?.selectedId || mountedSid || ''

    // Decoupled DSH-native auto-wake on draft/quote/reference insertion from any sidebar plugin
    React.useEffect(() => {
      if (!env.fullscreen || !activeSid) {
        prevSidRef.current = activeSid
        return undefined
      }
      const prevSid = prevSidRef.current
      prevSidRef.current = activeSid
      return subscribeSessionInputAutoWake({
        ctx,
        sessionId: activeSid,
        prevSessionId: prevSid,
        onWake: () => {
          if (modeRef.current === 'expanded') return
          setMenuOpen(false)
          if (modeRef.current === 'minimized') {
            pendingRestoreSpringRef.current = true
            pendingFocusComposerRef.current = true
          }
          setMode('expanded')
        },
      })
    }, [env.fullscreen, activeSid])

    React.useLayoutEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen || !el) {
        spring.stop(true)
        clearConvRootAttrs(el)
        setBoxSize(null)
        setMenuOpen(false)
        return undefined
      }

      if (mode === 'minimized') {
        spring.stop(true)
        if (typeof document !== 'undefined' && el.contains(document.activeElement)) {
          try { document.activeElement?.blur?.() } catch {}
        }
      }

      el.setAttribute('data-dsh-fc-active', '1')
      el.setAttribute('data-dsh-fc-mode', mode)
      el.setAttribute('data-dsh-fc-dock', dock)
      if (interacting) el.setAttribute('data-dsh-fc-interacting', '1')
      else el.removeAttribute('data-dsh-fc-interacting')
      if (dragging) el.setAttribute('data-dsh-fc-dragging', '1')
      else el.removeAttribute('data-dsh-fc-dragging')
      el.style.setProperty('--dsh-fc-w', `${clampedSize.width}px`)
      el.style.setProperty('--dsh-fc-h', `${clampedSize.height}px`)
      el.style.setProperty('--dsh-fc-left', `${Math.round(activeLeft)}px`)
      el.style.setProperty('--dsh-fc-bottom', `${EDGE_MARGIN}px`)
      if (chromeElRef.current) {
        chromeElRef.current.style.left = `${Math.round(activeLeft)}px`
        chromeElRef.current.style.bottom = `${EDGE_MARGIN}px`
      }

      const measure = () => {
        const w = Math.round(el.offsetWidth || clampedSize.width)
        const h = Math.round(el.offsetHeight || 0)
        if (w > 0 && h > 0) {
          setBoxSize(prev => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }))
        }
      }
      measure()
      const ro = new ResizeObserver(measure)
      ro.observe(el)

      spring.syncToDOM()

      if (pendingRestoreSpringRef.current && mode === 'expanded') {
        pendingRestoreSpringRef.current = false
        const h = Math.round(el.offsetHeight || clampedSize.height)
        spring.launch({
          fromX: activeLeft,
          fromY: EDGE_MARGIN - 12,
          toX: activeLeft,
          toY: EDGE_MARGIN,
          vx: 0,
          vy: 240,
          width: clampedSize.width,
          height: h,
          anchorX: activeLeft,
          anchorY: EDGE_MARGIN,
        })
      }

      let expandRaf = null
      if (mode === 'expanded') {
        const shouldFocus = pendingFocusComposerRef.current
        pendingFocusComposerRef.current = false
        expandRaf = requestAnimationFrame(() => {
          expandRaf = null
          const scroller = el.querySelector('[data-conversation-scroll]')
          if (scroller) {
            const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
            if (scroller.scrollTop > maxTop) scroller.scrollTop = maxTop
          }
          if (shouldFocus) {
            const editable = el.querySelector('[contenteditable="true"], textarea')
            try { editable?.focus?.({ preventScroll: true }) } catch {}
          }
        })
      }

      return () => {
        if (expandRaf !== null) cancelAnimationFrame(expandRaf)
        ro.disconnect()
      }
    }, [
      env.fullscreen,
      env.convRoot,
      mode,
      dock,
      viewport.width,
      viewport.height,
      clampedSize.width,
      clampedSize.height,
      activeLeft,
      interacting,
      dragging,
      spring,
    ])

    React.useEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen) {
        gestureCleanupRef.current?.()
        spring.stop(true)
        clearConvRootAttrs(el)
        return undefined
      }
      return () => {
        gestureCleanupRef.current?.()
        spring.stop(true)
        clearConvRootAttrs(el)
      }
    }, [env.fullscreen, env.convRoot, spring])

    React.useEffect(() => {
      if (!env.fullscreen || !env.convRoot) return undefined
      const el = env.convRoot
      const onPointerDown = event => {
        const target = event.target
        if (!(target instanceof Node)) return
        if (menuRef.current?.contains(target) || sessionBtnRef.current?.contains(target)) return
        setMenuOpen(false)
        if (el.contains(target) || (target instanceof Element && target.closest(EXEMPT_OUTSIDE_SELECTORS))) {
          if (modeRef.current === 'compact' && el.contains(target)) setMode('expanded')
          return
        }
        if (modeRef.current === 'expanded') setMode('compact')
      }
      const onFocusIn = () => {
        if (modeRef.current === 'expanded') return
        setMenuOpen(false)
        if (modeRef.current === 'minimized') {
          pendingRestoreSpringRef.current = true
          pendingFocusComposerRef.current = true
        }
        setMode('expanded')
      }
      document.addEventListener('pointerdown', onPointerDown, true)
      el.addEventListener('focusin', onFocusIn)
      return () => {
        document.removeEventListener('pointerdown', onPointerDown, true)
        el.removeEventListener('focusin', onFocusIn)
      }
    }, [env.fullscreen, env.convRoot])

    React.useEffect(() => {
      if (!env.fullscreen) return undefined
      const onKeyDown = event => {
        if (event.key !== 'Escape' || !menuOpen) return
        event.stopPropagation()
        setMenuOpen(false)
      }
      document.addEventListener('keydown', onKeyDown, true)
      return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [env.fullscreen, menuOpen])

    const startHeaderDrag = event => {
      if (event.button !== 0) return
      if (event.target instanceof Element && event.target.closest('button')) return
      const el = env.convRoot
      if (!el || !envRef.current?.fullscreen) return
      event.preventDefault()
      gestureCleanupRef.current?.()
      gestureCleanupRef.current = beginHeaderDrag({
        event,
        convRoot: el,
        dock,
        anchorLeft: activeLeftRef.current,
        fallbackSize: clampedSize,
        fallbackViewport: viewport,
        spring,
        isFullscreen: () => Boolean(envRef.current?.fullscreen),
        isCompact: () => modeRef.current === 'compact',
        onStart: () => { setMenuOpen(false); setInteracting(true) },
        onDragThreshold: () => setDragging(true),
        onHoverDock: next => setDragHoverDock(prev => (prev === next ? prev : next)),
        onCommitDock: next => { setResizeLeft(null); setDock(next) },
        onExpandCompact: () => setMode('expanded'),
        onEnd: fn => {
          if (gestureCleanupRef.current === fn) gestureCleanupRef.current = null
          setInteracting(false)
          setDragging(false)
          setDragHoverDock(null)
        },
      })
    }

    const startEdgeResize = (edge, event) => {
      if (event.button !== 0) return
      if (!envRef.current?.fullscreen) return
      event.preventDefault()
      event.stopPropagation()
      gestureCleanupRef.current?.()
      gestureCleanupRef.current = beginEdgeResize({
        event,
        edge,
        dock,
        clampedSize,
        fallbackViewport: viewport,
        getConvRoot: () => envRef.current?.convRoot,
        spring,
        isFullscreen: () => Boolean(envRef.current?.fullscreen),
        onStart: () => {
          setInteracting(true)
          if (modeRef.current === 'compact') setMode('expanded')
        },
        onResize: next => {
          setSize({ width: next.width, height: next.height })
          setResizeLeft(next.left)
        },
        onEnd: fn => {
          if (gestureCleanupRef.current === fn) gestureCleanupRef.current = null
          setResizeLeft(null)
          setInteracting(false)
        },
      })
    }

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

    const bubblePos = computeBubblePosition({ dock, viewportWidth: viewport.width })
    const snapLabels = langIsEn
      ? { 'bottom-left': 'Bottom Left', 'bottom-center': 'Bottom Center', 'bottom-right': 'Bottom Right' }
      : { 'bottom-left': '左下角', 'bottom-center': '正下方', 'bottom-right': '右下角' }
    const boxTop = boxSize ? Math.max(EDGE_MARGIN, viewport.height - EDGE_MARGIN - boxSize.height) : EDGE_MARGIN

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
            onClick={() => {
              pendingRestoreSpringRef.current = true
              setMode('expanded')
            }}
          >
            <ChatBubbleIcon />
          </button>
        ) : boxSize && (
          <div
            ref={chromeElRef}
            data-dsh-fc-chrome="1"
            data-dsh-fc-mode={mode}
            data-dsh-fc-phase={env.phase}
            data-dsh-fc-dragging={dragging ? '1' : undefined}
            data-dsh-fc-portal="1"
            style={{
              bottom: `${EDGE_MARGIN}px`,
              left: `${Math.round(activeLeft)}px`,
              width: `${boxSize.width}px`,
              height: `${boxSize.height}px`,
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
                  className="dsh-fc-icon-btn dsh-fc-split-btn"
                  aria-label={langIsEn ? 'Exit sidebar fullscreen' : '退出全屏回到分栏对话'}
                  title={langIsEn ? 'Exit fullscreen' : '恢复分栏对话'}
                  onClick={() => {
                    spring.stop(true)
                    exitRightbarFullscreen(ctx)
                  }}
                >
                  <SplitRestoreIcon />
                </button>
              </div>
            </div>
          </div>
        )}

        {menuOpen && boxSize && (
          <SessionMenu
            menuRef={menuRef}
            phase={env.phase}
            viewport={viewport}
            boxTop={boxTop}
            activeLeft={activeLeft}
            sessions={allSessions}
            activeSid={activeSid}
            langIsEn={langIsEn}
            onNewChat={() => {
              setMenuOpen(false)
              setMode('expanded')
              try { getService(ctx, 'uiWorkspace')?.startSession?.() } catch {}
            }}
            onSelectSession={id => {
              setMenuOpen(false)
              setMode('expanded')
              try { getService(ctx, 'uiWorkspace')?.openSession?.(id) } catch {}
            }}
          />
        )}
      </>,
      document.body,
    )
  }

  const stopSlot = ctx.inject(['slots'], scope => {
    return scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay',
      id: 'dsh-duangduang-chat/overlay',
    }, FloatingChatOverlay))
  })

  return () => {
    try { if (typeof stopSlot === 'function') stopSlot(); else stopSlot?.dispose?.() } catch {}
    stopCss()
  }
}
