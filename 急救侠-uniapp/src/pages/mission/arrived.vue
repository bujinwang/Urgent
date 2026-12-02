<template>
  <view class="page-arrived">
    <!-- 顶栏 -->
    <view class="arrived-appbar">
      <text class="arrived-back" @click="goHome">‹</text>
      <text class="arrived-title">{{ $t('mission.arrived.title') }}</text>
    </view>

    <!-- 成功标识 -->
    <view class="arrived-hero">
      <view class="arrived-check">✓</view>
      <text class="arrived-headline">{{ $t('mission.arrived.headline') }}</text>
      <text class="arrived-sub">{{ $t('mission.arrived.sub') }}</text>
    </view>

    <!-- 操作指引卡片 -->
    <view class="arrived-cards">
      <!-- 贴片指引 -->
      <view class="arrived-card">
        <view class="arrived-card-num">1</view>
        <view class="arrived-card-body">
          <text class="arrived-card-title">{{ $t('mission.arrived.patchTitle') }}</text>
          <text class="arrived-card-desc">{{ $t('mission.arrived.patchDesc') }}</text>
          <text class="arrived-card-note">{{ $t('mission.arrived.patchNote') }}</text>
        </view>
      </view>

      <!-- 轮替指引 -->
      <view class="arrived-card">
        <view class="arrived-card-num">2</view>
        <view class="arrived-card-body">
          <text class="arrived-card-title">{{ $t('mission.arrived.rotateTitle') }}</text>
          <text class="arrived-card-desc">{{ $t('mission.arrived.rotateDesc') }}</text>
          <text class="arrived-card-note">{{ $t('mission.arrived.rotateNote') }}</text>
        </view>
      </view>

      <!-- 持续监护 -->
      <view class="arrived-card">
        <view class="arrived-card-num">3</view>
        <view class="arrived-card-body">
          <text class="arrived-card-title">{{ $t('mission.arrived.monitorTitle') }}</text>
          <text class="arrived-card-desc">{{ $t('mission.arrived.monitorDesc') }}</text>
          <text class="arrived-card-note">{{ $t('mission.arrived.monitorNote') }}</text>
        </view>
      </view>
    </view>

    <!-- 操作按钮 -->
    <view class="arrived-actions">
      <view class="arrived-btn-primary" @click="goAedDetail">{{ $t('mission.arrived.viewAed') }}</view>
      <view class="arrived-btn-secondary" @click="goHome">{{ $t('mission.arrived.endService') }}</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTaskStore } from '@/stores/task'
import { voice } from '@/utils/voice'

const { tm } = useI18n()
const taskStore = useTaskStore()

/**
 * 离开本页 = **结束服务**（★ v1.2）。
 *
 * 时长区间 = 「到达 → 离开」：本页是服务终点 ⇒ 退出即调用 `endService()` 记终点并按人闭合入账。
 * ⚠️ 必须**先** `endService()`（其内部读 `activeTask.id`）再 `finishMission()`（会把 `activeTask` 清空）。
 */
function goHome() {
  taskStore.endService()
  taskStore.finishMission()
  uni.switchTab({ url: '/pages/home/index' })
}

function goAedDetail() {
  uni.switchTab({ url: '/pages/aed/index' })
}

onMounted(() => {
  const texts = tm('mission.arrived.voice') as string[]
  voice.speakSequence([
    { text: texts[0] ?? '', rate: 1.05, pause: 400 },
    { text: texts[1] ?? '', rate: 1.2, pitch: 1.1, pause: 800 },
    { text: texts[2] ?? '', rate: 1.05 },
  ])
})
</script>

<style lang="scss" scoped>
.page-arrived {
  background: linear-gradient(180deg, #1A0907 0%, #2A0F0C 100%);
  color: #fff;
  min-height: 100vh;
  padding-bottom: 60rpx;
}

/* 顶栏 */
.arrived-appbar {
  display: flex;
  align-items: center;
  padding: 28rpx 40rpx;
  gap: 24rpx;
}
.arrived-back {
  font-size: 48rpx;
  width: 72rpx;
  height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.arrived-title {
  flex: 1;
  font-family: var(--serif);
  font-weight: 700;
  font-size: 36rpx;
}

/* 成功标识 */
.arrived-hero {
  text-align: center;
  padding: 48rpx 40rpx 40rpx;
}
.arrived-check {
  width: 128rpx;
  height: 128rpx;
  border-radius: 50%;
  background: var(--green);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 56rpx;
  font-weight: 900;
  margin: 0 auto 28rpx;
  box-shadow: 0 16rpx 48rpx rgba(31, 138, 91, 0.4);
}
.arrived-headline {
  font-family: var(--serif);
  font-size: 44rpx;
  font-weight: 900;
  display: block;
  margin-bottom: 12rpx;
}
.arrived-sub {
  font-size: 26rpx;
  opacity: 0.7;
  display: block;
}

/* 操作指引卡片 */
.arrived-cards {
  padding: 0 40rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}
.arrived-card {
  display: flex;
  gap: 28rpx;
  align-items: flex-start;
  padding: 32rpx;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 28rpx;
}
.arrived-card-num {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  background: var(--rescue-red);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--mono);
  font-weight: 700;
  font-size: 28rpx;
  flex-shrink: 0;
}
.arrived-card-body {
  flex: 1;
}
.arrived-card-title {
  font-family: var(--serif);
  font-size: 30rpx;
  font-weight: 700;
  display: block;
  margin-bottom: 8rpx;
}
.arrived-card-desc {
  font-size: 24rpx;
  opacity: 0.85;
  display: block;
  margin-bottom: 6rpx;
  line-height: 1.5;
}
.arrived-card-note {
  font-size: 22rpx;
  opacity: 0.5;
  display: block;
}

/* 操作按钮 */
.arrived-actions {
  padding: 48rpx 40rpx;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}
.arrived-btn-primary {
  width: 100%;
  padding: 36rpx;
  background: #C0392B;
  color: #fff;
  border-radius: 32rpx;
  font-family: var(--serif);
  font-size: 32rpx;
  font-weight: 700;
  text-align: center;
  box-shadow: 0 16rpx 48rpx rgba(192, 57, 43, 0.4);
}
.arrived-btn-secondary {
  width: 100%;
  padding: 28rpx;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.7);
  border: 1.5px solid rgba(255, 255, 255, 0.15);
  border-radius: 28rpx;
  font-size: 28rpx;
  text-align: center;
}
</style>
