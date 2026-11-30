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

export function computeResize({
  edge = 'top-left',
  dock = DEFAULT_DOCK,
  startRect = { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
  dx = 0,
  dy = 0,
  viewportWidth = 1440,
  viewportHeight = 900,
} = {}) {
  const w0 = Number(startRect?.width) || DEFAULT_WIDTH
  const h0 = Number(startRect?.height) || DEFAULT_HEIGHT
  let nextW = w0
  let nextH = h0

  if (edge === 'top' || edge === 'top-left' || edge === 'top-right') {
    nextH = h0 - dy
  }

  const symmetricScale = dock === 'bottom-center' ? 2 : 1
  if (edge === 'left' || edge === 'top-left') {
    nextW = w0 - dx * symmetricScale
  } else if (edge === 'right' || edge === 'top-right') {
    nextW = w0 + dx * symmetricScale
  }

  return clampFloatingRect({
    width: nextW,
    height: nextH,
    viewportWidth,
    viewportHeight,
  })
}
