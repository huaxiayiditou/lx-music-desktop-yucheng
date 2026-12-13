import { computed } from '@common/utils/vueTools'
import { setting } from '@lyric/store/state'

export default () => {
  const isTaskbarMode = computed(() => setting['desktopLyric.mode'] == 'taskbar')

  return { isTaskbarMode }
}
