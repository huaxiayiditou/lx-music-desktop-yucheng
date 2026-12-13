# YUCHENG 定制版改造说明

> 本文档记录基于洛雪音乐桌面版（LX Music Desktop）v2.12.7 源码所做的定制改造。
>
> - **上游版本**：v2.12.7（Electron 43.8.13 + Vue 3）
> - **上游仓库**：https://github.com/lyswhut/lx-music-desktop
> - **改造核心**：在原有「桌面歌词」基础上，新增**「任务栏歌词」形态**，并修复一系列相关问题。

---

## 一、改造总览

本次改造围绕「把歌词嵌入 Windows 任务栏显示」这一核心需求展开，同时保留了原有的桌面歌词功能，二者可通过设置项自由切换。

| 模块 | 改动性质 | 说明 |
|---|---|---|
| 任务栏歌词形态 | **新增** | 桌面歌词窗口的第二形态：贴合任务栏、悬停显隐、沿任务栏方向拖动 |
| 四方位任务栏适配 | **新增** | 自动识别任务栏在屏幕的顶/底/左/右，横竖自适应 |
| 位置记忆 | **新增** | 拖动位置持久化，重启软件后还原 |
| 对齐设置 | **新增** | 左对齐 / 居中 / 右对齐三档 |
| 拖动吸附 | **新增 + 修复** | 拖动时自动吸附回任务栏，且不锁定到同一位置 |
| 偶发失效修复 | **修复** | 解决切歌/焦点变化时歌词被任务栏遮挡的问题 |
| 快捷键清理 | **删减** | 移除任务栏歌词相关的快捷键项 |

---

## 二、核心功能说明

### 1. 任务栏歌词形态（`src/main/modules/winLyric/taskbarMode.ts`）

在原有「桌面歌词」窗口基础上，新增「任务栏歌词」形态。歌词数据仍走现有的 `MessageChannelMain` 直连通道，字体/字号/颜色等沿用 `desktopLyric.style.*` 设置，仅把窗口形态改为「贴合任务栏」。

**主要能力**：
- **任务栏识别**（`detectTaskbar`）：通过比较显示器 `bounds` 与 `workArea` 的差值，自动推断任务栏方位（顶/底/左/右）与厚度；多屏时优先主屏，主屏无任务栏则选压缩量最大的副屏。
- **目标矩形计算**（`calcTaskbarBounds`）：按任务栏方位计算歌词窗口应贴合的位置，横条（顶/底）与竖条（左/右）自适应，且在任务栏厚度方向居中。
- **置顶兜底**（`ensureTop` + `startTopLoop`）：Windows 任务栏（`Shell_TrayWnd`）层级很高，切歌、焦点变化、任务栏刷新时可能把歌词窗口挤下去。用 2 秒一次的低频兜底循环重新置顶（远低于原 500ms，几乎无开销），并带 `isVisible()` 自愈——窗口被意外隐藏时自动重新显示。
- **显示器变化监听**（`startDisplayListener`）：监听 `display-metrics-changed`，任务栏移动、分辨率/缩放变化时自动重新贴合。

### 2. 拖动（`src/main/modules/winLyric/rendererEvent.ts`）

任务栏歌词**仅允许沿任务栏方向拖动**（横条任务栏左右移动、竖条任务栏上下移动），位置**记忆持久化**。厚度方向始终锁定在任务栏内，**窗口无法被拖出任务栏**；需要自由摆放时请双击切回桌面歌词形态。

**关键设计**：
- `set_win_bounds` 按形态分流：任务栏形态走「锁定厚度方向 + 沿任务栏方向取增量」的分支，桌面形态走原有的自由拖动/缩放逻辑（`getLyricWindowBounds`），两者互不干扰。
- 沿任务栏方向的位置被限制在任务栏所在屏的工作区内（`workX`–`workX + workW - width` / `workY`–`workY + workH - height`），拖到头即停。
- `taskbarX` 存「沿任务栏方向的相对偏移」（相对工作区 `workX` / `workY`），与 `calcTaskbarBounds` 的 `alongPos` 口径一致，避免坐标口径混乱。
- 拖动结束 400ms 防抖后保存位置，实现记忆。
- 拖动中置 `isDragging` 标志：抑制 2 秒兜底循环与配置变化回调的重新定位，避免松手瞬间被旧记忆位置拉回（修复「松手即回弹」bug）。

### 3. 对齐设置（`src/renderer/views/Setting/components/SettingDesktopLyric.vue`）

设置界面新增「任务栏歌词对齐」三档单选：**左对齐 / 居中 / 右对齐**（默认右对齐，靠系统托盘左侧，预留 250px 托盘空间），以及「任务栏歌词宽度」滑块（200–800px，默认 460px）。

### 4. 交互细节（`src/renderer-lyric/App.vue`）

- 任务栏模式下，歌词条右端浮出**红色 × 关闭按钮**，点击切回桌面歌词形态。
- **双击歌词**切回桌面歌词形态。
- 任务栏模式下隐藏桌面歌词的控制栏（`control-bar`）和缩放手柄（`resize`），只保留纯净歌词。

### 5. 快捷键清理

删除了任务栏歌词相关的快捷键项（`toggle_taskbar_mode` / `toggle_taskbar_visible`），涉及：
- `src/common/hotKey.ts`（热键定义）
- `src/renderer/utils/ipc.ts`（`allHotKeys.global` 注册列表）
- `src/lang/zh-cn.json` / `zh-tw.json`（i18n 文案）

---

## 三、修复的问题清单

| # | 问题 | 根因 | 修复方案 |
|---|---|---|---|
| 1 | 随意拖动时，大部分歌词会锁定在同一位置 | 吸附时 `finalX/finalY` 直接取记忆/对齐位置，一吸附就跳回固定点 | 改为「厚度方向锁定 + 沿任务栏方向取拖动增量」，不再做吸附跳位 |
| 2 | 任务栏歌词在歌曲正常时偶发失效（被遮挡） | 原 500ms 置顶循环被砍成按需，切歌/焦点变化/任务栏刷新时无兜底 | 恢复 2 秒低频置顶兜底循环 + `isVisible()` 自愈 |
| 3 | 全屏时任务栏歌词被误关 | `fullscreenHide` 全屏判断未排除任务栏模式 | 两处全屏判断（`main_window_fullscreen` / `updated_config`）加 `mode != 'taskbar'` 排除 |
| 4 | `isTaskbarMode` 标志残留 | `closed` 事件只重置窗口引用，未重置标志，导致下次 move/resize 误短路 | `closed` 事件补 `isTaskbarMode = false` |
| 5 | 开启任务栏模式时重复进入（竞态） | `enable` 开启时的重复 `enterTaskbarMode()` 调用 | 删除重复调用，统一走配置变化分发 |
| 6 | 悬停轮询死代码 | 残留 `startHoverCheck`/`mouseInside` 等未使用代码 | 清理死代码与冗余变量 |
| 7 | 拖动松手后歌词弹回任务栏 | 位置记忆需 400ms 防抖才保存，期间 2 秒兜底循环/配置变化回调调 `calcTaskbarBounds()` 读到旧 `taskbarX`，把窗口拉回 | 新增 `isDragging` 标志，拖动中跳过兜底循环与配置变化的重新定位 |
| 8 | 设置里两个歌词形态同时被勾选 | 「歌词形态」「任务栏对齐」两组 radio 未设 `name`，浏览器不认为是同一组 | 为两组 radio 补 `name` 属性 |
| 9 | 拖出任务栏后托不回、形态自动切换逻辑冲突 | 方案 A（形态融合）用窗口高度判断任务栏区域，桌面形态窗口远高于任务栏厚度，永远判定「不在任务栏」 | 移除形态自动切换，任务栏歌词仅限沿任务栏方向拖动，双击切回桌面歌词 |

---

## 四、主要改动文件

### 主进程（`src/main/modules/winLyric/`）

| 文件 | 改动 |
|---|---|
| `taskbarMode.ts` | **新增**。任务栏歌词模式核心：任务栏识别、目标矩形计算、置顶兜底、显示器监听、进入/退出/刷新 |
| `rendererEvent.ts` | 按形态分流的拖动逻辑（任务栏锁定厚度方向 / 桌面自由拖动缩放）+ 位置记忆 |
| `main.ts` | 新增 `isVisible()`、`setTaskbarMode()` 导出；`closed` 事件重置标志 |
| `config.ts` | 配置变化分发到任务栏模式；删除重复进入调用 |
| `index.ts` | 全屏/隐藏/最小化等事件接入任务栏模式；删除任务栏热键 case |

### 渲染进程（歌词窗口 `src/renderer-lyric/`）

| 文件 | 改动 |
|---|---|
| `App.vue` | 任务栏模式模板分支：关闭按钮、双击切回、隐藏控制栏/缩放手柄 |
| `useApp/useTaskbarMode.ts` | `isTaskbarMode` 计算属性 |
| `components/layout/LyricHorizontal/index.vue` | 任务栏模式强制超长省略（`ellipsis`） |

### 设置界面（`src/renderer/`）

| 文件 | 改动 |
|---|---|
| `views/Setting/components/SettingDesktopLyric.vue` | 新增任务栏歌词形态切换、对齐设置、宽度滑块 |

### 配置与类型（`src/common/`）

| 文件 | 改动 |
|---|---|
| `defaultSetting.ts` | 新增 `desktopLyric.mode` / `taskbarWidth` / `taskbarAlign` / `taskbarX` / `taskbarY` 默认值 |
| `types/app_setting.d.ts` / `desktop_lyric.d.ts` | 新增对应类型定义 |
| `hotKey.ts` | 删除任务栏歌词热键定义 |

### 多语言（`src/lang/`）

| 文件 | 改动 |
|---|---|
| `zh-cn.json` / `zh-tw.json` | 新增任务栏歌词设置项文案，删除快捷键文案 |

---

## 五、技术要点备忘

- **任务栏层级问题**：Windows 任务栏窗口层级极高，普通 `setAlwaysOnTop` 不足以稳定保持歌词可见，需配合低频兜底循环反复置顶。
- **坐标口径统一**：`taskbarX` 统一存「相对工作区 `workX` 的偏移」，与 `calcTaskbarBounds` 的 `alongPos` 一致，避免绝对/相对坐标混用导致的位置跳变。
- **标志生命周期**：`isTaskbarMode` 标志在窗口 `closed` 时重置，防止残留状态污染后续窗口的 move/resize 处理。
- **多屏适配**：任务栏可能在任意屏幕的任意方位，识别逻辑通过 bounds/workArea 差值判断，主屏优先、副屏按压缩量兜底。

---

## 六、免责声明

本项目基于洛雪音乐桌面版（LX Music Desktop）v2.12.7 开源源码（Apache-2.0 协议）二次开发，仅供学习与个人使用。所有改动均属个人定制，与上游项目无关。

**洛雪音乐原作者**：lyswhut（https://github.com/lyswhut/lx-music-desktop）
