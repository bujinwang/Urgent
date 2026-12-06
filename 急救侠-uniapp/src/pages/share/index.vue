<template>
  <view class="page-share">
    <view class="share-hero">
      <view class="share-back" @click="goBack">‹</view>
      <LifeSparkLogo :size="176" color-bg="var(--rescue-red)" />
      <text class="share-hero-title">{{ $t('share.brand') }}</text>
      <text class="share-hero-sub">{{ $t('share.heroSub') }}</text>
      <view class="share-hero-badge">
        <view class="share-badge-dot" />
        <text>{{ onlineLabel }}</text>
      </view>
      <view class="share-stats">
        <view v-for="s in statsItems" :key="s.label" class="share-stat">
          <text class="share-stat-num">{{ s.num }}</text>
          <text class="share-stat-label">{{ s.label }}</text>
        </view>
      </view>
    </view>

    <view class="share-cta-section">
      <view class="share-cta-btn" @click="enterApp">
        <text class="share-cta-btn-text">{{ $t('share.cta') }}</text>
      </view>
    </view>

    <view class="share-enter-btn" @click="enterApp">
      <text class="share-enter-icon">🚑</text>
      <text class="share-enter-text">{{ $t('share.enter') }}</text>
      <text class="share-enter-sub">{{ $t('share.enterSub') }}</text>
    </view>

    <view class="share-features">
      <text class="share-section-title">{{ $t('share.section') }}</text>
      <view class="share-features-grid">
        <view v-for="f in features" :key="f.icon" class="share-feature-card">
          <text class="share-feature-icon">{{ f.icon }}</text>
          <text class="share-feature-title">{{ f.title }}</text>
          <text class="share-feature-desc">{{ f.desc }}</text>
        </view>
      </view>
    </view>

    <view class="share-footer">
      <text class="share-footer-brand">{{ $t('share.brand') }}</text>
      <text>{{ $t('share.footer') }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LifeSparkLogo from '@/components/LifeSparkLogo/index.vue'
import { useUserStore } from '@/stores/user'

const { t } = useI18n()
const userStore = useUserStore()

/** 格式化大数字为带逗号和 + 的字符串 */
function fmt(n: number): string {
  return n.toLocaleString('zh-CN') + '+'
}

const statsItems = computed(() => [
  { num: fmt(userStore.stats.certifiedRescuers), label: t('share.statVolunteers') },
  { num: String(userStore.stats.monthlyRescues), label: t('share.statMonthly') },
  { num: fmt(userStore.stats.networkedAeds), label: t('share.statAeds') },
])

const onlineLabel = computed(() => t('share.online', { n: userStore.stats.onlineVolunteers }))

const FEATURE_KEYS = ['cpr', 'aed', 'emergency', 'atlas'] as const
const FEATURE_ICONS: Record<string,string> = { cpr: '❤', aed: '📍', emergency: '🔔', atlas: '📚' }
const features = computed(() => FEATURE_KEYS.map(key => ({
  icon: FEATURE_ICONS[key],
  title: t(`share.features.${key}.title`),
  desc: t(`share.features.${key}.desc`),
})))

function enterApp() {
  uni.switchTab({ url: '/pages/home/index' })
}

function goBack() {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  } else {
    uni.switchTab({ url: '/pages/home/index' })
  }
}
</script>

<style lang="scss" scoped>
.page-share { background: linear-gradient(180deg, #FFF8F5 0%, var(--paper) 50%); min-height: 100vh; max-width: 480px; margin: 0 auto; }
.share-hero { background: linear-gradient(165deg, var(--rescue-red) 0%, var(--rescue-red-deep) 100%); color: #fff; padding: 96rpx 48rpx 128rpx; text-align: center; position: relative; overflow: hidden; }
.share-back { position: absolute; top: 24rpx; left: 24rpx; width: 72rpx; height: 72rpx; border-radius: 50%; background: rgba(0, 0, 0, 0.4); backdrop-filter: blur(12rpx); display: flex; align-items: center; justify-content: center; font-size: 44rpx; color: #fff; z-index: 10; }
.share-hero-title { font-family: var(--serif); font-size: 68rpx; font-weight: 900; letter-spacing: -2rpx; margin: 40rpx 0 20rpx; display: block; line-height: 1.2; }
.share-hero-sub { font-size: 28rpx; opacity: 0.9; line-height: 1.6; margin-bottom: 56rpx; display: block; }
.share-hero-badge { display: inline-flex; align-items: center; gap: 12rpx; background: rgba(255,255,255,0.15); backdrop-filter: blur(20rpx); padding: 16rpx 36rpx; border-radius: 48rpx; font-size: 24rpx; font-weight: 600; border: 1px solid rgba(255,255,255,0.2); }
.share-badge-dot { width: 16rpx; height: 16rpx; background: #FFEC8B; border-radius: 50%; box-shadow: 0 0 16rpx #FFEC8B; animation: blink 1.5s infinite; }
.share-stats { display: flex; justify-content: center; gap: 48rpx; padding: 48rpx 0 0; }
.share-stat { text-align: center; }
.share-stat-num { font-family: var(--mono); font-size: 56rpx; font-weight: 700; color: #fff; display: block; }
.share-stat-label { font-size: 22rpx; opacity: 0.75; margin-top: 8rpx; display: block; }

.share-cta-section { padding: 0 48rpx 32rpx; margin-top: -40rpx; position: relative; z-index: 2; }
.share-cta-btn { width: 100%; background: linear-gradient(135deg, var(--rescue-red) 0%, var(--rescue-red-deep) 100%); border-radius: 40rpx; padding: 48rpx; color: #fff; font-family: var(--serif); font-size: 40rpx; font-weight: 900; text-align: center; box-shadow: 0 24rpx 64rpx rgba(192,57,43,0.4); }
.share-enter-btn { display: block; width: 100%; margin: 0 48rpx 40rpx; background: #fff; border: 4rpx solid var(--rescue-red); border-radius: 32rpx; padding: 40rpx; text-align: center; }
.share-enter-icon { font-size: 64rpx; display: block; margin-bottom: 16rpx; }
.share-enter-text { font-family: var(--serif); font-size: 36rpx; font-weight: 700; color: var(--rescue-red); display: block; }
.share-enter-sub { font-size: 24rpx; color: var(--ink-mute); margin-top: 8rpx; display: block; }

.share-features { padding: 40rpx 48rpx; background: #fff; border-radius: 56rpx 56rpx 0 0; margin-top: -40rpx; position: relative; z-index: 3; }
.share-section-title { font-family: var(--serif); font-size: 44rpx; font-weight: 900; text-align: center; margin-bottom: 56rpx; display: block; }
.share-features-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32rpx; }
.share-feature-card { background: var(--paper-warm); border: 1px solid var(--line); border-radius: 32rpx; padding: 36rpx 28rpx; text-align: center; }
.share-feature-icon { font-size: 64rpx; display: block; margin-bottom: 20rpx; }
.share-feature-title { font-family: var(--serif); font-size: 28rpx; font-weight: 700; display: block; margin-bottom: 8rpx; }
.share-feature-desc { font-size: 22rpx; color: var(--ink-mute); display: block; }

.share-footer { text-align: center; padding: 48rpx 48rpx 80rpx; color: var(--ink-mute); font-size: 24rpx; }
.share-footer-brand { font-family: var(--serif); font-weight: 700; color: var(--rescue-red); }
</style>
