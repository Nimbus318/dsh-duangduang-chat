# dsh-duangduang-chat

[中文](./README.md) · [Details (EN)](./docs/DETAIL.md) · [插件详情（中文）](./docs/DETAIL.zh.md)

> **A spring-physics ("duangduang") floating, collapsible, and minimizable conversation overlay for DeepSeek Harness when the Right Sidebar enters fullscreen.**  
> Free 2D upward drag · 3-zone magnetic spring snap · Center-adaptive resize · Zero third-plugin coupling · Native light/dark theme tokens.

---

## Why This Exists

While moving [Niuma Broker (`dsh-niuma-broker`)](https://github.com/Nimbus318/dsh-niuma-broker) **v0.2.0** into the DeepSeek Harness Right Sidebar and building its fullscreen workbench, analyzing job matches and market insights in fullscreen felt seamless—until needing to exit fullscreen every time to chat broke flow.

So we extracted this interaction layer into **`dsh-duangduang-chat`**: a **zero-coupling** floating conversation overlay that works over **any** DeepSeek Harness Right Sidebar fullscreen plugin. Whether paired with [dsh-niuma-broker v0.2.0+](https://github.com/Nimbus318/dsh-niuma-broker) or any other sidebar workbench, you can drag, collapse, minimize, or auto-wake chat right over fullscreen.

---

### 1. Free 2D Drag & 3-Zone Magnetic Spring Snap

Drag the header in any direction (including upward) with release velocity preserved, snapping cleanly back to **Bottom Left / Bottom Center / Bottom Right** via 2D underdamped spring physics—and seamlessly interruptible mid-flight.

![Free 2D drag and 3-zone magnetic spring snap](docs/media/drag-snap.gif)

---

### 2. Center-Adaptive Resize & Spring Re-Center

While docked at Bottom Center, resize from left, right, top-left, or top-right edges: dragging anchors the opposite edge 1:1, and releasing springs smoothly back to dead center.

![Center-adaptive resize springing back to center](docs/media/center-resize.gif)

---

### 3. Animated Split-Restore Cue

At rest, the button renders a clean rounded fullscreen icon; on hover, a fine vertical divider slides in with a sidebar tint to signal exiting fullscreen back to split view.

![Animated split-restore icon on hover](docs/media/split-restore-icon.gif)

---

### 4. 3-Mode Lifecycle (Expanded / Compact Pill / Minimized Bubble) & Session Switcher

Click outside to collapse into a compact pill, click `-` to tuck into a floating bubble, and click to spring open. Whenever any sidebar plugin writes a draft, `@` reference, or attachment to the active session, DSH-native input observation wakes the overlay automatically with zero cross-plugin coupling.

![3-mode lifecycle and session switcher](docs/media/modes-lifecycle.gif)

---

### 5. Native Light / Dark Theme Adaptation

Built strictly with DSH `--dsw-*` design tokens to follow host light/dark mode automatically, with full `prefers-reduced-motion: reduce` support.

![Dark mode and 3-zone magnetic snap](docs/media/dark-mode.png)

---

## Local Build & Install

```bash
npm install
npm run build
npm test
npm run pack:release
```

Install the locally packed tarball into DeepSeek Harness (quit the Desktop app first):

```bash
# Desktop profile
dsh plugin --profile desktop add --force ./artifacts/dsh-duangduang-chat-0.1.0.tgz

# Web profile
dsh plugin --profile web add --force ./artifacts/dsh-duangduang-chat-0.1.0.tgz
```

> **Recommended Companion**: Pair with [dsh-niuma-broker](https://github.com/Nimbus318/dsh-niuma-broker) (v0.2.0+) to keep `@`/`+` chat workflows right inside the floating overlay while using the fullscreen Right Sidebar workbench—zero runtime coupling, installed independently.

---

## Project Structure

```text
client/
├── geometry.mjs     # Pure math: viewport bounds, 3-zone Voronoi snap, 5-edge resize, 2D rubber-band & spring step
├── spring.mjs       # 2D GPU spring controller (lockstep convRoot + chrome translate3d sync)
├── gestures.mjs     # Header 2D drag & 5-edge resize pointer lifecycle (momentum decay & pointercancel rebound)
├── dsh-bridge.mjs   # DSH host DOM observation, native input/focus auto-wake, fullscreen exit, prefs migration
├── icons.jsx        # Minimalist SVG icon set & clipped hover divider animation
├── SessionMenu.jsx  # Viewport-adaptive recent session switcher
├── index.jsx        # FloatingChatOverlay orchestration & portal mount
└── styles.css       # --dsw-* token-only stylesheet
```

## License

[MIT](./LICENSE)
