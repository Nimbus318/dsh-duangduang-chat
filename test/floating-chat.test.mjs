import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  clampFloatingLeft,
  clampFloatingRect,
  computeBubblePosition,
  computeDraggedPosition,
  computeFloatingLeft,
  computeResize,
  EDGE_MARGIN,
  MIN_SPRING_EDGE_MARGIN,
  resolveReleaseDock,
  resolveSnapDock,
  rubberBand,
  softClamp,
  SPRING_DEFAULTS,
  stepSpring2D,
} from '../client/geometry.mjs'

test('clampFloatingRect respects min/max viewport bounds', () => {
  assert.deepEqual(clampFloatingRect({ width: 100, height: 120, viewportWidth: 1440, viewportHeight: 900 }), {
    width: 340,
    height: 280,
  })
  assert.deepEqual(clampFloatingRect({ width: 2000, height: 1500, viewportWidth: 1440, viewportHeight: 900 }), {
    width: 1408,
    height: 828,
  })
})

test('resolveSnapDock and computeFloatingLeft position across 3 horizontal zones cleanly', () => {
  assert.equal(resolveSnapDock(200, 1440), 'bottom-left')
  assert.equal(resolveSnapDock(720, 1440), 'bottom-center')
  assert.equal(resolveSnapDock(1200, 1440), 'bottom-right')

  assert.equal(computeFloatingLeft({ dock: 'bottom-left', width: 420, viewportWidth: 1440 }), 16)
  assert.equal(computeFloatingLeft({ dock: 'bottom-center', width: 420, viewportWidth: 1440 }), 510)
  assert.equal(computeFloatingLeft({ dock: 'bottom-right', width: 420, viewportWidth: 1440 }), 1004)
})

test('computeBubblePosition anchors minimized bubble to active dock edge', () => {
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-left', viewportWidth: 1440 }), { left: 16, bottom: 16 })
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-center', viewportWidth: 1440 }), { left: 697, bottom: 16 })
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-right', viewportWidth: 1440 }), { left: 1378, bottom: 16 })
})

test('computeResize supports all 5 edges while anchoring the opposite edge cleanly', () => {
  const start = { width: 420, height: 480 }
  assert.deepEqual(computeResize({ edge: 'left', dock: 'bottom-right', startRect: start, dx: -80, dy: 0 }), {
    left: 924,
    width: 500,
    height: 480,
  })
  assert.deepEqual(computeResize({ edge: 'right', dock: 'bottom-right', startRect: start, dx: -80, dy: 0 }), {
    left: 1004,
    width: 340,
    height: 480,
  })
  assert.deepEqual(computeResize({ edge: 'top', dock: 'bottom-right', startRect: start, dx: 0, dy: -60 }), {
    left: 1004,
    width: 420,
    height: 540,
  })
  assert.deepEqual(computeResize({ edge: 'top-left', dock: 'bottom-right', startRect: start, dx: -50, dy: -40 }), {
    left: 954,
    width: 470,
    height: 520,
  })
  assert.deepEqual(computeResize({ edge: 'top-right', dock: 'bottom-left', startRect: start, dx: 60, dy: -30 }), {
    left: 16,
    width: 480,
    height: 510,
  })
  assert.deepEqual(computeResize({ edge: 'right', dock: 'bottom-center', startRect: start, dx: 25, dy: 0 }), {
    left: 510,
    width: 445,
    height: 480,
  })
  assert.equal(clampFloatingLeft({ left: 1004, width: 420, viewportWidth: 1000 }), 564)
})

test('computeDraggedPosition allows free upward 2D dragging and rubber-bands past viewport edges', () => {
  // Dragging upward (dy = -260) and left (dx = -120) from bottom-right moves freely 1:1
  const up = computeDraggedPosition({
    startLeft: 1004,
    startBottom: EDGE_MARGIN,
    dx: -120,
    dy: -260,
    width: 420,
    height: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
  })
  assert.deepEqual(up, { left: 884, bottom: 276 })

  // Dragging downward below bottom edge cushions via rubberBand instead of hard jumping
  const down = computeDraggedPosition({
    startLeft: 510,
    startBottom: EDGE_MARGIN,
    dx: 0,
    dy: 100,
    width: 420,
    height: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
  })
  assert.ok(down.bottom < EDGE_MARGIN && down.bottom > EDGE_MARGIN - 36)
  assert.equal(down.left, 510)

  // Dragging far above top edge cushions via rubberBand
  const overTop = computeDraggedPosition({
    startLeft: 510,
    startBottom: EDGE_MARGIN,
    dx: 0,
    dy: -1200,
    width: 420,
    height: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
  })
  const maxBottom = 900 - 300 - EDGE_MARGIN
  assert.ok(overTop.bottom > maxBottom && overTop.bottom < maxBottom + 36)
  assert.equal(rubberBand(0), 0)
})

test('resolveReleaseDock honors slow drop zones and brisk flick momentum', () => {
  assert.equal(resolveReleaseDock({ centerX: 720, vx: 0, viewportWidth: 1440 }), 'bottom-center')
  assert.equal(resolveReleaseDock({ centerX: 250, vx: 0, viewportWidth: 1440 }), 'bottom-left')
  // Quick leftward flick from near right-center boundary crosses smoothly into bottom-center
  assert.equal(resolveReleaseDock({ centerX: 1020, vx: -1200, viewportWidth: 1440 }), 'bottom-center')
  // Quick rightward flick from center crosses smoothly into bottom-right
  assert.equal(resolveReleaseDock({ centerX: 860, vx: 1200, viewportWidth: 1440 }), 'bottom-right')
})

test('stepSpring2D produces crisp underdamped overshoot and settles cleanly onto target', () => {
  // Simulate dropping from upward-dragged position (left=880, bottom=320) -> bottom-center (left=510, bottom=16)
  let state = { x: 880, y: 320, vx: -150, vy: 80, settled: false }
  const target = { x: 510, y: EDGE_MARGIN }
  let minX = state.x
  let minY = state.y
  let settledFrame = -1

  for (let frame = 1; frame <= 120; frame += 1) {
    state = stepSpring2D(state, target, 1 / 60, SPRING_DEFAULTS)
    minX = Math.min(minX, state.x)
    minY = Math.min(minY, state.y)
    if (state.settled) {
      settledFrame = frame
      break
    }
  }

  assert.ok(minX < target.x - 10, `expected horizontal overshoot below ${target.x}, got ${minX}`)
  assert.ok(minY < target.y - 10, `expected vertical overshoot below ${target.y}, got ${minY}`)
  assert.ok(settledFrame > 15 && settledFrame <= 65, `expected settle in 0.25s..1.1s, settled at frame ${settledFrame}`)
  assert.equal(state.x, target.x)
  assert.equal(state.y, target.y)

  // softClamp keeps vertical/edge overshoot visible inside the 16px margin without clipping past 4px
  const renderedOvershoot = softClamp(minY, MIN_SPRING_EDGE_MARGIN, 600, 8)
  assert.ok(renderedOvershoot >= MIN_SPRING_EDGE_MARGIN && renderedOvershoot < EDGE_MARGIN)
  assert.equal(softClamp(300, MIN_SPRING_EDGE_MARGIN, 600, 8), 300)
})

test('center-docked resize settles cleanly back to viewport center across all horizontal edges', () => {
  const vw = 1440
  const start = { left: 510, width: 420, height: 480 }
  for (const [edge, dx, dy] of [['left', -120, 0], ['right', 140, 0], ['top-left', -90, -40], ['top-right', 110, -50]]) {
    const resized = computeResize({ edge, dock: 'bottom-center', startRect: start, dx, dy, viewportWidth: vw, viewportHeight: 900 })
    const recenteredLeft = computeFloatingLeft({ dock: 'bottom-center', width: resized.width, viewportWidth: vw })
    assert.ok(Math.abs((recenteredLeft + resized.width / 2) - vw / 2) <= 0.5, `edge=${edge} should recenter cleanly`)
    assert.notEqual(resized.left, recenteredLeft, `edge=${edge} should displace during drag and spring-recenter on release`)
  }
})

test('dist/client.js bundles cleanly via DSH ModuleLoader without CSS data-theme selectors', () => {
  const bundle = readFileSync(new URL('../dist/client.js', import.meta.url), 'utf8')
  const src = readFileSync(new URL('../client/index.jsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../client/styles.css', import.meta.url), 'utf8')
  assert.match(bundle, /window\.__ModuleLoader__\.load\(\{id:"dsh-floating-chat"/)
  assert.doesNotMatch(css, /\[data-theme/i)
  assert.match(css, /-webkit-app-region:\s*no-drag/)
  assert.match(css, /overflow-y:\s*auto/)
  assert.doesNotMatch(css, /--dsh-chat-content-width-resolved:/)
  assert.match(css, /\[data-width-handle\]/)
  assert.match(css, /\[data-dsh-fc-mode="expanded"\] \[data-composer-dock\][\s\S]*flex-wrap:\s*wrap/)
  assert.match(css, /div\[data-phase="hero"\]\[data-dsh-fc-active="1"\]:has\(\[data-composer-overlay\] :is\(\[role="listbox"\], \[role="menu"\]\)\)/)
  assert.doesNotMatch(css, /div\[data-phase\]\[data-dsh-fc-active="1"\]:has\(\[data-composer-overlay\] :is\(\[role="listbox"\], \[role="menu"\]\)\)/)
  assert.match(css, /div\[data-phase="active"\]\[data-dsh-fc-active="1"\]\[data-dsh-fc-mode="expanded"\]:has\(\[data-composer-overlay\] :is\(\[role="listbox"\], \[role="menu"\]\)\)\s+\[data-composer-seat\]\s*\{[\s\S]*--dsh-composer-text-max-height:\s*44px/)
  assert.match(css, /\[data-phase="hero"\]\[data-dsh-fc-active="1"\]/)
  assert.match(css, /\[data-chain-overlay-fallback\]/)
  assert.match(css, /justify-content:\s*flex-start/)
  assert.match(src, /data-dsh-fc-phase/)
  assert.match(src, /availAbove >= 160/)
  assert.match(src, /env\.phase === 'hero' \? \['left', 'right'\]/)
  assert.match(src, /dsh-fc-grip/)
  assert.match(css, /--dsh-composer-text-max-height:\s*112px/)
  assert.match(css, /\[data-dsh-fc-mode="compact"\]\s+\[data-conversation-scroll\]\s*>\s*:not\(\[data-composer-seat\]\):not\(:has\(\[data-composer-seat\]\)\)[\s\S]*display:\s*none\s*!important/)
  assert.match(css, /div\[class\*="composerHero"\][\s\S]*padding-bottom:\s*0/)
  assert.match(css, /\[data-composer-dock\]:empty/)
  assert.match(css, /\.dsh-fc-split-divider[\s\S]*opacity:\s*0[\s\S]*translateX\(-7\.25px\)/)
  assert.match(css, /\.dsh-fc-split-btn:hover \.dsh-fc-split-divider/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.match(src, /dsh-fc-split-btn/)
  assert.match(src, /stepSpring2D/)
  assert.match(src, /computeDraggedPosition/)
  assert.doesNotMatch(src, /writePrefs\(\{[^}]*left:/)
})
