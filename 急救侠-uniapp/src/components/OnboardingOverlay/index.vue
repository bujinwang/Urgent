<template>
  <view v-if="visible" class="onboarding-overlay" @touchmove.prevent>
    <view class="onboarding-swiper-wrap">
      <swiper
        class="onboarding-swiper"
        :current="step"
        @change="onChange"
        circular
      >
        <swiper-item v-for="(slide, i) in slides" :key="i">
          <view class="onboarding-slide">
            <view class="onboarding-icon">{{ slide.icon }}</view>
            <text class="onboarding-title">{{ slide.title }}</text>
            <text class="onboarding-desc">{{ slide.desc }}</text>
          </view>
        </swiper-item>
      </swiper>
    </view>

    <view class="onboarding-footer">
      <view class="onboarding-dots">
        <view
          v-for="(_, i) in slides"
          :key="i"
          :class="['onboarding-dot', i === step ? 'active' : '']"
        />
      </view>
      <view class="onboarding-actions">
        <text class="onboarding-skip" @click="dismiss">{{ $t('onboarding.skip') }}</text>
        <view class="onboarding-next" @click="next">
          <text>{{ step < slides.length - 1 ? $t('onboarding.next') : $t('onboarding.start') }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const ONBOARDING_SEEN_KEY = 'onboarding_seen'

const visible = ref(!uni.getStorageSync(ONBOARDING_SEEN_KEY))
const step = ref(0)

const slideDefs = [
  { key: 'sos', icon: '🚑' },
  { key: 'aed', icon: '⚡' },
  { key: 'learn', icon: '📖' },
  { key: 'push', icon: '🔔' },
]

const slides = computed(() =>
  slideDefs.map(slide => ({
    icon: slide.icon,
    title: t(`onboarding.slides.${slide.key}.title`),
    desc: t(`onboarding.slides.${slide.key}.desc`),
  }))
)

function onChange(e: any) {
  step.value = e.detail.current
}

function next() {
  if (step.value < slides.value.length - 1) {
    step.value++
  } else {
    dismiss()
  }
}

function dismiss() {
  uni.setStorageSync(ONBOARDING_SEEN_KEY, '1')
  visible.value = false
}
</script>

<style scoped>
.onboarding-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: linear-gradient(180deg, #2C3E50 0%, #1A2530 100%);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 60rpx;
}

.onboarding-swiper-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  width: 100%;
}

.onboarding-swiper { width: 100%; height: 600rpx; }

.onboarding-slide {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
  text-align: center;
}

.onboarding-icon { font-size: 160rpx; margin-bottom: 48rpx; }

.onboarding-title {
  font-family: var(--serif);
  font-size: 44rpx;
  font-weight: 700;
  color: #fff;
  margin-bottom: 24rpx;
  display: block;
}

.onboarding-desc {
  font-size: 28rpx;
  color: rgba(255,255,255,0.75);
  line-height: 1.6;
  display: block;
  max-width: 560rpx;
}

.onboarding-footer {
  width: 100%;
  padding: 40rpx 0 80rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 40rpx;
}

.onboarding-dots { display: flex; gap: 16rpx; }

.onboarding-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: rgba(255,255,255,0.25);
  transition: all 0.3s;
}

.onboarding-dot.active {
  width: 48rpx;
  border-radius: 8rpx;
  background: var(--rescue-red);
}

.onboarding-actions {
  display: flex;
  align-items: center;
  gap: 40rpx;
  width: 100%;
  justify-content: center;
}

.onboarding-skip {
  font-size: 28rpx;
  color: rgba(255,255,255,0.5);
  padding: 20rpx 40rpx;
}

.onboarding-next {
  background: var(--rescue-red);
  color: #fff;
  font-size: 28rpx;
  font-weight: 600;
  padding: 20rpx 60rpx;
  border-radius: 48rpx;
}
</style>
