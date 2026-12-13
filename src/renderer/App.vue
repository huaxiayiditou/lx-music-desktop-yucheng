<template>
  <div id="container" class="view-container">
    <layout-aside id="left" />
    <div id="right">
      <layout-toolbar id="toolbar" />
      <layout-view id="view" />
      <layout-play-bar id="player" />
    </div>
    <layout-icons />
    <layout-sync-mode-modal />
    <layout-sync-auth-code-modal />
    <layout-play-detail />
    <template v-if="!isFullscreen">
      <div class="resize resize-left" @mousedown="handleMouseDown('left', $event)" @touchstart="handleTouchDown('left', $event)" />
      <div class="resize resize-right" @mousedown="handleMouseDown('right', $event)" @touchstart="handleTouchDown('right', $event)" />
      <div class="resize resize-bottom" @mousedown="handleMouseDown('bottom', $event)" @touchstart="handleTouchDown('bottom', $event)" />
      <div class="resize resize-bottom-left" @mousedown="handleMouseDown('bottom-left', $event)" @touchstart="handleTouchDown('bottom-left', $event)" />
      <div class="resize resize-bottom-right" @mousedown="handleMouseDown('bottom-right', $event)" @touchstart="handleTouchDown('bottom-right', $event)" />
    </template>
  </div>
</template>

<script setup>
import { onMounted } from '@common/utils/vueTools'
// import BubbleCursor from '@common/utils/effects/cursor-effects/bubbleCursor'
// import '@common/utils/effects/snow.min'
import useApp from '@renderer/core/useApp'
import { isFullscreen } from '@renderer/store'
import useWindowSize from '@renderer/core/useApp/useWindowSize'

useApp()
const { handleMouseDown, handleTouchDown } = useWindowSize()

onMounted(() => {
  document.getElementById('root').style.display = 'block'

  // const styles = getComputedStyle(document.documentElement)
  // window.lxData.bubbleCursor = new BubbleCursor({
  //   fillStyle: styles.getPropertyValue('--color-primary-alpha-900'),
  //   strokeStyle: styles.getPropertyValue('--color-primary-alpha-700'),
  // })
})

// onBeforeUnmount(() => {
//   window.lxData.bubbleCursor?.destroy()
// })

</script>


<style lang="less">
@import './assets/styles/index.less';
@import './assets/styles/layout.less';

html {
  height: 100vh;
}
html, body {
  // overflow: hidden;
  box-sizing: border-box;
}

body {
  user-select: none;
  height: 100%;
}
#root {
  height: 100%;
  position: relative;
  overflow: hidden;
  color: var(--color-font);
  background: var(--background-image) var(--background-image-position) no-repeat;
  background-size: var(--background-image-size);
  transition: background-color @transition-normal;
  background-color: var(--color-content-background);
  box-sizing: border-box;
}

.disableAnimation * {
  transition: none !important;
  animation: none !important;
}

.transparent {
  background: transparent;
  padding: @shadow-app;
  // #waiting-mask {
  //   border-radius: @radius-border;
  //   left: @shadow-app;
  //   right: @shadow-app;
  //   top: @shadow-app;
  //   bottom: @shadow-app;
  // }
  #body {
    border-radius: @radius-border;
  }
  #root {
    box-shadow: 0 0 @shadow-app rgba(0, 0, 0, 0.5);
    border-radius: @radius-border;
  }
  // #container {
    // border-radius: @radius-border;
    // background-color: transparent;
  // }
}
.disableTransparent {
  background-color: var(--color-content-background);

  &.linux #body {
    border: 1px solid var(--color-primary-light-500);
  }
  &.windows:not(.windows-11, .fullscreen) #body {
    border-top: 1px solid #aaa;
  }

  #right {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  // #view { // 偏移5px距离解决非透明模式下右侧滚动条无法拖动的问题
  //   margin-right: 5Px;
  // }
}
.fullscreen {
  background-color: var(--color-content-background);

  #right {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }
}

#container {
  position: relative;
  display: flex;
  height: 100%;
  background-color: var(--color-app-background);
}

#left {
  flex: none;
  width: @width-app-left;
}
#right {
  flex: auto;
  display: flex;
  flex-flow: column nowrap;
  transition: background-color @transition-normal;
  background-color: var(--color-main-background);

  border-top-left-radius: @radius-border;
  border-bottom-left-radius: @radius-border;
  overflow: hidden;
  box-shadow: 0px 0px 4px rgba(0, 0, 0, 0.1);
}
#toolbar, #player {
  flex: none;
}
#view {
  position: relative;
  flex: auto;
  // display: flex;
  min-height: 0;
}

.view-container {
  transition: opacity @transition-normal;
}
#root.show-modal > .view-container {
  opacity: .9;
}
#view.show-modal > .view-container {
  opacity: .2;
}

// 鼠标拖拽调整窗口大小的手柄
@resize-width: 6px;
@resize-corner: 14px;
.resize {
  position: fixed;
  z-index: 9999;
  -webkit-app-region: no-drag;
}
.resize-left {
  left: 0;
  top: 0;
  width: @resize-width;
  height: 100vh;
  cursor: ew-resize;
}
.resize-right {
  right: 0;
  top: 50px;
  width: @resize-width;
  height: calc(100vh - 50px);
  cursor: ew-resize;
}
.resize-bottom {
  bottom: 0;
  left: 0;
  width: 100vw;
  height: @resize-width;
  cursor: ns-resize;
}
.resize-bottom-left {
  left: 0;
  bottom: 0;
  width: @resize-corner;
  height: @resize-corner;
  cursor: nesw-resize;
}
.resize-bottom-right {
  right: 0;
  bottom: 0;
  width: @resize-corner;
  height: @resize-corner;
  cursor: nwse-resize;
}

</style>

