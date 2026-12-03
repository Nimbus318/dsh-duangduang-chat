import { DEFAULT_HEIGHT, DEFAULT_WIDTH, EDGE_MARGIN, SPRING_DEFAULTS, stepSpring2D } from './geometry.mjs'

export function createSpringController({
  getElements,
  getViewport,
  isFullscreen,
  prefersReducedMotion = () => false,
  requestFrame = cb => requestAnimationFrame(cb),
  cancelFrame = id => cancelAnimationFrame(id),
  now = () => performance.now(),
} = {}) {
  const state = {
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
  }

  const applyOffset = (tx, ty) => {
    const { conv, chrome } = getElements?.() || {}
    const value = (tx === 0 && ty === 0) ? '' : `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`
    if (conv) conv.style.transform = value
    if (chrome) chrome.style.transform = value
  }

  const getLiveCoords = () => {
    const vp = getViewport?.() || { width: 1440, height: 900 }
    const maxX = Math.max(0, (Number(vp.width) || 1440) - state.width)
    const maxY = Math.max(0, (Number(vp.height) || 900) - state.height)
    return {
      x: Math.max(0, Math.min(maxX, state.x)),
      y: Math.max(0, Math.min(maxY, state.y)),
    }
  }

  const syncToDOM = () => {
    if (!state.active) return
    const coords = getLiveCoords()
    applyOffset(coords.x - state.anchorX, state.anchorY - coords.y)
  }

  const setAnimatingAttr = active => {
    const { conv, chrome } = getElements?.() || {}
    if (active) {
      conv?.setAttribute?.('data-dsh-fc-animating', '1')
      chrome?.setAttribute?.('data-dsh-fc-animating', '1')
    } else {
      conv?.removeAttribute?.('data-dsh-fc-animating')
      chrome?.removeAttribute?.('data-dsh-fc-animating')
    }
  }

  const stop = (clearVisual = true) => {
    if (state.raf !== null) {
      cancelFrame(state.raf)
      state.raf = null
    }
    state.active = false
    setAnimatingAttr(false)
    if (clearVisual) applyOffset(0, 0)
  }

  const launch = ({
    fromX,
    fromY,
    toX,
    toY,
    vx = 0,
    vy = 0,
    width = DEFAULT_WIDTH,
    height = DEFAULT_HEIGHT,
    anchorX = toX,
    anchorY = EDGE_MARGIN,
  }) => {
    stop(false)
    const { conv, chrome } = getElements?.() || {}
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
      applyOffset(0, 0)
      return false
    }

    state.active = true
    state.x = fromX
    state.y = fromY
    state.vx = vx
    state.vy = vy
    state.targetX = toX
    state.targetY = toY
    state.anchorX = anchorX
    state.anchorY = anchorY
    state.width = Math.max(1, Number(width) || DEFAULT_WIDTH)
    state.height = Math.max(1, Number(height) || DEFAULT_HEIGHT)
    state.lastTs = now()

    setAnimatingAttr(true)
    syncToDOM()

    const tick = ts => {
      if (!state.active || (typeof isFullscreen === 'function' && !isFullscreen())) {
        stop(true)
        return
      }
      const dtSec = Math.min(0.05, Math.max(0.001, (ts - state.lastTs) / 1000))
      state.lastTs = ts
      const next = stepSpring2D(
        { x: state.x, y: state.y, vx: state.vx, vy: state.vy },
        { x: state.targetX, y: state.targetY },
        dtSec,
        SPRING_DEFAULTS,
      )
      state.x = next.x
      state.y = next.y
      state.vx = next.vx
      state.vy = next.vy

      if (next.settled) {
        stop(true)
        return
      }
      syncToDOM()
      state.raf = requestFrame(tick)
    }

    state.raf = requestFrame(tick)
    return true
  }

  return {
    isActive: () => state.active,
    getLiveCoords,
    applyOffset,
    syncToDOM,
    stop,
    launch,
  }
}
