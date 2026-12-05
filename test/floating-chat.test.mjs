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
import { createSpringController } from '../client/spring.mjs'
import {
  formatSessionTitle,
  readPrefsWithFallback,
  shouldWakeOnInputChange,
  shouldWakeOnSessionSwitch,
  snapshotInputSignal,
  subscribeSessionInputAutoWake,
  writePrefsToStorage,
} from '../client/dsh-bridge.mjs'

function makeFakeElement() {
  const attrs = new Map()
  const props = new Map()
  return {
    attrs,
    props,
    style: {
      transform: '',
      left: '',
      bottom: '',
      setProperty(k, v) { props.set(k, v) },
      removeProperty(k) { props.delete(k) },
    },
    setAttribute(k, v) { attrs.set(k, v) },
    removeAttribute(k) { attrs.delete(k) },
  }
}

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

  const draggedLeft = computeDraggedPosition({
    startLeft: 112, startBottom: EDGE_MARGIN, dx: -300, dy: 0, width: 800, height: 480, viewportWidth: 1024, viewportHeight: 900,
  })
  const draggedRight = computeDraggedPosition({
    startLeft: 112, startBottom: EDGE_MARGIN, dx: 300, dy: 0, width: 800, height: 480, viewportWidth: 1024, viewportHeight: 900,
  })
  assert.equal(resolveSnapDock(draggedLeft.left + 400, 1024, 800, 'bottom-center'), 'bottom-left')
  assert.equal(resolveSnapDock(draggedRight.left + 400, 1024, 800, 'bottom-center'), 'bottom-right')
  assert.equal(resolveSnapDock(512, 1024, 800, 'bottom-center'), 'bottom-center')
  assert.equal(resolveSnapDock(512, 1024, 992, 'bottom-right'), 'bottom-right')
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

test('createSpringController keeps convRoot and chrome lockstep-synced and respects reduced motion', () => {
  const conv = makeFakeElement()
  const chrome = makeFakeElement()
  let clock = 0
  const queue = new Map()
  let nextId = 1

  const spring = createSpringController({
    getElements: () => ({ conv, chrome }),
    getViewport: () => ({ width: 1440, height: 900 }),
    isFullscreen: () => true,
    prefersReducedMotion: () => false,
    requestFrame: cb => { const id = nextId++; queue.set(id, cb); return id },
    cancelFrame: id => { queue.delete(id) },
    now: () => clock,
  })

  assert.equal(spring.launch({ fromX: 820, fromY: 280, toX: 510, toY: 16, width: 420, height: 300, anchorX: 510 }), true)
  assert.equal(spring.isActive(), true)
  assert.equal(conv.style.transform, chrome.style.transform)
  assert.equal(conv.attrs.get('data-dsh-fc-animating'), '1')
  assert.equal(chrome.attrs.get('data-dsh-fc-animating'), '1')

  for (let i = 0; i < 100 && spring.isActive(); i += 1) {
    clock += 16.67
    const callbacks = Array.from(queue.values())
    queue.clear()
    for (const cb of callbacks) cb(clock)
    assert.equal(conv.style.transform, chrome.style.transform)
  }

  assert.equal(spring.isActive(), false)
  assert.equal(conv.style.transform, '')
  assert.equal(chrome.style.transform, '')
  assert.equal(conv.attrs.has('data-dsh-fc-animating'), false)

  // Reduced motion settles immediately without scheduling frames
  const rmSpring = createSpringController({
    getElements: () => ({ conv, chrome }),
    getViewport: () => ({ width: 1440, height: 900 }),
    prefersReducedMotion: () => true,
    requestFrame: () => { throw new Error('should not schedule rAF under reduced motion') },
  })
  assert.equal(rmSpring.launch({ fromX: 820, fromY: 280, toX: 510, toY: 16 }), false)
  assert.equal(conv.style.transform, '')
})

test('center-docked resize anchors opposite edge during drag and springs cleanly back to center on release', () => {
  const vw = 1440
  const start = { left: 510, width: 420, height: 480 }
  for (const [edge, dx, dy] of [['left', -120, 0], ['right', 140, 0], ['top-left', -90, -40], ['top-right', 110, -50], ['left', 60, 0]]) {
    const resized = computeResize({ edge, dock: 'bottom-center', startRect: start, dx, dy, viewportWidth: vw, viewportHeight: 900 })
    const recenteredLeft = computeFloatingLeft({ dock: 'bottom-center', width: resized.width, viewportWidth: vw })
    assert.ok(Math.abs((recenteredLeft + resized.width / 2) - vw / 2) <= 0.5, `edge=${edge} release target must be dead center`)
    assert.notEqual(resized.left, recenteredLeft, `edge=${edge} anchors opposite edge during drag before springing back to center`)
  }
})

test('DSH-native auto-wake detects draft/reference/attachment insertions, replacements, and clears accurately', () => {
  const empty = snapshotInputSignal({ draftRev: 1, draft: '', occurrences: [], attachmentIds: [] })
  const withRef = snapshotInputSignal({ draftRev: 2, draft: '', occurrences: [{ ref: '@file' }], attachmentIds: [] })
  const withText = snapshotInputSignal({ draftRev: 3, draft: '请先结合这份简历和方向聊几句生成初稿，梳理核心亮点并列出待补充信息', occurrences: [{ ref: '@file' }], attachmentIds: [] })
  const replacedShorter = snapshotInputSignal({ draftRev: 4, draft: '请先导入这份简历并提取核心经历与技术栈', occurrences: [{ ref: '@file' }], attachmentIds: [] })
  const replacedEqual = snapshotInputSignal({ draftRev: 5, draft: '请先对比这份岗位并总结核心差距与建议', occurrences: [{ ref: '@file' }], attachmentIds: [] })
  const withAttachmentSameRev = snapshotInputSignal({ draftRev: 5, draft: replacedEqual.draft, occurrences: [{ ref: '@file' }], attachmentIds: ['att-1'] })
  const backgroundTrim = snapshotInputSignal({ draftRev: 6, draft: '总结核心差距与建议', occurrences: [{ ref: '@file' }], attachmentIds: ['att-1'] })
  const cleared = snapshotInputSignal({ draftRev: 7, draft: '', occurrences: [], attachmentIds: [] })

  assert.equal(shouldWakeOnInputChange(empty, withRef), true)
  assert.equal(shouldWakeOnInputChange(withRef, withText), true)
  assert.equal(shouldWakeOnInputChange(withText, replacedShorter), true)
  assert.equal(shouldWakeOnInputChange(replacedShorter, replacedEqual), true)
  assert.equal(shouldWakeOnInputChange(replacedEqual, withAttachmentSameRev), true)
  assert.equal(shouldWakeOnInputChange(withAttachmentSameRev, backgroundTrim), false)
  assert.equal(
    shouldWakeOnInputChange(
      snapshotInputSignal({ draftRev: 1, draft: 'Review old code' }),
      snapshotInputSignal({ draftRev: 2, draft: 'Review code' }),
    ),
    false,
  )
  assert.equal(shouldWakeOnInputChange(withText, cleared), false)
  assert.equal(shouldWakeOnInputChange(empty, empty), false)

  assert.equal(shouldWakeOnSessionSwitch('', 's1', withText), false)
  assert.equal(shouldWakeOnSessionSwitch('s1', 's2', empty), false)
  assert.equal(shouldWakeOnSessionSwitch('s1', 's2', withText), true)

  // End-to-end subscription test against mock DSH services
  let snap = { draftRev: 1, draft: '', occurrences: [], attachmentIds: [] }
  const listeners = new Set()
  const fakeCtx = {
    get(key) {
      if (key === 'sessions') return { binding: id => (id === 's1' ? { ctx: { id } } : null) }
      if (key === 'conversation') {
        return {
          input: {
            for: () => ({
              state: {
                getSnapshot: () => snap,
                subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
              },
            }),
          },
        }
      }
      return null
    },
  }
  let wakes = 0
  const unsub = subscribeSessionInputAutoWake({ ctx: fakeCtx, sessionId: 's1', onWake: () => { wakes += 1 } })
  assert.equal(wakes, 0)
  snap = { draftRev: 2, draft: 'hello', occurrences: [], attachmentIds: [] }
  for (const fn of listeners) fn()
  assert.equal(wakes, 1)
  snap = { draftRev: 3, draft: '', occurrences: [], attachmentIds: [] }
  for (const fn of listeners) fn()
  assert.equal(wakes, 1)
  unsub()
  assert.equal(listeners.size, 0)

  assert.equal(formatSessionTitle(null, false), '新会话')
  assert.equal(formatSessionTitle({ blank: true }, true), 'New Chat')
  assert.equal(formatSessionTitle({ title: '性能调优' }, false), '性能调优')
})

test('preferences storage migrates legacy dsh-floating-chat prefs one-way into dsh-duangduang-chat', () => {
  const store = new Map([
    ['dsh-floating-chat:prefs:v1', JSON.stringify({ dock: 'bottom-left', width: 460, height: 500 })],
  ])
  const fakeStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)) },
  }

  assert.deepEqual(
    readPrefsWithFallback(fakeStorage, 'dsh-duangduang-chat:prefs:v1', 'dsh-floating-chat:prefs:v1'),
    { dock: 'bottom-left', width: 460, height: 500 },
  )

  writePrefsToStorage(fakeStorage, 'dsh-duangduang-chat:prefs:v1', { dock: 'bottom-center', width: 520, height: 540 })
  assert.deepEqual(
    readPrefsWithFallback(fakeStorage, 'dsh-duangduang-chat:prefs:v1', 'dsh-floating-chat:prefs:v1'),
    { dock: 'bottom-center', width: 520, height: 540 },
  )
  assert.deepEqual(
    JSON.parse(store.get('dsh-floating-chat:prefs:v1')),
    { dock: 'bottom-left', width: 460, height: 500 },
  )

  store.set('dsh-duangduang-chat:prefs:v1', '{invalid-json')
  assert.deepEqual(
    readPrefsWithFallback(fakeStorage, 'dsh-duangduang-chat:prefs:v1', 'dsh-floating-chat:prefs:v1'),
    { dock: 'bottom-left', width: 460, height: 500 },
  )
})

test('dist/client.js bundles cleanly with zero third-plugin coupling and strict token/CSS contracts', () => {
  const bundle = readFileSync(new URL('../dist/client.js', import.meta.url), 'utf8')
  const indexSrc = readFileSync(new URL('../client/index.jsx', import.meta.url), 'utf8')
  const iconsSrc = readFileSync(new URL('../client/icons.jsx', import.meta.url), 'utf8')
  const menuSrc = readFileSync(new URL('../client/SessionMenu.jsx', import.meta.url), 'utf8')
  const bridgeSrc = readFileSync(new URL('../client/dsh-bridge.mjs', import.meta.url), 'utf8')
  const springSrc = readFileSync(new URL('../client/spring.mjs', import.meta.url), 'utf8')
  const gesturesSrc = readFileSync(new URL('../client/gestures.mjs', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../client/styles.css', import.meta.url), 'utf8')
  const allClientSrc = [indexSrc, iconsSrc, menuSrc, bridgeSrc, springSrc, gesturesSrc, css].join('\n')

  assert.match(bundle, /window\.__ModuleLoader__\.load\(\{id:"dsh-duangduang-chat"/)
  assert.match(indexSrc, /const STYLE_ATTR = 'data-dsh-duangduang-chat-css'/)
  assert.match(indexSrc, /const STORAGE_KEY = 'dsh-duangduang-chat:prefs:v1'/)
  assert.match(indexSrc, /const LEGACY_STORAGE_KEY = 'dsh-floating-chat:prefs:v1'/)
  assert.match(indexSrc, /id:\s*'dsh-duangduang-chat\/overlay'/)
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
  assert.match(css, /--dsh-composer-text-max-height:\s*112px/)
  assert.match(css, /\[data-dsh-fc-mode="compact"\]\s+\[data-conversation-scroll\]\s*>\s*:not\(\[data-composer-seat\]\):not\(:has\(\[data-composer-seat\]\)\)[\s\S]*display:\s*none\s*!important/)
  assert.match(css, /div\[class\*="composerHero"\][\s\S]*padding-bottom:\s*0/)
  assert.match(css, /\[data-composer-dock\]:empty/)
  assert.match(css, /\.dsh-fc-split-divider[\s\S]*opacity:\s*0[\s\S]*translateX\(-7\.25px\)/)
  assert.match(css, /\.dsh-fc-split-btn:hover \.dsh-fc-split-divider/)
  assert.match(css, /touch-action:\s*none/)
  assert.match(css, /\[data-dsh-fc-mode="minimized"\][\s\S]*clip-path:\s*inset\(100%\)/)
  assert.doesNotMatch(css, /\[data-dsh-fc-mode="minimized"\][\s\S]*visibility:\s*hidden/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)

  assert.match(indexSrc, /'bottom-center':\s*'正下方'/)
  assert.match(indexSrc, /data-dsh-fc-phase/)
  assert.match(indexSrc, /env\.phase === 'hero' \? \['left', 'right'\]/)
  assert.match(indexSrc, /dsh-fc-grip/)
  assert.match(indexSrc, /dsh-fc-split-btn/)
  assert.match(gesturesSrc, /window\.addEventListener\('pointercancel', onCancel\)/)
  assert.match(menuSrc, /availAbove >= 160/)
  assert.doesNotMatch(indexSrc, /writePrefs\(\{[^}]*left:/)

  // Strict decoupling: zero third-plugin identifiers or custom cross-plugin wake events
  assert.doesNotMatch(allClientSrc, /中下方/)
  assert.doesNotMatch(allClientSrc, /ca-sb-/i)
  assert.doesNotMatch(allClientSrc, /niuma/i)
  assert.doesNotMatch(allClientSrc, /floating-chat-expand/)
})
