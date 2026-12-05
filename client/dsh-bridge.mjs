export function getService(ctx, key) {
  try {
    return typeof ctx?.get === 'function' ? (ctx.get(key) ?? null) : (ctx?.[key] ?? null)
  } catch {
    return null
  }
}

export function findConversationContext() {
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

export function formatSessionTitle(summary, langIsEn) {
  if (!summary) return langIsEn ? 'New Chat' : '新会话'
  const explicit = typeof summary.title === 'string' ? summary.title.trim() : ''
  if (explicit) return explicit
  if (summary.blank) return langIsEn ? 'New Chat' : '新会话'
  const fallback = typeof summary.displayTitle === 'string' ? summary.displayTitle.trim() : ''
  if (fallback && fallback !== 'workspace') return fallback
  return langIsEn ? 'Untitled' : '未命名'
}

export function snapshotInputSignal(snap) {
  return {
    draftRev: Number(snap?.draftRev) || 0,
    draft: String(snap?.draft || ''),
    occLen: Array.isArray(snap?.occurrences) ? snap.occurrences.length : 0,
    attLen: Array.isArray(snap?.attachmentIds) ? snap.attachmentIds.length : 0,
  }
}

function isPureDeletion(prevText, nextText) {
  if (nextText.length >= prevText.length) return false
  let prefix = 0
  while (prefix < nextText.length && prevText[prefix] === nextText[prefix]) prefix += 1
  let suffix = 0
  while (suffix < nextText.length - prefix && prevText[prevText.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]) suffix += 1
  return prefix + suffix >= nextText.length
}

export function shouldWakeOnInputChange(prev, next) {
  if (!prev || !next) return false
  // Attachments and reference chips can update independently of Lexical's draftRev
  if (next.attLen > prev.attLen) return true
  if (next.occLen > prev.occLen) return true
  const revAdvanced = next.draftRev > prev.draftRev || (next.draftRev === 0 && prev.draftRev === 0)
  if (!revAdvanced) return false
  const normNext = next.draft.replace(/\s+/gu, ' ').trim()
  if (normNext.length === 0 || next.draft === prev.draft) return false
  const normPrev = prev.draft.replace(/\s+/gu, ' ').trim()
  if (isPureDeletion(normPrev, normNext)) return false
  return true
}

export function shouldWakeOnSessionSwitch(prevSid, nextSid, nextSignal) {
  if (!prevSid || !nextSid || prevSid === nextSid || !nextSignal) return false
  return nextSignal.draft.trim().length > 0 || nextSignal.occLen > 0 || nextSignal.attLen > 0
}

export function subscribeSessionInputAutoWake({ ctx, sessionId, prevSessionId = '', onWake }) {
  if (!sessionId || typeof onWake !== 'function') return () => {}
  const sessions = getService(ctx, 'sessions')
  const conversation = getService(ctx, 'conversation')
  const binding = typeof sessions?.binding === 'function' ? sessions.binding(sessionId) : null
  const input = binding?.ctx && typeof conversation?.input?.for === 'function'
    ? conversation.input.for(binding.ctx)
    : null
  if (!input?.state?.subscribe) return () => {}

  let prev = snapshotInputSignal(input.state.getSnapshot?.())
  if (shouldWakeOnSessionSwitch(prevSessionId, sessionId, prev)) {
    onWake()
  }

  return input.state.subscribe(() => {
    const next = snapshotInputSignal(input.state.getSnapshot?.())
    const wake = shouldWakeOnInputChange(prev, next)
    prev = next
    if (wake) onWake()
  })
}

export function readPrefsWithFallback(storage, storageKey, legacyStorageKey) {
  if (!storage || typeof storage.getItem !== 'function') return null
  for (const key of [storageKey, legacyStorageKey].filter(Boolean)) {
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {}
  }
  return null
}

export function writePrefsToStorage(storage, storageKey, next) {
  if (!storage || typeof storage.setItem !== 'function' || !storageKey) return
  try {
    storage.setItem(storageKey, JSON.stringify(next))
  } catch {}
}

export function exitRightbarFullscreen(ctx) {
  const sr = getService(ctx, 'sidebarRight')
  try {
    if (typeof sr?.toggleFullscreen === 'function') {
      const target = typeof sr?.commandTarget === 'function' ? sr.commandTarget(null) : undefined
      sr.toggleFullscreen(target)
      return
    }
  } catch {}
  if (typeof document === 'undefined') return
  const btn = document.querySelector('[data-sidebar-right-panel="fullscreen"] button[aria-label*="全屏"], [data-sidebar-right-panel="fullscreen"] button[aria-label*="Fullscreen"], [data-sidebar-right-panel="fullscreen"] button[aria-label*="退出"]')
  btn?.click?.()
}
