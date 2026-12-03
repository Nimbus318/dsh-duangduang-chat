import React from 'react'

export function DragGripIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      <circle cx="3.25" cy="2.5" r="1.1" />
      <circle cx="3.25" cy="6" r="1.1" />
      <circle cx="3.25" cy="9.5" r="1.1" />
      <circle cx="7.75" cy="2.5" r="1.1" />
      <circle cx="7.75" cy="6" r="1.1" />
      <circle cx="7.75" cy="9.5" r="1.1" />
    </svg>
  )
}

export function ChatBubbleIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4C7.03 4 3 7.36 3 11.5c0 2.08 1.02 3.96 2.67 5.32-.18 1.32-.78 2.58-1.56 3.39-.17.18-.02.47.22.43 1.56-.24 3.31-.82 4.49-1.53.99.25 2.07.39 3.18.39 4.97 0 9-3.36 9-7.5S16.97 4 12 4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function MinimizeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function SplitRestoreIcon() {
  const clipId = React.useId()
  return (
    <svg
      className="dsh-fc-split-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2.25" y="3" width="11.5" height="10" rx="1.8" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          className="dsh-fc-split-pane"
          x="9.5"
          y="3"
          width="4.25"
          height="10"
          fill="currentColor"
        />
        <line
          className="dsh-fc-split-divider"
          x1="9.5"
          y1="2.25"
          x2="9.5"
          y2="13.75"
          stroke="currentColor"
          strokeWidth="1.35"
        />
      </g>
      <rect
        className="dsh-fc-split-frame"
        x="2.25"
        y="3"
        width="11.5"
        height="10"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.35"
      />
    </svg>
  )
}

export function ChevronDownIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.25 6.25 8 10l3.75-3.75" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
