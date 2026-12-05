# dsh-duangduang-chat

[English](./README.en.md) · [插件详情（中文）](./docs/DETAIL.zh.md) · [Details (EN)](./docs/DETAIL.md)

> **DeepSeek Harness 右侧栏全屏时的弹弹（duangduang）悬浮对话窗。**  
> 2D 自由上拖 · 三区磁吸弹簧回弹 · 居中缩放自适应回正 · 零第三方插件耦合 · 原生亮暗色自适应。

---

## 为什么诞生这个插件

在把 [牛马经纪人（dsh-niuma-broker）](https://github.com/Nimbus318/dsh-niuma-broker) **v0.2.0** 迁移到 DeepSeek Harness 右侧栏并做全屏工作台时，全屏看市场洞察与岗位对照非常爽，但想随时发句话就得退出全屏再切回来，节奏非常割裂。

于是我们顺手把这个交互抽离成 **`dsh-duangduang-chat`**：一个**零耦合、通用适配所有 DSH 右侧栏全屏插件**的独立悬浮对话窗。无论你在使用 [dsh-niuma-broker v0.2.0+](https://github.com/Nimbus318/dsh-niuma-broker) 还是其他右侧栏插件，全屏状态下都能随时把对话窗拖出来、收起来、或者由原生输入状态自动唤醒。

---

### 1. 自由上拖 · 三区磁吸弹簧回弹

拖住顶栏可向任意方向（含向上）自由拖动，松手后保留惯性速度，通过 2D 欠阻尼弹簧弹回 **左下角 / 正下方 / 右下角**；中途可随时再次抓起无缝打断。

![2D 上拖与三区磁吸弹簧回弹](docs/media/drag-snap.gif)

---

### 2. 居中缩放 · 松手弹回正中

停靠在正下方时，拖动左 / 右 / 左上 / 右上边拉宽或拉窄：拖动时锚定对侧边 1:1 跟手，松手瞬间弹性滑回正中。

![居中缩放后弹簧回正](docs/media/center-resize.gif)

---

### 3. 全屏恢复按钮 · Hover 细线动画

静止时呈现干净的圆角矩形全屏框；鼠标悬停时细线从左侧平滑滑入并浮现侧栏底色，提示「退出全屏回到分栏对话」。

![全屏恢复按钮 hover 细线动画](docs/media/split-restore-icon.gif)

---

### 4. 三态切换（展开 / 紧凑胶囊 / 最小化气泡）与会话切换

点击空白折叠为紧凑胶囊，点击 `-` 收为圆球气泡，点击圆球弹起展开；任意侧边栏插件向当前会话写入草稿或引用时，通过 DSH 原生输入状态自动唤醒展开，零跨插件耦合。

![三态切换与会话切换](docs/media/modes-lifecycle.gif)

---

### 5. 原生亮 / 暗色主题自适应

全程仅使用 DSH `--dsw-*` 设计令牌，自动跟随系统 / 宿主亮暗色切换，支持 `prefers-reduced-motion: reduce`。

![暗色模式与磁吸三区](docs/media/dark-mode.png)

---

## 本地构建与安装

```bash
npm install
npm run build
npm test
npm run pack:release
```

安装本地打包产物到 DeepSeek Harness（需先完全退出桌面端）：

```bash
# Desktop profile
dsh plugin --profile desktop add --force ./artifacts/dsh-duangduang-chat-0.1.0.tgz

# Web profile
dsh plugin --profile web add --force ./artifacts/dsh-duangduang-chat-0.1.0.tgz
```

> **推荐搭配**：全屏使用 [dsh-niuma-broker](https://github.com/Nimbus318/dsh-niuma-broker)（v0.2.0+）右侧栏工作台时搭配本插件，可直接在悬浮窗中完成 `@`/`+` 联动对话而无需退出全屏（两者零运行时耦合，各自独立安装即可）。

---

## 目录结构

```text
client/
├── geometry.mjs     # 纯数学：视口边界、三区 Voronoi 停靠、5 边缩放、2D 橡皮筋与弹簧积分
├── spring.mjs       # 2D GPU 弹簧控制器（convRoot 与 chrome 同帧 translate3d 零错位同步）
├── gestures.mjs     # 顶栏 2D 拖拽与 5 边缩放指针生命周期（含惯性衰减与 pointercancel 回弹）
├── dsh-bridge.mjs   # DSH 宿主 DOM 监听、原生输入/焦点自动唤醒、退出全屏、偏好读取回退
├── icons.jsx        # 极简 SVG 图标集与圆角裁剪细线动画
├── SessionMenu.jsx  # 视口自适应上下弹出的最近会话切换器
├── index.jsx        # FloatingChatOverlay 顶层编排与门户挂载
└── styles.css       # 纯 --dsw-* 令牌样式表
```

## License

[MIT](./LICENSE)
