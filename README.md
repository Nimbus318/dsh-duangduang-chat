<div align="center">

<a href="#安装">
  <img src="./docs/media/hero-banner.png" alt="dsh-duangduang-chat · 弹弹悬浮窗" width="100%" />
</a>

<br />

[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-Plugin-111111?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-4B5563?style=flat-square)](#安装)
[![Companion](https://img.shields.io/badge/Companion-dsh--niuma--broker-184E4A?style=flat-square)](https://github.com/Nimbus318/dsh-niuma-broker)
[![License: MIT](https://img.shields.io/badge/License-MIT-B88C3E?style=flat-square)](./LICENSE)

<p>
  <b>简体中文</b> · <a href="./README.en.md">English</a> · <a href="./docs/DETAIL.zh.md">插件详情</a>
</p>

<p>
  <a href="#为什么诞生这个插件">诞生背景</a> ·
  <a href="#核心交互">核心交互</a> ·
  <a href="#安装">安装</a>
</p>

</div>

---

> **DeepSeek Harness 右侧栏全屏时的弹弹（duangduang）悬浮对话窗。**  
> 2D 自由上拖 · 三区磁吸弹簧回弹 · 居中缩放自适应回正 · 通用适配所有全屏右侧栏插件 · 跟随亮暗色主题。

---

## 为什么诞生这个插件

在把 [牛马经纪人（dsh-niuma-broker）](https://github.com/Nimbus318/dsh-niuma-broker) **v0.2.0** 迁移到 DeepSeek Harness 右侧栏并做全屏工作台时，全屏看市场洞察与岗位对照非常爽，但想随时发句话就得退出全屏再切回来，节奏非常割裂。

于是我们顺手把这个交互抽离成 **`dsh-duangduang-chat`**：一个**独立运行、通用适配所有 DSH 右侧栏全屏插件**的悬浮对话窗。无论你在使用 [dsh-niuma-broker v0.2.0+](https://github.com/Nimbus318/dsh-niuma-broker) 还是其他右侧栏插件，全屏状态下都能随时把对话窗拖出来、收起来、或者在有新内容送入对话框时自动弹起。

---

<a name="核心交互"></a>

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

点击空白折叠为紧凑胶囊，点击 `-` 收为圆球气泡，点击圆球弹起展开；任意右侧栏插件向当前会话带入草稿或引用时，悬浮窗都会自动唤醒展开。

![三态切换与会话切换](docs/media/modes-lifecycle.gif)

---

### 5. 原生亮 / 暗色主题自适应

全程仅使用 DSH `--dsw-*` 设计令牌，自动跟随系统 / 宿主亮暗色切换，支持 `prefers-reduced-motion: reduce`。

![暗色模式与磁吸三区](docs/media/dark-mode.png)

---

<a name="安装"></a>

## 安装

> **告诉你的 Agent 这个项目链接，ta 知道怎么装的。**

<details>
<summary><b>手动安装</b>（点击展开）</summary>

<br />

需要 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.3-alpha.3 <0.3.0` 与 Node.js `>=22`。

- **界面安装（推荐）**：打开 DeepSeek Harness → 左侧栏 **插件** → **添加插件** → 填入 `dsh-duangduang-chat`（或 [Releases](https://github.com/Nimbus318/dsh-duangduang-chat/releases/latest) 下载的 `dsh-duangduang-chat-0.1.0.tgz` 本地路径）→ **安装并启用**。
- **CLI 安装**（桌面端需先完全退出；Web 端将 `desktop` 改为 `web`）：

```bash
dsh plugin --profile desktop add dsh-duangduang-chat
```

</details>

---

## License

[MIT](./LICENSE)
