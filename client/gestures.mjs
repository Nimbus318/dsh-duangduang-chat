import {
  computeDraggedPosition,
  computeFloatingLeft,
  computeResize,
  EDGE_MARGIN,
  resolveSnapDock,
} from './geometry.mjs'

const DRAG_THRESHOLD_PX = 5
const MAX_RELEASE_VELOCITY = 2200

export function beginHeaderDrag({
  event,
  convRoot,
  dock,
  anchorLeft,
  fallbackSize,
  fallbackViewport,
  spring,
  isFullscreen,
  isCompact,
  onStart,
  onDragThreshold,
  onHoverDock,
  onCommitDock,
  onExpandCompact,
  onEnd,
}) {
  let startLeft = anchorLeft
  let startBottom = EDGE_MARGIN
  if (spring.isActive()) {
    const live = spring.getLiveCoords()
    startLeft = live.x
    startBottom = live.y
    spring.stop(false)
  }

  const vw = window.innerWidth || fallbackViewport.width
  const vh = window.innerHeight || fallbackViewport.height
  const boxW = Math.round(convRoot.offsetWidth || fallbackSize.width)
  const boxH = Math.round(convRoot.offsetHeight || fallbackSize.height)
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

  onStart?.()
  const captureTarget = event.currentTarget
  try { captureTarget?.setPointerCapture?.(event.pointerId) } catch {}

  const cleanup = (clearTransform = true) => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    try {
      if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
    } catch {}
    onEnd?.(cleanup)
    if (clearTransform) spring.applyOffset(0, 0)
  }

  const onMove = ev => {
    if (!isFullscreen()) { cleanup(true); return }
    const dx = ev.clientX - startX
    const dy = ev.clientY - startY

    if (!dragMoved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      dragMoved = true
      onDragThreshold?.()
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
    spring.applyOffset(curLeft - anchorLeft, EDGE_MARGIN - curBottom)

    onHoverDock?.(resolveSnapDock(curLeft + boxW / 2, liveVw, boxW, dock))
  }

  const onCancel = () => {
    const active = Boolean(isFullscreen())
    cleanup(false)
    if (!active) { spring.applyOffset(0, 0); return }
    const liveVw = window.innerWidth || vw
    const origLeft = computeFloatingLeft({ dock, width: boxW, viewportWidth: liveVw })
    spring.launch({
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
    const active = Boolean(isFullscreen())
    cleanup(false)
    if (!active) { spring.applyOffset(0, 0); return }
    const liveVw = window.innerWidth || vw
    if (!dragMoved) {
      const targetLeft = computeFloatingLeft({ dock, width: boxW, viewportWidth: liveVw })
      if (Math.abs(startLeft - targetLeft) > 0.5 || Math.abs(startBottom - EDGE_MARGIN) > 0.5) {
        spring.launch({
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
        spring.applyOffset(0, 0)
      }
      if (isCompact()) onExpandCompact?.()
      return
    }

    const idleMs = performance.now() - lastMoveTs
    const decay = idleMs <= 30 ? 1 : Math.max(0, 1 - (idleMs - 30) / 90)
    const releaseVx = Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, velX * decay))
    const releaseVy = Math.max(-MAX_RELEASE_VELOCITY, Math.min(MAX_RELEASE_VELOCITY, velY * decay))

    const nextDock = resolveSnapDock(curLeft + boxW / 2, liveVw, boxW, dock)
    const targetLeft = computeFloatingLeft({ dock: nextDock, width: boxW, viewportWidth: liveVw })
    onCommitDock?.(nextDock)
    spring.launch({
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

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  return cleanup
}

export function beginEdgeResize({
  event,
  edge,
  dock,
  clampedSize,
  fallbackViewport,
  getConvRoot,
  spring,
  isFullscreen,
  onStart,
  onResize,
  onEnd,
}) {
  spring.stop(true)
  const vw0 = window.innerWidth || fallbackViewport.width
  const vh0 = window.innerHeight || fallbackViewport.height
  const startLeft = computeFloatingLeft({ dock, width: clampedSize.width, viewportWidth: vw0 })
  const startRect = { left: startLeft, width: clampedSize.width, height: clampedSize.height }
  let latestResized = startRect
  const startX = event.clientX
  const startY = event.clientY
  let raf = null
  let latestEv = event

  onStart?.()
  const captureTarget = event.currentTarget
  try { captureTarget?.setPointerCapture?.(event.pointerId) } catch {}

  const applyResize = ev => {
    if (!isFullscreen()) return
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
    onResize?.(next)
  }

  const cleanup = () => {
    if (raf !== null) { cancelAnimationFrame(raf); raf = null }
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    try {
      if (captureTarget?.hasPointerCapture?.(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
    } catch {}
    onEnd?.(cleanup)
  }

  const springToDock = () => {
    const finalVw = window.innerWidth || vw0
    const targetLeft = computeFloatingLeft({ dock, width: latestResized.width, viewportWidth: finalVw })
    if (Math.abs(latestResized.left - targetLeft) > 0.5) {
      const curH = Math.round(getConvRoot?.()?.offsetHeight || latestResized.height)
      spring.launch({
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

  const onMove = ev => {
    if (!isFullscreen()) { cleanup(); return }
    latestEv = ev
    if (raf === null) {
      raf = requestAnimationFrame(() => {
        raf = null
        applyResize(latestEv)
      })
    }
  }
  const onCancel = () => {
    const active = Boolean(isFullscreen())
    cleanup()
    if (active) springToDock()
  }
  const onUp = ev => {
    const active = Boolean(isFullscreen())
    if (active) applyResize(ev)
    cleanup()
    if (active) springToDock()
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  return cleanup
}
