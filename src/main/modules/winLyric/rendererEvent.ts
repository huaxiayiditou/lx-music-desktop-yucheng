import { registerRendererEvents as common } from '@main/modules/commonRenderers/common'
import { mainOn, mainHandle } from '@common/mainIpc'
import { WIN_LYRIC_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { buildLyricConfig, getLyricWindowBounds } from './utils'
import { sendNewDesktopLyricClient } from '@main/modules/winMain'
import { getBounds, getMainFrame, sendEvent, setBounds, setResizeable } from './main'
import { calcTaskbarBounds, detectTaskbar, setTaskbarDragging } from './taskbarMode'
import { MessageChannelMain } from 'electron'
import { mouseCheckTools } from './mouseCheckTools'

// 任务栏歌词拖动位置的防抖保存定时器
let saveTaskbarXTimer: NodeJS.Timeout | null = null
// 拖动结束判定定时器：连续无 set_win_bounds 事件超过该时长，判定拖动结束
let dragEndTimer: NodeJS.Timeout | null = null
const DRAG_END_DELAY = 300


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
    if (global.lx.appSetting['desktopLyric.mode'] == 'taskbar') {
      // 任务栏歌词：仅允许沿任务栏方向拖动（横条左右、竖条上下），
      // 厚度方向始终锁定在任务栏内，窗口无法被拖出任务栏。
      const bounds = getBounds()
      const target = calcTaskbarBounds()
      if (!bounds || !target) return
      const { display, edge } = detectTaskbar()
      const { x: workX, y: workY, width: workW, height: workH } = display.workArea
      const isVerticalTaskbar = edge == 'left' || edge == 'right'

      // 标记拖动中：抑制兜底循环/配置变化的重新定位，避免松手瞬间被旧记忆位置拉回
      setTaskbarDragging(true)
      if (dragEndTimer) clearTimeout(dragEndTimer)
      dragEndTimer = setTimeout(() => {
        dragEndTimer = null
        setTaskbarDragging(false)
      }, DRAG_END_DELAY)

      // 厚度方向锁定为 target（任务栏内位置），仅沿任务栏方向应用拖动增量并限制在任务栏范围内
      let finalX = target.x
      let finalY = target.y
      if (isVerticalTaskbar) {
        // 竖条任务栏（左/右）：沿任务栏方向为 y（上下移动）
        const maxY = Math.max(workY, workY + workH - target.height)
        finalY = Math.min(Math.max(bounds.y + options.y, workY), maxY)
      } else {
        // 横条任务栏（顶/底）：沿任务栏方向为 x（左右移动）
        const maxX = Math.max(workX, workX + workW - target.width)
        finalX = Math.min(Math.max(bounds.x + options.x, workX), maxX)
      }

      setBounds({ x: finalX, y: finalY, width: target.width, height: target.height })

      // 防抖保存沿任务栏方向的位置（位置记忆）
      // taskbarX 存「沿任务栏方向的相对偏移」，与 calcTaskbarBounds 的 alongPos 口径一致：
      // 横条任务栏用 x 偏移，竖条任务栏用 y 偏移
      if (saveTaskbarXTimer) clearTimeout(saveTaskbarXTimer)
      saveTaskbarXTimer = setTimeout(() => {
        saveTaskbarXTimer = null
        global.lx.event_app.update_config({
          'desktopLyric.taskbarX': isVerticalTaskbar ? finalY - workY : finalX - workX,
          'desktopLyric.taskbarY': null,
        })
      }, 400)
      return
    }

    // 桌面歌词：原有自由拖动/缩放逻辑
    setBounds(getLyricWindowBounds(getBounds()!, options))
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
