export const DOCK_POSITIONS = Object.freeze(['bottom-left', 'bottom-center', 'bottom-right'])

export const DEFAULT_DOCK = 'bottom-right'
export const DEFAULT_WIDTH = 420
export const DEFAULT_HEIGHT = 480
export const EDGE_MARGIN = 16
export const TOP_CLEARANCE = 72
export const MIN_WIDTH = 340
export const MIN_HEIGHT = 280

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

export function resolveSnapDock(centerX, viewportWidth = 1440) {
  const vw = Math.max(1, Number(viewportWidth) || 1440)
  const ratio = Number(centerX) / vw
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
