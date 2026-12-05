# DuangDuang Chat · 弹弹悬浮窗

> **A spring-physics floating, collapsible, and minimizable conversation overlay for DeepSeek Harness when the Right Sidebar enters fullscreen.**

## Origin Story

While migrating [Niuma Broker (`dsh-niuma-broker`)](https://github.com/Nimbus318/dsh-niuma-broker) **v0.2.0** into the DeepSeek Harness Right Sidebar and building its fullscreen workbench, browsing market insights, comparing jobs, and inspecting resume diffs felt great—except having to exit fullscreen just to send a quick message broke flow.

So we extracted the floating conversation overlay into **`dsh-duangduang-chat`**: a standalone, **zero-coupling** DSH plugin that works seamlessly over **any** Right Sidebar fullscreen plugin (including `dsh-niuma-broker` v0.2.0+ as a natural companion).

## Highlights

- **Free 2D Drag & 3-Zone Magnetic Spring Snap**: Drag the header in any direction (including upward) with rubber-band viewport edges and release momentum, snapping cleanly to **Bottom Left / Bottom Center / Bottom Right** via 2D underdamped spring physics that can be interrupted mid-flight.
- **Center-Adaptive 5-Edge Resize**: Resize from left, top-left, top, top-right, or right edges. While docked at Bottom Center, dragging anchors the opposite edge 1:1 and springs smoothly back to dead center on release.
- **3-Mode Lifecycle (Expanded / Compact Pill / Minimized Bubble)**: Click outside to collapse into a compact pill, click `-` to tuck into a floating bubble, and click to bounce back open. Whenever any sidebar plugin inserts a draft, `@` reference, or attachment into the active conversation, DSH-native input observation wakes the overlay automatically—with zero cross-plugin coupling.
- **Animated Split-Restore & Session Switcher**: Switch between recent conversations or start a new chat directly from the floating header, and hover the split-restore button for an animated divider cue to exit fullscreen.
- **DSH-Native Tokens & Accessibility**: Built exclusively with DSH `--dsw-*` tokens for automatic light/dark adaptation and full `prefers-reduced-motion: reduce` support.

## Preferences & Zero-Coupling Notes

- Dock position and dimensions are stored locally in `localStorage` under `dsh-duangduang-chat:prefs:v1` (with automatic one-way fallback migration from legacy `dsh-floating-chat:prefs:v1`).
- Runs purely as a client overlay with zero runtime dependencies and zero coupling to any third-party plugin.
