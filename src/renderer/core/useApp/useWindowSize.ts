import { onBeforeUnmount, onMounted } from '@common/utils/vueTools'
import { setWindowBounds } from '@renderer/utils/ipc'

type Origin = 'left'
| 'top'
| 'right'
| 'bottom'
| 'top-left'
| 'top-right'
| 'bottom-left'
| 'bottom-right'

const MIN_WIDTH = 828
const MIN_HEIGHT = 540

export default () => {
  const resize: {
    origin: Origin | null
    downScreenX: number
    downScreenY: number
    downW: number
    downH: number
    downClientX: number
    downClientY: number
  } = {
    origin: null,
    downScreenX: 0,
    downScreenY: 0,
    downW: 0,
    downH: 0,
    downClientX: 0,
    downClientY: 0,
  }

  const handleMove = (clientX: number, clientY: number) => {
    if (!resize.origin) return
    const dx = clientX - resize.downClientX
    const dy = clientY - resize.downClientY
    let { downScreenX: x, downScreenY: y, downW: width, downH: height } = resize

    switch (resize.origin) {
      case 'left':
        x += dx
        width -= dx
        break
      case 'right':
        width += dx
        break
      case 'top':
        y += dy
        height -= dy
        break
      case 'bottom':
        height += dy
        break
      case 'top-left':
        x += dx
        width -= dx
        y += dy
        height -= dy
        break
      case 'top-right':
        width += dx
        y += dy
        height -= dy
        break
      case 'bottom-left':
        x += dx
        width -= dx
        height += dy
        break
      case 'bottom-right':
        width += dx
        height += dy
        break
    }

    // 最小尺寸约束（与主进程 minWidth/minHeight 保持一致）
    if (width < MIN_WIDTH) {
      if (resize.origin == 'left' || resize.origin == 'top-left' || resize.origin == 'bottom-left') {
        x -= MIN_WIDTH - width
      }
      width = MIN_WIDTH
    }
    if (height < MIN_HEIGHT) {
      if (resize.origin == 'top' || resize.origin == 'top-left' || resize.origin == 'top-right') {
        y -= MIN_HEIGHT - height
      }
      height = MIN_HEIGHT
    }

    setWindowBounds({ x, y, width, height })
  }

  const handleDown = (origin: Origin, clientX: number, clientY: number) => {
    handleMouseUp()
    resize.origin = origin
    resize.downScreenX = window.screenX
    resize.downScreenY = window.screenY
    resize.downW = window.outerWidth
    resize.downH = window.outerHeight
    resize.downClientX = clientX
    resize.downClientY = clientY
  }
  const handleMouseUp = () => {
    resize.origin = null
  }

  const handleMouseDown = (origin: Origin, event: MouseEvent) => {
    handleDown(origin, event.clientX, event.clientY)
  }
  const handleTouchDown = (origin: Origin, event: TouchEvent) => {
    if (event.changedTouches.length) {
      const touch = event.changedTouches[0]
      handleDown(origin, touch.clientX, touch.clientY)
    }
  }

  const handleMouseMove = (event: MouseEvent) => {
    handleMove(event.clientX, event.clientY)
  }
  const handleTouchMove = (event: TouchEvent) => {
    if (event.changedTouches.length) {
      const touch = event.changedTouches[0]
      handleMove(touch.clientX, touch.clientY)
    }
  }

  onMounted(() => {
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.addEventListener('touchmove', handleTouchMove)
    document.addEventListener('touchend', handleMouseUp)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.removeEventListener('touchmove', handleTouchMove)
    document.removeEventListener('touchend', handleMouseUp)
  })

  return {
    handleMouseDown,
    handleTouchDown,
  }
}
