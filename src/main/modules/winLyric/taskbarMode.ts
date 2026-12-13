// YUCHENG 任务栏歌词模式（主进程模块）
// 复用桌面歌词窗口与其歌词数据链路，仅把窗口改成「贴合任务栏 + 悬停显隐按钮」的形态。
// 歌词数据仍走现有 MessageChannelMain 直连，字体/字号/颜色等沿用现有 desktopLyric.style.* 设置。

import { screen } from 'electron'
import { isWin } from '@common/utils'
import {
  getBounds,
  setBounds,
  setIgnoreMouseEvents,
  setAlwaysOnTop,
  setSkipTaskbar,
  isExistWindow,
  isVisible,
  showWindow,
  setTaskbarMode,
  moveTop,
} from './main'

const TASKBAR_LYRIC_HEIGHT = 40
// 系统托盘预留宽度（歌词停在托盘左侧时保留的空间）
const TRAY_RESERVE = 250

let enabled = false
// 进入任务栏模式前的窗口位置/尺寸，退出时恢复
let savedBounds: Electron.Rectangle | null = null

// 拖动中标志：拖动歌词时禁止兜底循环/配置变化重新定位窗口，
// 否则拖动中或松手瞬间被 calcTaskbarBounds 读到的「旧记忆位置」拉回，导致歌词弹回
let isDragging = false
export const setTaskbarDragging = (flag: boolean) => {
  isDragging = flag
}
export const isTaskbarDragging = () => isDragging

const isModeOn = () => enabled && global.lx.appSetting['desktopLyric.mode'] == 'taskbar'

/// 单次置顶：把歌词窗口提升到任务栏之上，并兜底自愈（窗口被意外 hide 时重新显示）。
/// 触发时机：进入/刷新任务栏模式、主窗口最小化、显示器布局变化时，以及低频兜底循环。
const ensureTop = () => {
  if (!isModeOn() || !isExistWindow()) return
  // 自愈：窗口若被意外隐藏（如全屏误关、焦点切换），重新显示并贴合任务栏
  if (!isVisible()) {
    showWindow()
    setSkipTaskbar(true)
    const target = calcTaskbarBounds()
    if (target) setBounds(target)
    setIgnoreMouseEvents(false, { forward: true })
  }
  setAlwaysOnTop(true, 'screen-saver')
  moveTop()
}

/// 低频置顶兜底：Windows 任务栏（Shell_TrayWnd）层级很高，切歌/焦点变化/任务栏刷新时
/// 可能把歌词窗口挤下去（视觉上"失效"）。用 2 秒一次的兜底循环把它重新顶回来，
/// 频率远低于原来的 500ms，几乎无开销。同时兜底自愈：窗口被意外 hide 时重新显示。
const TOP_LOOP_INTERVAL = 2000
let topLoopTimer: NodeJS.Timeout | null = null
const startTopLoop = () => {
  stopTopLoop()
  topLoopTimer = setInterval(() => {
    if (!isModeOn() || !isExistWindow()) {
      stopTopLoop()
      return
    }
    ensureTop()
  }, TOP_LOOP_INTERVAL)
}
const stopTopLoop = () => {
  if (topLoopTimer) {
    clearInterval(topLoopTimer)
    topLoopTimer = null
  }
}

/// 监听显示器布局变化（分辨率/缩放/任务栏位置变化），任务栏模式下重新定位并置顶
const onDisplayMetricsChanged = () => {
  if (!isModeOn() || !isExistWindow()) return
  if (isDragging) return
  const target = calcTaskbarBounds()
  if (target) setBounds(target)
  ensureTop()
}

let displayMetricsHandler: (() => void) | null = null
const startDisplayListener = () => {
  stopDisplayListener()
  displayMetricsHandler = onDisplayMetricsChanged
  screen.on('display-metrics-changed', displayMetricsHandler)
}
const stopDisplayListener = () => {
  if (displayMetricsHandler) {
    screen.off('display-metrics-changed', displayMetricsHandler)
    displayMetricsHandler = null
  }
}

/// 任务栏方位：歌词窗口需要贴合任务栏所在的屏幕边缘
type TaskbarEdge = 'top' | 'bottom' | 'left' | 'right'

interface TaskbarGeometry {
  display: Electron.Display
  edge: TaskbarEdge
  /// 任务栏厚度（底部/顶部为高度，左/右为宽度）
  thickness: number
}

/// 识别任务栏所在的屏幕与方位。
/// Windows 下任务栏会压缩某一屏的 workArea，通过比较 bounds 与 workArea 即可推断：
/// - 高被压缩 → 任务栏在顶部（workArea.y 下移）或底部（workArea.y 不变）
/// - 宽被压缩 → 任务栏在左侧（workArea.x 右移）或右侧（workArea.x 不变）
/// 多屏时优先选主屏的任务栏，主屏无任务栏（自动隐藏）再选压缩量最大的其他屏。
export const detectTaskbar = (): TaskbarGeometry => {
  const displays = screen.getAllDisplays()
  const primaryId = screen.getPrimaryDisplay().id
  let primary: TaskbarGeometry | null = null
  let fallback: TaskbarGeometry | null = null

  for (const display of displays) {
    const { width: bw, height: bh, x: bx, y: by } = display.bounds
    const { width: ww, height: wh, x: wx, y: wy } = display.workArea

    const hDelta = bh - wh
    const wDelta = bw - ww
    let edge: TaskbarEdge | null = null
    let thickness = 0

    if (hDelta > 0) {
      // 任务栏在顶部或底部
      edge = wy > by ? 'top' : 'bottom'
      thickness = hDelta
    } else if (wDelta > 0) {
      // 任务栏在左侧或右侧
      edge = wx > bx ? 'left' : 'right'
      thickness = wDelta
    }

    if (edge == null) continue

    const geometry = { display, edge, thickness }
    if (display.id === primaryId) {
      primary = geometry
    } else if (fallback == null || thickness > fallback.thickness) {
      fallback = geometry
    }
  }

  // 优先主屏，其次压缩量最大的副屏
  const best = primary ?? fallback

  // 无任何屏有任务栏（如任务栏自动隐藏），退回主屏 + 底部 + 固定厚度
  if (best == null) {
    const display = screen.getPrimaryDisplay()
    return { display, edge: 'bottom', thickness: 40 }
  }

  return best
}

/// 计算任务栏歌词窗口的目标矩形（贴合任务栏所在屏幕边缘）
export const calcTaskbarBounds = (): Electron.Rectangle | null => {
  const { display, edge, thickness } = detectTaskbar()
  const { x: workX, y: workY, width: workW, height: workH } = display.workArea

  if (process.env.LX_LYRICS_DEBUG) {
    console.log('[taskbarMode] screen info', {
      edge,
      thickness,
      size: display.size,
      workArea: display.workArea,
      bounds: display.bounds,
    })
  }

  // 任务栏厚度异常（<=0 说明任务栏自动隐藏），退化为固定厚度
  const effectiveThickness = thickness > 0 ? thickness : 40
  // 竖条任务栏（左/右）：窗口厚度受任务栏厚度限制；横条任务栏（顶/底）：厚度受 TASKBAR_LYRIC_HEIGHT 限制
  const isVerticalTaskbar = edge == 'left' || edge == 'right'
  // 任务栏方向的可用长度
  const alongLength = isVerticalTaskbar ? workH : workW
  // 窗口沿任务栏方向的长度（横条=宽，竖条=高）
  const alongSize = Math.min(
    global.lx.appSetting['desktopLyric.taskbarWidth'],
    Math.max(alongLength - 16, 100),
  )
  // 窗口垂直任务栏方向的厚度（横条=高，竖条=宽）
  const thicknessSize = Math.min(TASKBAR_LYRIC_HEIGHT, effectiveThickness)

  const align = global.lx.appSetting['desktopLyric.taskbarAlign']
  // 沿任务栏方向的位置：优先用记忆位置，否则按对齐方式（左/右/居中）
  const savedX = global.lx.appSetting['desktopLyric.taskbarX']
  const alongPos = savedX != null
    ? Math.min(Math.max(savedX, 0), alongLength - alongSize)
    : align == 'left'
      ? 4
      : align == 'center'
        ? Math.round((alongLength - alongSize) / 2)
        : alongLength - alongSize - TRAY_RESERVE

  // 在任务栏厚度方向居中
  const centeredInTaskbar = Math.max(0, (effectiveThickness - thicknessSize) / 2)

  let x = 0
  let y = 0
  let width = 0
  let height = 0

  switch (edge) {
    case 'bottom':
      // 横条，贴在屏幕底部任务栏内，沿任务栏方向用 alongPos
      width = alongSize
      height = thicknessSize
      x = workX + alongPos
      y = workY + workH + centeredInTaskbar
      break
    case 'top':
      // 横条，贴在屏幕顶部任务栏内
      width = alongSize
      height = thicknessSize
      x = workX + alongPos
      y = workY - effectiveThickness + centeredInTaskbar
      break
    case 'left':
      // 竖条，贴在屏幕左侧任务栏内
      width = thicknessSize
      height = alongSize
      x = workX - effectiveThickness + centeredInTaskbar
      y = workY + alongPos
      break
    case 'right':
      // 竖条，贴在屏幕右侧任务栏内
      width = thicknessSize
      height = alongSize
      x = workX + workW + centeredInTaskbar
      y = workY + alongPos
      break
  }

  if (process.env.LX_LYRICS_DEBUG) {
    console.log('[taskbarMode] calcTaskbarBounds', { edge, width, height, x, y, align, savedX })
  }
  return { x, y, width, height }
}

/// 进入任务栏歌词模式
export const enterTaskbarMode = () => {
  if (!isWin) return
  if (enabled) return
  if (!isExistWindow()) return
  enabled = true

  savedBounds = getBounds()
  // 先标记任务栏模式，避免 setBounds 触发的 move/resize 事件把窗口复位或污染桌面歌词坐标
  setTaskbarMode(true)
  const target = calcTaskbarBounds()
  if (target) setBounds(target)

  setSkipTaskbar(true)
  setAlwaysOnTop(true, 'screen-saver')
  // 保持窗口可交互（不穿透），以便鼠标拖动歌词调整左右位置
  setIgnoreMouseEvents(false, { forward: true })
  // 监听显示器布局变化，任务栏移动/缩放变化时自动重新贴合
  startDisplayListener()
  // 置顶一次，防止被任务栏遮挡
  ensureTop()
  // 低频兜底循环：防止被任务栏/其它窗口挤下去导致"偶发失效"
  startTopLoop()
}

/// 退出任务栏歌词模式，恢复普通桌面歌词窗口
export const exitTaskbarMode = () => {
  if (!enabled) return
  enabled = false
  stopDisplayListener()
  stopTopLoop()
  if (!isExistWindow()) return

  // 先退出任务栏模式标志，再恢复窗口位置，让 move/resize 事件正常回写桌面歌词坐标
  setTaskbarMode(false)
  setIgnoreMouseEvents(global.lx.appSetting['desktopLyric.isLock'], { forward: true })
  setAlwaysOnTop(global.lx.appSetting['desktopLyric.isAlwaysOnTop'], 'floating')
  setSkipTaskbar(!global.lx.appSetting['desktopLyric.isShowTaskbar'])
  if (savedBounds) {
    setBounds(savedBounds)
    savedBounds = null
  } else {
    // 没有记录进入前的位置（如拖动进入任务栏形态）时，用保存的桌面歌词坐标兜底
    const x = global.lx.appSetting['desktopLyric.x']
    const y = global.lx.appSetting['desktopLyric.y']
    if (x != null && y != null) {
      setBounds({
        x,
        y,
        width: global.lx.appSetting['desktopLyric.width'],
        height: global.lx.appSetting['desktopLyric.height'],
      })
    }
  }
}

/// 拖动时切换形态（任务栏形态 ↔ 桌面形态）。
/// 与 enter/exitTaskbarMode 的区别：只切换窗口属性与内部标志，**不改变窗口位置**，
/// 位置完全由拖动逻辑决定（避免把用户拖到的位置拉走）。
/// 返回是否发生了形态切换（供调用方决定是否通知渲染层）。
export const applyTaskbarZone = (inZone: boolean): boolean => {
  if (!isExistWindow()) return false
  if (inZone === enabled) return false

  enabled = inZone
  // 同步内存中的形态配置，供 config.ts / index.ts / isModeOn 等读取（不触发 updated_config 事件）
  global.lx.appSetting['desktopLyric.mode'] = inZone ? 'taskbar' : 'desktop'

  if (inZone) {
    // 进入任务栏形态：贴任务栏属性 + 置顶兜底
    setTaskbarMode(true)
    setSkipTaskbar(true)
    setAlwaysOnTop(true, 'screen-saver')
    setIgnoreMouseEvents(false, { forward: true })
    startDisplayListener()
    startTopLoop()
    ensureTop()
  } else {
    // 退出任务栏形态：恢复桌面歌词属性（位置与尺寸由拖动逻辑决定）
    stopDisplayListener()
    stopTopLoop()
    setTaskbarMode(false)
    setIgnoreMouseEvents(global.lx.appSetting['desktopLyric.isLock'], { forward: true })
    setAlwaysOnTop(global.lx.appSetting['desktopLyric.isAlwaysOnTop'], 'floating')
    setSkipTaskbar(!global.lx.appSetting['desktopLyric.isShowTaskbar'])
  }
  return true
}

/// 任务栏模式下重新置顶并确保窗口可见（主窗口最小化/隐藏时调用，防被任务栏遮挡）
export const refreshTaskbarMode = () => {
  if (!enabled || !isExistWindow()) return
  // 重新置顶到最高层级
  setSkipTaskbar(true)
  // 确保窗口仍贴合任务栏位置
  const target = calcTaskbarBounds()
  if (target) setBounds(target)
  // 确保窗口可见且可交互
  setIgnoreMouseEvents(false, { forward: true })
  ensureTop()
}

/// 配置变化时调用
export const onTaskbarModeConfigChange = (keys: Array<keyof LX.AppSetting>) => {
  if (keys.includes('desktopLyric.mode')) {
    if (global.lx.appSetting['desktopLyric.mode'] == 'taskbar' && global.lx.appSetting['desktopLyric.enable']) {
      enterTaskbarMode()
    } else {
      exitTaskbarMode()
    }
    return
  }
  // 任务栏模式下，宽度/位置等设置变化时重新定位
  if (enabled && (
    keys.includes('desktopLyric.taskbarWidth') ||
    keys.includes('desktopLyric.taskbarAlign') ||
    keys.includes('desktopLyric.taskbarX') ||
    keys.includes('desktopLyric.taskbarY')
  )) {
    // 切换对齐方式时，清除记忆位置，回到默认对齐
    if (keys.includes('desktopLyric.taskbarAlign') && !keys.includes('desktopLyric.taskbarX') && !keys.includes('desktopLyric.taskbarY')) {
      global.lx.event_app.update_config({ 'desktopLyric.taskbarX': null, 'desktopLyric.taskbarY': null })
    }
    // 拖动中保存记忆位置会触发这里的重新定位，但窗口已经处于用户拖到的位置，
    // 再 setBounds 会导致回弹；拖动中跳过，松手后由保存逻辑一次性定位到位
    if (isDragging) return
    const target = calcTaskbarBounds()
    if (target) setBounds(target)
  }
}
