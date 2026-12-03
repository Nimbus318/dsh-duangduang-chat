export const DOCK_POSITIONS = Object.freeze(['bottom-left', 'bottom-center', 'bottom-right'])

export const DEFAULT_DOCK = 'bottom-right'
export const DEFAULT_WIDTH = 420
export const DEFAULT_HEIGHT = 480
export const EDGE_MARGIN = 16
export const TOP_CLEARANCE = 72
export const MIN_WIDTH = 340
export const MIN_HEIGHT = 280

export const SPRING_DEFAULTS = Object.freeze({
  stiffness: 300,
  damping: 18.5,
  mass: 1,
  precisionPos: 0.35,
  precisionVel: 5,
  maxStepSec: 0.004,
})

export function clampFloatingRect({
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  viewportWidth = 1440,
  viewportHeight = 900,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const vh = Math.max(360, Number(viewportHeight) || 900)
  const maxW = Math.max(MIN_WIDTH, vw - EDGE_MARGIN * 2)
  const maxH = Math.max(MIN_HEIGHT, vh - TOP_CLEARANCE)
  const w = Math.round(Math.min(maxW, Math.max(MIN_WIDTH, Number(width) || DEFAULT_WIDTH)))
  const h = Math.round(Math.min(maxH, Math.max(MIN_HEIGHT, Number(height) || DEFAULT_HEIGHT)))
  return { width: w, height: h }
}

export function resolveSnapDock(centerX, viewportWidth = 1440, width = 0, currentDock = DEFAULT_DOCK) {
  const vw = Math.max(1, Number(viewportWidth) || 1440)
  const cx = Number(centerX) || 0
  const w = Number(width) || 0
  if (w > 0) {
    const leftDockCenter = computeFloatingLeft({ dock: 'bottom-left', width: w, viewportWidth: vw }) + w / 2
    const centerDockCenter = computeFloatingLeft({ dock: 'bottom-center', width: w, viewportWidth: vw }) + w / 2
    const rightDockCenter = computeFloatingLeft({ dock: 'bottom-right', width: w, viewportWidth: vw }) + w / 2
    if (rightDockCenter - leftDockCenter < 2) {
      return DOCK_POSITIONS.includes(currentDock) ? currentDock : DEFAULT_DOCK
    }
    const leftThreshold = (leftDockCenter + centerDockCenter) / 2
    const rightThreshold = (centerDockCenter + rightDockCenter) / 2
    if (cx < leftThreshold) return 'bottom-left'
    if (cx > rightThreshold) return 'bottom-right'
    return 'bottom-center'
  }
  const ratio = cx / vw
  if (ratio < 1 / 3) return 'bottom-left'
  if (ratio > 2 / 3) return 'bottom-right'
  return 'bottom-center'
}

export function computeFloatingLeft({
  dock = DEFAULT_DOCK,
  width = DEFAULT_WIDTH,
  viewportWidth = 1440,
  margin = EDGE_MARGIN,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const w = Math.min(vw - margin * 2, Math.max(MIN_WIDTH, Number(width) || DEFAULT_WIDTH))
  if (dock === 'bottom-left') return margin
  if (dock === 'bottom-center') return Math.max(margin, Math.round((vw - w) / 2))
  return Math.max(margin, vw - w - margin)
}

export function computeBubblePosition({
  dock = DEFAULT_DOCK,
  bubbleSize = 46,
  viewportWidth = 1440,
  margin = EDGE_MARGIN,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const size = Number(bubbleSize) || 46
  if (dock === 'bottom-left') return { left: margin, bottom: margin }
  if (dock === 'bottom-center') return { left: Math.round((vw - size) / 2), bottom: margin }
  return { left: Math.max(margin, vw - size - margin), bottom: margin }
}

export function clampFloatingLeft({
  left = 0,
  width = DEFAULT_WIDTH,
  viewportWidth = 1440,
  margin = EDGE_MARGIN,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const w = Math.min(vw - margin * 2, Math.max(MIN_WIDTH, Number(width) || DEFAULT_WIDTH))
  const maxLeft = Math.max(margin, vw - margin - w)
  return Math.round(Math.max(margin, Math.min(maxLeft, Number(left) || 0)))
}

export function computeResize({
  edge = 'top-left',
  dock = DEFAULT_DOCK,
  startRect = { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
  dx = 0,
  dy = 0,
  viewportWidth = 1440,
  viewportHeight = 900,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const vh = Math.max(360, Number(viewportHeight) || 900)
  const w0 = Math.max(MIN_WIDTH, Number(startRect?.width) || DEFAULT_WIDTH)
  const h0 = Math.max(MIN_HEIGHT, Number(startRect?.height) || DEFAULT_HEIGHT)
  const left0 = Number.isFinite(Number(startRect?.left))
    ? clampFloatingLeft({ left: startRect.left, width: w0, viewportWidth: vw })
    : computeFloatingLeft({ dock, width: w0, viewportWidth: vw })
  const right0 = Math.min(vw - EDGE_MARGIN, left0 + w0)

  let nextLeft = left0
  let nextW = w0
  let nextH = h0

  if (edge === 'top' || edge === 'top-left' || edge === 'top-right') {
    nextH = h0 - dy
  }

  // Center dock resizes symmetrically around viewport center so the grabbed edge tracks cursor 1:1
  // while keeping the floating dialog strictly centered on every frame.
  if (dock === 'bottom-center') {
    if (edge === 'left' || edge === 'top-left') {
      nextW = w0 - 2 * dx
    } else if (edge === 'right' || edge === 'top-right') {
      nextW = w0 + 2 * dx
    }
    const clamped = clampFloatingRect({
      width: nextW,
      height: nextH,
      viewportWidth: vw,
      viewportHeight: vh,
    })
    return {
      left: computeFloatingLeft({ dock: 'bottom-center', width: clamped.width, viewportWidth: vw }),
      width: clamped.width,
      height: clamped.height,
    }
  }

  if (edge === 'left' || edge === 'top-left') {
    nextLeft = Math.max(EDGE_MARGIN, Math.min(right0 - MIN_WIDTH, left0 + dx))
    nextW = right0 - nextLeft
  } else if (edge === 'right' || edge === 'top-right') {
    const maxW = Math.max(MIN_WIDTH, vw - EDGE_MARGIN - left0)
    nextW = Math.max(MIN_WIDTH, Math.min(maxW, w0 + dx))
  }

  const clamped = clampFloatingRect({
    width: nextW,
    height: nextH,
    viewportWidth: vw,
    viewportHeight: vh,
  })
  return {
    left: clampFloatingLeft({ left: nextLeft, width: clamped.width, viewportWidth: vw }),
    width: clamped.width,
    height: clamped.height,
  }
}

export function rubberBand(offset, limit = 36) {
  const n = Number(offset) || 0
  const cap = Math.max(1, Number(limit) || 36)
  const abs = Math.abs(n)
  if (abs === 0) return 0
  const damped = (abs * cap) / (abs + cap)
  return n < 0 ? -damped : damped
}

export function computeDraggedPosition({
  startLeft = EDGE_MARGIN,
  startBottom = EDGE_MARGIN,
  dx = 0,
  dy = 0,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  viewportWidth = 1440,
  viewportHeight = 900,
  margin = EDGE_MARGIN,
  rubberLimit = 36,
} = {}) {
  const vw = Math.max(380, Number(viewportWidth) || 1440)
  const vh = Math.max(360, Number(viewportHeight) || 900)
  const w = Math.min(vw - margin * 2, Math.max(MIN_WIDTH, Number(width) || DEFAULT_WIDTH))
  const h = Math.max(1, Number(height) || DEFAULT_HEIGHT)

  const minLeft = margin
  const maxLeft = Math.max(margin, vw - w - margin)
  const minBottom = margin
  const maxBottom = Math.max(margin, vh - h - margin)

  const rawLeft = (Number(startLeft) || 0) + (Number(dx) || 0)
  const rawBottom = (Number(startBottom) || margin) - (Number(dy) || 0)

  let left = rawLeft
  if (rawLeft < minLeft) left = minLeft - rubberBand(minLeft - rawLeft, rubberLimit)
  else if (rawLeft > maxLeft) left = maxLeft + rubberBand(rawLeft - maxLeft, rubberLimit)

  let bottom = rawBottom
  if (rawBottom < minBottom) bottom = minBottom - rubberBand(minBottom - rawBottom, rubberLimit)
  else if (rawBottom > maxBottom) bottom = maxBottom + rubberBand(rawBottom - maxBottom, rubberLimit)

  return { left, bottom }
}

export function stepSpring1D(pos, vel, target, dtSec, config = SPRING_DEFAULTS) {
  const stiffness = Number(config?.stiffness) || SPRING_DEFAULTS.stiffness
  const damping = Number(config?.damping) || SPRING_DEFAULTS.damping
  const mass = Number(config?.mass) || SPRING_DEFAULTS.mass
  const precisionPos = Number(config?.precisionPos) ?? SPRING_DEFAULTS.precisionPos
  const precisionVel = Number(config?.precisionVel) ?? SPRING_DEFAULTS.precisionVel
  const maxStepSec = Number(config?.maxStepSec) || SPRING_DEFAULTS.maxStepSec

  const totalDt = Math.max(0, Math.min(0.05, Number(dtSec) || 0))
  let x = Number(pos) || 0
  let v = Number(vel) || 0
  const goal = Number(target) || 0

  if (totalDt > 0) {
    const steps = Math.max(1, Math.ceil(totalDt / maxStepSec))
    const h = totalDt / steps
    for (let i = 0; i < steps; i += 1) {
      const a = (-stiffness * (x - goal) - damping * v) / mass
      v += a * h
      x += v * h
    }
  }

  const settled = Math.abs(x - goal) <= precisionPos && Math.abs(v) <= precisionVel
  if (settled) return { pos: goal, vel: 0, settled: true }
  return { pos: x, vel: v, settled: false }
}

export function stepSpring2D(state, target, dtSec, config = SPRING_DEFAULTS) {
  const sx = stepSpring1D(state?.x, state?.vx, target?.x, dtSec, config)
  const sy = stepSpring1D(state?.y, state?.vy, target?.y, dtSec, config)
  return {
    x: sx.pos,
    y: sy.pos,
    vx: sx.vel,
    vy: sy.vel,
    settled: sx.settled && sy.settled,
  }
}
