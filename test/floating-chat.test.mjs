import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  clampFloatingLeft,
  clampFloatingRect,
  computeBubblePosition,
  computeFloatingLeft,
  computeResize,
  resolveSnapDock,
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
})
