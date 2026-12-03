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
  resolveSnapDock,
  rubberBand,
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

test('resolveSnapDock and computeFloatingLeft position across 3 horizontal zones cleanly (including wide windows)', () => {
  assert.equal(resolveSnapDock(200, 1440), 'bottom-left')
  assert.equal(resolveSnapDock(720, 1440), 'bottom-center')
  assert.equal(resolveSnapDock(1200, 1440), 'bottom-right')

  assert.equal(computeFloatingLeft({ dock: 'bottom-left', width: 420, viewportWidth: 1440 }), 16)
  assert.equal(computeFloatingLeft({ dock: 'bottom-center', width: 420, viewportWidth: 1440 }), 510)
  assert.equal(computeFloatingLeft({ dock: 'bottom-right', width: 420, viewportWidth: 1440 }), 1004)

  // Wide window (800px on 1024px viewport): dock centers are 416 / 512 / 608 -> thresholds 464 & 560
  const draggedLeft = computeDraggedPosition({
    startLeft: 112, startBottom: EDGE_MARGIN, dx: -300, dy: 0, width: 800, height: 480, viewportWidth: 1024, viewportHeight: 900,
  })
  const draggedRight = computeDraggedPosition({
    startLeft: 112, startBottom: EDGE_MARGIN, dx: 300, dy: 0, width: 800, height: 480, viewportWidth: 1024, viewportHeight: 900,
  })
  assert.equal(resolveSnapDock(draggedLeft.left + 400, 1024, 800, 'bottom-center'), 'bottom-left')
  assert.equal(resolveSnapDock(draggedRight.left + 400, 1024, 800, 'bottom-center'), 'bottom-right')
  assert.equal(resolveSnapDock(512, 1024, 800, 'bottom-center'), 'bottom-center')
  // Full-width window where all 3 docks collapse preserves currentDock
  assert.equal(resolveSnapDock(512, 1024, 992, 'bottom-right'), 'bottom-right')
})

test('computeBubblePosition anchors minimized bubble to active dock edge', () => {
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-left', viewportWidth: 1440 }), { left: 16, bottom: 16 })
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-center', viewportWidth: 1440 }), { left: 697, bottom: 16 })
  assert.deepEqual(computeBubblePosition({ dock: 'bottom-right', viewportWidth: 1440 }), { left: 1378, bottom: 16 })
})

test('computeResize supports all 5 edges with anchored side docks and symmetric live-centered bottom-center', () => {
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
  // Center dock keeps dead center on every frame while dragged edge tracks cursor 1:1
  assert.deepEqual(computeResize({ edge: 'right', dock: 'bottom-center', startRect: start, dx: 25, dy: 0 }), {
    left: 485,
    width: 470,
    height: 480,
  })
  assert.equal(clampFloatingLeft({ left: 1004, width: 420, viewportWidth: 1000 }), 564)
})

test('computeDraggedPosition allows free upward 2D dragging and rubber-bands past viewport edges', () => {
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

test('stepSpring2D produces full lively vertical and horizontal overshoot and settles cleanly', () => {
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

  assert.ok(minX < target.x - 20, `expected lively horizontal overshoot below ${target.x}, got ${minX}`)
  assert.ok(minY < target.y - 16, `expected lively vertical overshoot below ${target.y}, got ${minY}`)
  assert.ok(settledFrame > 18 && settledFrame <= 80, `expected settle in 0.3s..1.33s, settled at frame ${settledFrame}`)
  assert.equal(state.x, target.x)
  assert.equal(state.y, target.y)
})

test('center-docked resize stays strictly centered during drag across all 4 horizontal edges', () => {
  const vw = 1440
  const start = { left: 510, width: 420, height: 480 }
  for (const [edge, dx, dy] of [['left', -70, 0], ['right', 70, 0], ['top-left', -60, -40], ['top-right', 60, -50], ['left', 30, 0]]) {
    const resized = computeResize({ edge, dock: 'bottom-center', startRect: start, dx, dy, viewportWidth: vw, viewportHeight: 900 })
    assert.ok(Math.abs((resized.left + resized.width / 2) - vw / 2) <= 0.5, `edge=${edge} must stay centered during drag`)
    if (edge === 'right' || edge === 'top-right') {
      assert.equal(resized.left + resized.width, 930 + dx, `edge=${edge} right border should track cursor 1:1`)
    } else {
      assert.equal(resized.left, 510 + dx, `edge=${edge} left border should track cursor 1:1`)
    }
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
  assert.match(css, /touch-action:\s*none/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.match(src, /dsh-fc-split-btn/)
  assert.match(src, /stepSpring2D/)
  assert.match(src, /computeDraggedPosition/)
  assert.match(src, /window\.addEventListener\('pointercancel', onCancel\)/)
  assert.doesNotMatch(src, /writePrefs\(\{[^}]*left:/)
  assert.doesNotMatch(src, /softClamp/)
  assert.doesNotMatch(src, /resolveReleaseDock/)
})
