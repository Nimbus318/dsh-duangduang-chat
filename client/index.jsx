import React from 'react'
import { createPortal } from 'react-dom'
import {
  clampFloatingRect,
  computeBubblePosition,
  computeDraggedPosition,
  computeFloatingLeft,
  computeResize,
  DEFAULT_DOCK,
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  DOCK_POSITIONS,
  EDGE_MARGIN,
  resolveSnapDock,
  SPRING_DEFAULTS,
  stepSpring2D,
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
const DRAG_THRESHOLD_PX = 5
const MAX_RELEASE_VELOCITY = 2200

function getService(ctx, key) {
  try {
    return typeof ctx?.get === 'function' ? (ctx.get(key) ?? null) : (ctx?.[key] ?? null)
  } catch {
    return null
  }
}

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
  const clipId = React.useId()
  return (
    <svg
      className="dsh-fc-split-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2.25" y="3" width="11.5" height="10" rx="1.8" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          className="dsh-fc-split-pane"
          x="9.5"
          y="3"
          width="4.25"
          height="10"
          fill="currentColor"
        />
        <line
          className="dsh-fc-split-divider"
          x1="9.5"
          y1="2.25"
          x2="9.5"
          y2="13.75"
          stroke="currentColor"
          strokeWidth="1.35"
        />
      </g>
      <rect
        className="dsh-fc-split-frame"
        x="2.25"
        y="3"
        width="11.5"
        height="10"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.35"
      />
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
    const [dock, setDock] = React.useState(() => (DOCK_POSITIONS.includes(saved?.dock) ? saved.dock : DEFAULT_DOCK))
    const [size, setSize] = React.useState(() => clampFloatingRect({
      width: saved?.width ?? DEFAULT_WIDTH,
      height: saved?.height ?? DEFAULT_HEIGHT,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 900,
    }))
    // Ephemeral left override used ONLY while actively dragging a resize edge; always settles back to dock
    const [resizeLeft, setResizeLeft] = React.useState(null)
    const [mode, setMode] = React.useState('expanded') // 'expanded' | 'compact' | 'minimized'
    const [env, setEnv] = React.useState(() => findConversationContext())
    const [boxSize, setBoxSize] = React.useState(null)
    const [menuOpen, setMenuOpen] = React.useState(false)
    const [dragHoverDock, setDragHoverDock] = React.useState(null)
    const [interacting, setInteracting] = React.useState(false)
    const [dragging, setDragging] = React.useState(false)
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
    const chromeElRef = React.useRef(null)
    const modeRef = React.useRef(mode)
    modeRef.current = mode
    const envRef = React.useRef(env)
    envRef.current = env
    const gestureCleanupRef = React.useRef(null)
    const pendingRestoreSpringRef = React.useRef(false)
    const springRef = React.useRef({
      raf: null,
      active: false,
      x: 0,
      y: EDGE_MARGIN,
      vx: 0,
      vy: 0,
      targetX: 0,
      targetY: EDGE_MARGIN,
      anchorX: 0,
      anchorY: EDGE_MARGIN,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
      lastTs: 0,
    })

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

    const applyVisualTransform = React.useCallback((tx, ty) => {
      const conv = envRef.current?.convRoot
      const chrome = chromeElRef.current
      const value = (tx === 0 && ty === 0) ? '' : `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`
      if (conv) conv.style.transform = value
      if (chrome) chrome.style.transform = value
    }, [])

    const getSpringRenderedCoords = React.useCallback(() => {
      const sp = springRef.current
      const vw = (typeof window !== 'undefined' && window.innerWidth) || viewport.width || 1440
      const vh = (typeof window !== 'undefined' && window.innerHeight) || viewport.height || 900
      const maxX = Math.max(0, vw - sp.width)
      const maxY = Math.max(0, vh - sp.height)
      return {
        x: Math.max(0, Math.min(maxX, sp.x)),
        y: Math.max(0, Math.min(maxY, sp.y)),
      }
    }, [viewport.width, viewport.height])

    const stopSpring = React.useCallback((clearVisual = true) => {
      const sp = springRef.current
      if (sp.raf !== null) {
        cancelAnimationFrame(sp.raf)
        sp.raf = null
      }
      sp.active = false
      const conv = envRef.current?.convRoot
      const chrome = chromeElRef.current
      conv?.removeAttribute('data-dsh-fc-animating')
      chrome?.removeAttribute('data-dsh-fc-animating')
      if (clearVisual) applyVisualTransform(0, 0)
    }, [applyVisualTransform])

    const launchSpring = React.useCallback(({
      fromX,
      fromY,
      toX,
      toY,
      vx = 0,
      vy = 0,
      width = clampedSize.width,
      height = clampedSize.height,
      anchorX = toX,
      anchorY = EDGE_MARGIN,
    }) => {
      stopSpring(false)
      const conv = envRef.current?.convRoot
      const chrome = chromeElRef.current

      if (conv) {
        conv.style.setProperty('--dsh-fc-left', `${Math.round(anchorX)}px`)
        conv.style.setProperty('--dsh-fc-bottom', `${Math.round(anchorY)}px`)
      }
      if (chrome) {
        chrome.style.left = `${Math.round(anchorX)}px`
        chrome.style.bottom = `${Math.round(anchorY)}px`
      }

      const alreadyClose = Math.abs(fromX - toX) <= SPRING_DEFAULTS.precisionPos
        && Math.abs(fromY - toY) <= SPRING_DEFAULTS.precisionPos
        && Math.abs(vx) <= SPRING_DEFAULTS.precisionVel
        && Math.abs(vy) <= SPRING_DEFAULTS.precisionVel

      if (alreadyClose || prefersReducedMotion()) {
        applyVisualTransform(0, 0)
        return
      }

      const sp = springRef.current
      sp.active = true
      sp.x = fromX
      sp.y = fromY
      sp.vx = vx
      sp.vy = vy
      sp.targetX = toX
      sp.targetY = toY
      sp.anchorX = anchorX
      sp.anchorY = anchorY
      sp.width = Math.max(1, width)
      sp.height = Math.max(1, height)
      sp.lastTs = performance.now()

      conv?.setAttribute('data-dsh-fc-animating', '1')
      chrome?.setAttribute('data-dsh-fc-animating', '1')

      // Synchronously seat initial frame before React commits new anchor -> zero flicker
      const initCoords = getSpringRenderedCoords()
      applyVisualTransform(initCoords.x - sp.anchorX, sp.anchorY - initCoords.y)

      const tick = now => {
        if (!sp.active || !envRef.current?.fullscreen) {
          stopSpring(true)
          return
        }
        const dtSec = Math.min(0.05, Math.max(0.001, (now - sp.lastTs) / 1000))
        sp.lastTs = now
        const next = stepSpring2D(
          { x: sp.x, y: sp.y, vx: sp.vx, vy: sp.vy },
          { x: sp.targetX, y: sp.targetY },
          dtSec,
          SPRING_DEFAULTS,
        )
        sp.x = next.x
        sp.y = next.y
        sp.vx = next.vx
        sp.vy = next.vy

        if (next.settled) {
          sp.active = false
          sp.raf = null
          envRef.current?.convRoot?.removeAttribute('data-dsh-fc-animating')
          chromeElRef.current?.removeAttribute('data-dsh-fc-animating')
          applyVisualTransform(0, 0)
          return
        }

        const coords = getSpringRenderedCoords()
        applyVisualTransform(coords.x - sp.anchorX, sp.anchorY - coords.y)
        sp.raf = requestAnimationFrame(tick)
      }

      sp.raf = requestAnimationFrame(tick)
    }, [applyVisualTransform, clampedSize.height, clampedSize.width, getSpringRenderedCoords, stopSpring])

    // Persist dock & size once gesture settles (never persist stale custom left)
    React.useEffect(() => {
      if (interacting) return
      writePrefs({ dock, width: size.width, height: size.height })
    }, [dock, size.width, size.height, interacting])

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
        gestureCleanupRef.current?.()
        stopSpring(true)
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
    }, [stopSpring])

    // Listen for cross-plugin native expand signal (from dsh-niuma-broker)
    React.useEffect(() => {
      const onExpand = () => {
        setMenuOpen(false)
        if (modeRef.current === 'minimized') pendingRestoreSpringRef.current = true
        setMode('expanded')
      }
      window.addEventListener('dsh:floating-chat-expand', onExpand)
      return () => window.removeEventListener('dsh:floating-chat-expand', onExpand)
    }, [])

    // Apply & clean up attributes/CSS vars on native convRoot + measure layout box size (transform-invariant)
    const clearConvRootAttrs = React.useCallback(el => {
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
    }, [])

    React.useLayoutEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen || !el) {
        stopSpring(true)
        clearConvRootAttrs(el)
        setBoxSize(null)
        setMenuOpen(false)
        return undefined
      }

      if (mode === 'minimized') stopSpring(true)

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

      // Re-sync live spring transform onto newly mounted/updated chrome before paint
      if (springRef.current.active) {
        const sp = springRef.current
        const coords = getSpringRenderedCoords()
        applyVisualTransform(coords.x - sp.anchorX, sp.anchorY - coords.y)
      }

      if (pendingRestoreSpringRef.current && mode === 'expanded') {
        pendingRestoreSpringRef.current = false
        const h = Math.round(el.offsetHeight || clampedSize.height)
        launchSpring({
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
      clearConvRootAttrs,
      applyVisualTransform,
      getSpringRenderedCoords,
      launchSpring,
      stopSpring,
    ])

    // Full cleanup whenever fullscreen closes, convRoot swaps, or plugin unmounts
    React.useEffect(() => {
      const el = env.convRoot
      if (!env.fullscreen) {
        gestureCleanupRef.current?.()
        stopSpring(true)
        clearConvRootAttrs(el)
        return undefined
      }
      return () => {
        gestureCleanupRef.current?.()
        stopSpring(true)
        clearConvRootAttrs(el)
      }
    }, [env.fullscreen, env.convRoot, clearConvRootAttrs, stopSpring])

    // Click-outside -> collapse expanded -> compact; click inside composer -> expand compact -> expanded
    React.useEffect(() => {
      if (!env.fullscreen || !env.convRoot) return undefined
      const el = env.convRoot
      const onPointerDown = event => {
        const target = event.target
        if (!(target instanceof Node)) return
        if (menuRef.current?.contains(target) || sessionBtnRef.current?.contains(target)) return
        setMenuOpen(false)
        if (el.contains(target) || (target instanceof Element && target.closest(EXEMPT_OUTSIDE_SELECTORS))) {
          if (modeRef.current === 'compact' && el.contains(target)) {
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

    // Escape closes dropdown menu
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

    // 2D Drag header (including upward!) -> elastic spring snap back into bottom-left / bottom-center / bottom-right
    const startHeaderDrag = event => {
      if (event.button !== 0) return
      if (event.target instanceof Element && event.target.closest('button')) return
      event.preventDefault()
      const el = env.convRoot
      if (!el || !envRef.current?.fullscreen) return
      gestureCleanupRef.current?.()

      // Interrupt any running spring right at its live visual position
      let startLeft = activeLeftRef.current
      let startBottom = EDGE_MARGIN
      if (springRef.current.active) {
        const live = getSpringRenderedCoords()
        startLeft = live.x
        startBottom = live.y
        stopSpring(false)
      }

      const anchorLeft = activeLeftRef.current
      const anchorBottom = EDGE_MARGIN
      const vw = window.innerWidth || viewport.width
      const vh = window.innerHeight || viewport.height
      const boxW = Math.round(el.offsetWidth || clampedSize.width)
      const boxH = Math.round(el.offsetHeight || clampedSize.height)
      const startX = event.clientX
      const startY = event.clientY

      let curLeft = startLeft
      let curBottom = startBottom
      let lastMoveX = startX
      let lastMoveY = startY
      let lastMoveTs = performance.now()
      let velX = 0
      let velY = 0
      let dragMoved = false
      let liveDock = dock

      setMenuOpen(false)
      setInteracting(true)
      const captureTarget = event.currentTarget
      try { captureTarget?.setPointerCapture?.(event.pointerId) } catch {}

      const cleanup = (clearTransform = true) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        try {
          if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
        } catch {}
        if (gestureCleanupRef.current === cleanup) gestureCleanupRef.current = null
        setInteracting(false)
        setDragging(false)
        setDragHoverDock(null)
        if (clearTransform) applyVisualTransform(0, 0)
      }

      const onMove = ev => {
        if (!envRef.current?.fullscreen) { cleanup(true); return }
        const dx = ev.clientX - startX
        const dy = ev.clientY - startY

        if (!dragMoved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          dragMoved = true
          setDragging(true)
        }
        if (!dragMoved) return

        const liveVw = window.innerWidth || vw
        const liveVh = window.innerHeight || vh
        const now = performance.now()
        const dt = (now - lastMoveTs) / 1000
        if (dt > 0.002) {
          const instVx = (ev.clientX - lastMoveX) / dt
          const instVy = -(ev.clientY - lastMoveY) / dt
          const alpha = Math.min(1, dt / 0.045)
          velX = velX * (1 - alpha) + instVx * alpha
          velY = velY * (1 - alpha) + instVy * alpha
          lastMoveX = ev.clientX
          lastMoveY = ev.clientY
          lastMoveTs = now
        }

        const nextPos = computeDraggedPosition({
          startLeft,
          startBottom,
          dx,
          dy,
          width: boxW,
          height: boxH,
          viewportWidth: liveVw,
          viewportHeight: liveVh,
        })
        curLeft = nextPos.left
        curBottom = nextPos.bottom
        applyVisualTransform(curLeft - anchorLeft, anchorBottom - curBottom)

        liveDock = resolveSnapDock(curLeft + boxW / 2, liveVw, boxW, dock)
        setDragHoverDock(prev => (prev === liveDock ? prev : liveDock))
      }

      const onCancel = () => {
        const commit = Boolean(envRef.current?.fullscreen)
        cleanup(false)
        if (!commit) {
          applyVisualTransform(0, 0)
          return
        }
        const liveVw = window.innerWidth || vw
        const origLeft = computeFloatingLeft({ dock, width: boxW, viewportWidth: liveVw })
        launchSpring({
          fromX: curLeft,
          fromY: curBottom,
          toX: origLeft,
          toY: EDGE_MARGIN,
          vx: 0,
          vy: 0,
          width: boxW,
          height: boxH,
          anchorX: origLeft,
          anchorY: EDGE_MARGIN,
        })
      }

      const onUp = () => {
        const commit = Boolean(envRef.current?.fullscreen)
        cleanup(false)
        if (!commit) {
          applyVisualTransform(0, 0)
          return
        }
        const liveVw = window.innerWidth || vw
        if (!dragMoved) {
          const targetLeft = computeFloatingLeft({ dock, width: boxW, viewportWidth: liveVw })
          if (Math.abs(startLeft - targetLeft) > 0.5 || Math.abs(startBottom - EDGE_MARGIN) > 0.5) {
            launchSpring({
              fromX: startLeft,
              fromY: startBottom,
              toX: targetLeft,
              toY: EDGE_MARGIN,
              vx: 0,
              vy: 0,
              width: boxW,
              height: boxH,
              anchorX: targetLeft,
              anchorY: EDGE_MARGIN,
            })
          } else {
            applyVisualTransform(0, 0)
          }
          if (modeRef.current === 'compact') setMode('expanded')
          return
        }

        // Decay stale velocity if user paused cursor before releasing
        const idleMs = performance.now() - lastMoveTs
        const decay = idleMs <= 30 ? 1 : Math.max(0, 1 - (idleMs - 30) / 90)
        const releaseVx = Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, velX * decay))
        const releaseVy = Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, velY * decay))

        // Preview and release share the exact same dock resolution so drop target always matches highlight
        const nextDock = resolveSnapDock(curLeft + boxW / 2, liveVw, boxW, dock)
        const targetLeft = computeFloatingLeft({ dock: nextDock, width: boxW, viewportWidth: liveVw })
        setResizeLeft(null)
        setDock(nextDock)
        launchSpring({
          fromX: curLeft,
          fromY: curBottom,
          toX: targetLeft,
          toY: EDGE_MARGIN,
          vx: releaseVx,
          vy: releaseVy,
          width: boxW,
          height: boxH,
          anchorX: targetLeft,
          anchorY: EDGE_MARGIN,
        })
      }

      gestureCleanupRef.current = cleanup
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
    }

    // 5-edge resize pointer capture + rAF: opposite edge stays anchored during drag,
    // then springs cleanly back to the active dock (e.g. dead-center for bottom-center) on release.
    const startEdgeResize = (edge, event) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      if (!envRef.current?.fullscreen) return
      gestureCleanupRef.current?.()
      stopSpring(true)

      const vw0 = window.innerWidth || viewport.width
      const vh0 = window.innerHeight || viewport.height
      const startLeft = computeFloatingLeft({ dock, width: clampedSize.width, viewportWidth: vw0 })
      const startRect = { left: startLeft, width: clampedSize.width, height: clampedSize.height }
      let latestResized = startRect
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
          viewportWidth: window.innerWidth || vw0,
          viewportHeight: window.innerHeight || vh0,
        })
        latestResized = next
        setSize({ width: next.width, height: next.height })
        setResizeLeft(next.left)
      }

      const cleanup = () => {
        if (raf !== null) { cancelAnimationFrame(raf); raf = null }
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        try {
          if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
        } catch {}
        if (gestureCleanupRef.current === cleanup) gestureCleanupRef.current = null
        setResizeLeft(null)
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
      const springToDock = () => {
        const finalVw = window.innerWidth || vw0
        const targetLeft = computeFloatingLeft({ dock, width: latestResized.width, viewportWidth: finalVw })
        if (Math.abs(latestResized.left - targetLeft) > 0.5) {
          const curH = Math.round(envRef.current?.convRoot?.offsetHeight || latestResized.height)
          launchSpring({
            fromX: latestResized.left,
            fromY: EDGE_MARGIN,
            toX: targetLeft,
            toY: EDGE_MARGIN,
            vx: 0,
            vy: 0,
            width: latestResized.width,
            height: curH,
            anchorX: targetLeft,
            anchorY: EDGE_MARGIN,
          })
        }
      }
      const onCancel = () => {
        const active = Boolean(envRef.current?.fullscreen)
        cleanup()
        if (active) springToDock()
      }
      const onUp = ev => {
        const active = Boolean(envRef.current?.fullscreen)
        if (active) applyResize(ev)
        cleanup()
        if (active) springToDock()
      }
      gestureCleanupRef.current = cleanup
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
    }

    const handleExitFullscreen = () => {
      stopSpring(true)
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
                  onClick={handleExitFullscreen}
                >
                  <SplitRestoreIcon />
                </button>
              </div>
            </div>
          </div>
        )}

        {menuOpen && boxSize && (() => {
          const vh = window.innerHeight || 900
          const vw = window.innerWidth || 1440
          const downTop = boxTop + 38
          const availAbove = Math.max(0, boxTop - 22)
          const availBelow = Math.max(0, vh - downTop - 16)
          const openUp = env.phase === 'hero'
            ? availAbove >= 160 || availAbove >= availBelow
            : availBelow < 220 && availAbove > availBelow
          const maxHeight = Math.max(96, Math.min(340, openUp ? availAbove : availBelow))
          const menuStyle = openUp
            ? {
                bottom: `${Math.max(16, vh - boxTop + 6)}px`,
                left: `${Math.max(16, Math.min(vw - 316, Math.round(activeLeft) + 8))}px`,
                maxHeight: `${maxHeight}px`,
              }
            : {
                top: `${downTop}px`,
                left: `${Math.max(16, Math.min(vw - 316, Math.round(activeLeft) + 8))}px`,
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
