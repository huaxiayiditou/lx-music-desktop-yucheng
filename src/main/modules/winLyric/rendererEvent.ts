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
      // 任务栏歌词模式：自由拖动，拖回任务栏区域时自动吸附
      // 收到拖动事件即标记「拖动中」，并重置拖动结束判定定时器
      setTaskbarDragging(true)
      if (dragEndTimer) clearTimeout(dragEndTimer)
      dragEndTimer = setTimeout(() => {
        dragEndTimer = null
        setTaskbarDragging(false)
      }, DRAG_END_DELAY)

      const bounds = getBounds()
      const target = calcTaskbarBounds()
      if (!bounds || !target) return
      const { display, edge } = detectTaskbar()
      const { x: workX, y: workY, width: workW, height: workH } = display.workArea

      // 拖动后的新位置（自由，x/y 都允许变化，限制在任务栏所在屏的工作区内）
      let newX = Math.min(Math.max(bounds.x + options.x, workX), workX + workW - target.width)
      let newY = Math.min(Math.max(bounds.y + options.y, workY), workY + workH - target.height)

      // 吸附判断：窗口是否靠近任务栏所在边缘（吸附阈值 30px）
      const SNAP_THRESHOLD = 30
      let snapped = false
      switch (edge) {
        case 'bottom':
          snapped = newY + target.height >= workY + workH - SNAP_THRESHOLD
          break
        case 'top':
          snapped = newY <= workY + SNAP_THRESHOLD
          break
        case 'left':
          snapped = newX <= workX + SNAP_THRESHOLD
          break
        case 'right':
          snapped = newX + target.width >= workX + workW - SNAP_THRESHOLD
          break
      }

      let finalX = newX
      let finalY = newY
      if (snapped) {
        // 吸附：只吸附「厚度方向」（贴到任务栏所在边缘），
        // 「沿任务栏方向」（左右）保留用户当前拖动到的位置，避免一吸附就跳回记忆/对齐位置
        switch (edge) {
          case 'bottom':
            finalY = target.y
            break
          case 'top':
            finalY = target.y
            break
          case 'left':
            finalX = target.x
            break
          case 'right':
            finalX = target.x
            break
        }
      }

      setBounds({
        x: finalX,
        y: finalY,
        width: target.width,
        height: target.height,
      })
      // 防抖保存拖动后的位置，实现位置记忆
      // 注意：taskbarX 存「沿任务栏方向的相对偏移」（相对工作区 workX），与 calcTaskbarBounds 的 alongPos 口径一致
      if (saveTaskbarXTimer) clearTimeout(saveTaskbarXTimer)
      saveTaskbarXTimer = setTimeout(() => {
        saveTaskbarXTimer = null
        const relativeX = finalX - workX
        global.lx.event_app.update_config({
          'desktopLyric.taskbarX': relativeX,
          'desktopLyric.taskbarY': snapped ? null : finalY,
        })
      }, 400)
      return
    }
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
