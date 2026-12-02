<template>
  <view class="page-push">
    <view class="push-header">
      <text class="push-header-title">{{ $t('pushSettings.title') }}</text>
      <text class="push-header-desc">{{ $t('pushSettings.desc') }}</text>
    </view>

    <view class="push-list">
      <view
        v-for="tmpl in push.templateOptions"
        :key="tmpl.key"
        class="push-item"
        role="switch"
        :aria-checked="tmpl.subscribed"
        @click="toggle(tmpl)"
      >
        <view class="push-item-info">
          <text class="push-item-label">{{ tmpl.label }}</text>
          <text class="push-item-desc">{{ tmpl.description }}</text>
        </view>
        <text class="push-toggle-text">{{ tmpl.subscribed ? $t('pushSettings.on') : $t('pushSettings.off') }}</text>
        <view :class="['push-toggle', tmpl.subscribed ? 'on' : 'off']">
          <view class="push-toggle-knob" />
        </view>
      </view>
    </view>

    <view v-if="!push.isSubscribed && platform === 'mp-weixin'" class="push-tip">
      <text class="push-tip-icon">💡</text>
      <text class="push-tip-text">{{ $t('pushSettings.tip') }}</text>
    </view>

    <view class="push-footer">
      <text class="push-footer-text">{{ $t('pushSettings.footer') }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePushStore } from '@/stores/push'
import type { PushTemplateOption } from '@/stores/push'

const { t } = useI18n()
const push = usePushStore()
const platform = ref('h5')

async function toggle(tmpl: PushTemplateOption) {
  try {
    if (tmpl.subscribed) {
      await push.unsubscribeOne(tmpl.templateId)
      uni.showToast({ title: t('pushSettings.toastOff'), icon: 'none' })
    } else {
      // 单个订阅：使用 requestAndRegister 触发微信弹窗
      await push.subscribeOne(tmpl.templateId)
      uni.showToast({ title: t('pushSettings.toastOn'), icon: 'success' })
    }
  } catch (e: any) {
    console.warn('[Push] 操作失败:', e.message || e)
    uni.showToast({ title: t('pushSettings.toastFailed'), icon: 'none' })
  }
}

async function subscribeAll() {
  if (push.isSubscribed) return
  try {
    uni.showLoading({ title: t('pushSettings.requesting') })
    await push.subscribeAll()
    uni.hideLoading()
    if (push.isSubscribed) {
      uni.showToast({ title: t('pushSettings.toastOn'), icon: 'success' })
    }
  } catch (e: any) {
    uni.hideLoading()
    console.warn('[Push] 批量订阅失败:', e.message || e)
  }
}

onMounted(() => {
  // 首次进入且未订阅，自动弹窗引导
  if (!push.isSubscribed) {
    setTimeout(() => subscribeAll(), 600)
  }
})
</script>

<style scoped>
.page-push { padding: 32rpx 40rpx 60rpx; min-height: 100vh; background: #FAFAF7; }
.push-header { margin-bottom: 40rpx; }
.push-header-title { font-family: var(--serif); font-size: 40rpx; font-weight: 700; display: block; margin-bottom: 8rpx; }
.push-header-desc { font-size: 24rpx; color: var(--ink-mute); }

.push-list { display: flex; flex-direction: column; gap: 16rpx; margin-bottom: 32rpx; }
.push-item { display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 32rpx; background: #fff; border-radius: 24rpx; border: 1px solid var(--line); box-sizing: border-box; }
.push-item-info { flex: 1; margin-right: 24rpx; }
.push-item-label { font-size: 28rpx; font-weight: 600; display: block; margin-bottom: 6rpx; }
.push-item-desc { font-size: 22rpx; color: var(--ink-mute); }

.push-toggle-text { font-size: 22rpx; color: var(--ink-mute); margin-right: 16rpx; flex-shrink: 0; }
.push-toggle { width: 96rpx; height: 52rpx; border-radius: 26rpx; position: relative; transition: background 0.2s; flex-shrink: 0; }
.push-toggle.on { background: var(--rescue-red); }
.push-toggle.off { background: #D1D5DB; }
.push-toggle-knob { width: 44rpx; height: 44rpx; border-radius: 50%; background: #fff; position: absolute; top: 4rpx; left: 4rpx; transition: left 0.2s; box-shadow: 0 2rpx 6rpx rgba(0,0,0,0.15); }
.push-toggle.on .push-toggle-knob { left: 48rpx; }

.push-tip { display: flex; gap: 16rpx; padding: 24rpx; background: #FFF8E1; border: 1px solid #FFE082; border-radius: 16rpx; margin-bottom: 32rpx; }
.push-tip-icon { font-size: 28rpx; flex-shrink: 0; }
.push-tip-text { font-size: 22rpx; color: #795548; line-height: 1.6; }

.push-footer { padding: 0 8rpx; }
.push-footer-text { font-size: 20rpx; color: var(--ink-mute); line-height: 1.6; }
</style>
