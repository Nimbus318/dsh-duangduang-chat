import React from 'react'
import { formatSessionTitle } from './dsh-bridge.mjs'

export function SessionMenu({
  menuRef,
  phase,
  viewport,
  boxTop,
  activeLeft,
  sessions,
  activeSid,
  langIsEn,
  onNewChat,
  onSelectSession,
}) {
  const vh = viewport.height || 900
  const vw = viewport.width || 1440
  const downTop = boxTop + 38
  const availAbove = Math.max(0, boxTop - 22)
  const availBelow = Math.max(0, vh - downTop - 16)
  const openUp = phase === 'hero'
    ? availAbove >= 160 || availAbove >= availBelow
    : availBelow < 220 && availAbove > availBelow
  const maxHeight = Math.max(96, Math.min(340, openUp ? availAbove : availBelow))
  const left = Math.max(16, Math.min(vw - 316, Math.round(activeLeft) + 8))
  const menuStyle = openUp
    ? { bottom: `${Math.max(16, vh - boxTop + 6)}px`, left: `${left}px`, maxHeight: `${maxHeight}px` }
    : { top: `${downTop}px`, left: `${left}px`, maxHeight: `${maxHeight}px` }

  return (
    <div
      ref={menuRef}
      className="dsh-fc-menu"
      data-dsh-fc-portal="1"
      role="menu"
      style={menuStyle}
    >
      <button type="button" role="menuitem" className="dsh-fc-menu-item" onClick={onNewChat}>
        <span>+ {langIsEn ? 'New Chat' : '新建对话'}</span>
      </button>
      <div className="dsh-fc-menu-sep" />
      {sessions.map(s => (
        <button
          key={s.id}
          type="button"
          role="menuitem"
          className={`dsh-fc-menu-item${s.id === activeSid ? ' is-active' : ''}`}
          onClick={() => onSelectSession(s.id)}
        >
          <span className="dsh-fc-menu-title">{formatSessionTitle(s, langIsEn)}</span>
          {s.id === activeSid && <span aria-hidden="true">✓</span>}
        </button>
      ))}
    </div>
  )
}
