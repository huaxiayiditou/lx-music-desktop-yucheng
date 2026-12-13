import { APP_EVENT_NAMES } from '@common/constants'
import initRendererEvent, { sendMainWindowInitedEvent } from './rendererEvent'
import { setLrcConfig } from './config'
import { HOTKEY_DESKTOP_LYRIC } from '@common/hotKey'
import { closeWindow, createWindow, isExistWindow } from './main'
import { enterTaskbarMode, exitTaskbarMode, refreshTaskbarMode } from './taskbarMode'
// import main from './main'
// import { Event, EVENT_NAMES } from './event'

let isMainWidnowFullscreen = false

export default () => {
  initRendererEvent()
  // global.lx.event_app.winLyric = new Event()
  // global.app_event.winMain.

  global.lx.event_app.on('desktop_lyric_window_created', () => {
    // 窗口真正创建后，若任务栏形态已选则进入（此时 setBounds 才生效）
    if (global.lx.appSetting['desktopLyric.mode'] == 'taskbar' && global.lx.appSetting['desktopLyric.enable']) {
      setTimeout(() => enterTaskbarMode(), 50)
    }
  })

  global.lx.event_app.on('main_window_inited', () => {
    isMainWidnowFullscreen = global.lx.appSetting['common.startInFullscreen']

    if (global.lx.appSetting['desktopLyric.enable']) {
      if (global.lx.appSetting['desktopLyric.fullscreenHide'] && isMainWidnowFullscreen && global.lx.appSetting['desktopLyric.mode'] != 'taskbar') {
        closeWindow()
      } else {
        if (isExistWindow()) sendMainWindowInitedEvent()
        else createWindow()
      }
    }
  })
  global.lx.event_app.on('updated_config', (keys, setting) => {
    setLrcConfig(keys, setting)
    if (keys.includes('desktopLyric.fullscreenHide') && global.lx.appSetting['desktopLyric.enable'] && isMainWidnowFullscreen && global.lx.appSetting['desktopLyric.mode'] != 'taskbar') {
      if (global.lx.appSetting['desktopLyric.fullscreenHide']) closeWindow()
      else if (!isExistWindow()) createWindow()
    }
  })
  global.lx.event_app.on('main_window_close', () => {
    closeWindow()
  })
  // 主窗口隐藏/最小化时，任务栏歌词保持显示（重新置顶防被任务栏遮挡）
  global.lx.event_app.on('main_window_hide', () => {
    if (global.lx.appSetting['desktopLyric.mode'] == 'taskbar' && global.lx.appSetting['desktopLyric.enable']) {
      refreshTaskbarMode()
    }
  })
  global.lx.event_app.on('main_window_fullscreen', (isFullscreen) => {
    isMainWidnowFullscreen = isFullscreen
    // 任务栏歌词模式不受全屏隐藏影响（它贴在任务栏上，不属于桌面歌词悬浮窗）
    if (global.lx.appSetting['desktopLyric.enable'] && global.lx.appSetting['desktopLyric.fullscreenHide'] && global.lx.appSetting['desktopLyric.mode'] != 'taskbar') {
      if (isFullscreen) closeWindow()
      else if (!isExistWindow()) createWindow()
    }
  })


  // global.lx_event.mainWindow.on(MAIN_WINDOW_EVENT_NAME.setLyricInfo, info => {
  //   if (!global.modules.lyricWindow) return
  //   mainSend(global.modules.lyricWindow, ipcWinLyricNames.set_lyric_info, info)
  // })

  global.lx.event_app.on('hot_key_down', ({ type, key }) => {
    let info = global.lx.hotKey.config.global.keys[key]
    if (!info || info.type != APP_EVENT_NAMES.winLyricName) return
    let newSetting: Partial<LX.AppSetting> = {}
    let settingKey: keyof LX.AppSetting
    switch (info.action) {
      case HOTKEY_DESKTOP_LYRIC.toggle_visible.action:
        settingKey = 'desktopLyric.enable'
        break
      case HOTKEY_DESKTOP_LYRIC.toggle_lock.action:
        settingKey = 'desktopLyric.isLock'
        break
      case HOTKEY_DESKTOP_LYRIC.toggle_always_top.action:
        settingKey = 'desktopLyric.isAlwaysOnTop'
        break
      default: return
    }
    newSetting[settingKey] = !global.lx.appSetting[settingKey]

    global.lx.event_app.update_config(newSetting)
  })
}
export * from './main'
export * from './rendererEvent'

// export {
//   EVENT_NAMES,
// }
