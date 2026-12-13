import { registerRendererEvents as common } from '@main/modules/commonRenderers/common'
import { mainOn, mainHandle } from '@common/mainIpc'
import { WIN_LYRIC_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { buildLyricConfig, minWidth, minHeight } from './utils'
import { sendNewDesktopLyricClient } from '@main/modules/winMain'
import { getBounds, getMainFrame, sendEvent, setBounds, setResizeable } from './main'
import { applyTaskbarZone, calcTaskbarBounds, detectTaskbar, setTaskbarDragging } from './taskbarMode'
import { MessageChannelMain } from 'electron'
import { mouseCheckTools } from './mouseCheckTools'

// 任务栏歌词拖动位置的防抖保存定时器
let saveTaskbarXTimer: NodeJS.Timeout | null = null
// 拖动结束判定定时器：连续无 set_win_bounds 事件超过该时长，判定拖动结束
let dragEndTimer: NodeJS.Timeout | null = null
const DRAG_END_DELAY = 300
// 拖动过程中发生的形态切换，拖动结束时再持久化（避免拖动中频繁写配置）
let pendingMode: 'desktop' | 'taskbar' | null = null


export default () => {
  // mainOn(WIN_LYRIC_RENDERER_EVENT_NAME.get_lyric_info, ({ params: action }) => {
  //   sendMainEvent(WIN_MAIN_RENDERER_EVENT_NAME.get_lyric_info, {
  //     name: WIN_LYRIC_RENDERER_EVENT_NAME.set_lyric_info,
  //     modal: 'lyricWindow',
  //     action,
  //   })
  // })
  common(sendEvent)

  mainHandle<Partial<LX.AppSetting>>(WIN_LYRIC_RENDERER_EVENT_NAME.set_config, async({ params: config }) => {
    global.lx.event_app.update_config(config)
  })

  mainHandle<LX.DesktopLyric.Config>(WIN_LYRIC_RENDERER_EVENT_NAME.get_config, async() => {
    return buildLyricConfig(global.lx.appSetting) as LX.DesktopLyric.Config
  })

  mainOn<LX.DesktopLyric.NewBounds>(WIN_LYRIC_RENDERER_EVENT_NAME.set_win_bounds, ({ params: options }) => {
    // 桌面歌词与任务栏歌词融合：同一个窗口，形态由所在位置自动决定
    // 拖进任务栏区域 → 任务栏形态（贴边、无控制栏）；拖出 → 桌面歌词形态（有控制栏、可缩放）
    const bounds = getBounds()
    const target = calcTaskbarBounds()
    if (!bounds || !target) return
    const { display, edge } = detectTaskbar()
    const { x: workX, y: workY, width: workW, height: workH } = display.workArea
    const { x: screenX, y: screenY, width: screenW, height: screenH } = display.bounds

    // 区分拖动与缩放：缩放时 w/h 会变，拖动时 w/h 等于当前窗口尺寸。
    // 用 2px 容差，避免前端 innerWidth（内容区）与 getBounds（窗口尺寸）的细微差异把拖动误判为缩放
    const isResizing = Math.abs(options.w - bounds.width) > 2 || Math.abs(options.h - bounds.height) > 2

    // 标记「操作中」，抑制兜底循环/配置变化的重新定位（避免把窗口拉走）
    setTaskbarDragging(true)
    if (dragEndTimer) clearTimeout(dragEndTimer)
    dragEndTimer = setTimeout(() => {
      dragEndTimer = null
      setTaskbarDragging(false)
      // 拖动结束：持久化形态，让设置界面显示与实际一致。
      // 此时 enabled 标志已同步，onTaskbarModeConfigChange 里的 enter/exit 会被跳过，不会移动窗口。
      if (pendingMode) {
        global.lx.event_app.update_config({ 'desktopLyric.mode': pendingMode })
        pendingMode = null
      }
    }, DRAG_END_DELAY)

    // 新位置（限制在整个屏幕范围内：允许拖到任务栏区域，也允许拖到桌面任意位置）
    let newX = Math.min(Math.max(bounds.x + options.x, screenX), screenX + screenW - bounds.width)
    let newY = Math.min(Math.max(bounds.y + options.y, screenY), screenY + screenH - bounds.height)

    // 判断窗口是否处于任务栏区域（缩放操作不触发形态切换，保持当前形态）。
    // 注意：用窗口实际尺寸（bounds）判断，不能用 target 尺寸——
    // 桌面形态下窗口远大于任务栏厚度，用 target 会导致窗口拖到底部也判定为"不在任务栏"，无法吸附回去。
    const wasTaskbar = global.lx.appSetting['desktopLyric.mode'] == 'taskbar'
    let inTaskbarZone = wasTaskbar
    if (!isResizing) {
      const TASKBAR_LEAVE_THRESHOLD = 50
      switch (edge) {
        case 'bottom':
          inTaskbarZone = newY + bounds.height >= workY + workH - TASKBAR_LEAVE_THRESHOLD
          break
        case 'top':
          inTaskbarZone = newY <= workY + TASKBAR_LEAVE_THRESHOLD
          break
        case 'left':
          inTaskbarZone = newX <= workX + TASKBAR_LEAVE_THRESHOLD
          break
        case 'right':
          inTaskbarZone = newX + bounds.width >= workX + workW - TASKBAR_LEAVE_THRESHOLD
          break
      }
    }

    // 形态自动切换，并通知歌词窗口（控制栏/缩放手柄/× 按钮会跟随显隐）
    const switched = !isResizing && applyTaskbarZone(inTaskbarZone)
    if (switched) {
      sendConfigChange({ 'desktopLyric.mode': inTaskbarZone ? 'taskbar' : 'desktop' })
      pendingMode = inTaskbarZone ? 'taskbar' : 'desktop'
    }

    // 计算最终位置与尺寸
    let finalX = newX
    let finalY = newY
    let finalW = bounds.width
    let finalH = bounds.height
    if (inTaskbarZone) {
      // 任务栏形态：吸附厚度方向到任务栏边缘（沿任务栏方向保留用户位置），尺寸用任务栏尺寸
      switch (edge) {
        case 'bottom':
        case 'top':
          finalY = target.y
          break
        case 'left':
        case 'right':
          finalX = target.x
          break
      }
      finalW = target.width
      finalH = target.height
    } else if (isResizing) {
      // 桌面形态缩放：应用新尺寸（保留最小尺寸限制）
      finalW = Math.max(options.w, minWidth)
      finalH = Math.max(options.h, minHeight)
    } else if (switched) {
      // 从任务栏切回桌面：恢复桌面歌词保存的尺寸
      finalW = global.lx.appSetting['desktopLyric.width']
      finalH = global.lx.appSetting['desktopLyric.height']
    }

    setBounds({ x: finalX, y: finalY, width: finalW, height: finalH })

    // 任务栏形态：防抖保存沿任务栏方向的位置（桌面形态由 move/resize 事件自动回写桌面坐标）
    if (inTaskbarZone) {
      if (saveTaskbarXTimer) clearTimeout(saveTaskbarXTimer)
      saveTaskbarXTimer = setTimeout(() => {
        saveTaskbarXTimer = null
        global.lx.event_app.update_config({
          'desktopLyric.taskbarX': finalX - workX,
          'desktopLyric.taskbarY': null,
        })
      }, 400)
    }
  })

  mainOn<boolean>(WIN_LYRIC_RENDERER_EVENT_NAME.set_win_resizeable, ({ params: resizable }) => {
    setResizeable(resizable)
  })

  mainOn(WIN_LYRIC_RENDERER_EVENT_NAME.request_main_window_channel, ({ event }) => {
    if (event.senderFrame !== getMainFrame()) return
    // Create a new channel ...
    const { port1, port2 } = new MessageChannelMain()
    // ... send one end to the worker ...
    sendNewDesktopLyricClient(port1)
    // ... and the other end to the main window.
    event.senderFrame?.postMessage(WIN_LYRIC_RENDERER_EVENT_NAME.provide_main_window_channel, null, [port2])
    // Now the main window and the worker can communicate with each other
    // without going through the main process!
  })

  mainOn<boolean>(WIN_LYRIC_RENDERER_EVENT_NAME.mouse_enter_leave, ({ params: isEnter }) => {
    if (isEnter) {
      mouseCheckTools.setMouseInWindow(true)
      mouseCheckTools.runCheck(sendMouseLeave)
    } else {
      mouseCheckTools.setMouseInWindow(false)
      mouseCheckTools.cacnelCheck()
    }
  })
}

export const sendConfigChange = (setting: Partial<LX.DesktopLyric.Config>) => {
  sendEvent(WIN_LYRIC_RENDERER_EVENT_NAME.on_config_change, setting)
}

export const sendMainWindowInitedEvent = () => {
  sendEvent(WIN_LYRIC_RENDERER_EVENT_NAME.main_window_inited)
}

export const sendMouseLeave = () => {
  sendEvent(WIN_LYRIC_RENDERER_EVENT_NAME.mouse_enter_leave, false)
}
