<template>
  <view class="step-timer">
    <view class="step-timer-head">
      <text class="step-timer-label">{{ label }}</text>
      <text class="step-timer-sec">{{ t('rescue.timer.seconds', { n: remaining }) }}</text>
    </view>
    <view class="step-timer-bar">
      <view class="step-timer-fill" :style="{ width: progress + '%' }" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  seconds: number
  label?: string
  autoStart?: boolean
}>(), {
  label: '',
  autoStart: true,
})

const emit = defineEmits<{
  done: []
  tick: [remaining: number]
}>()

const { t } = useI18n()

const progress = ref(0)
/** 剩余整秒（P1-3：进度条之外再给一个可读数字，语音之外的第二通道）。 */
const remaining = ref(props.seconds)
let timer: number | null = null
let startTime = 0

onMounted(() => {
  if (props.autoStart) start()
})

onUnmounted(() => stop())

function start() {
  startTime = Date.now()
  const total = props.seconds * 1000
  remaining.value = props.seconds
  timer = setInterval(() => {
    const elapsed = Date.now() - startTime
    progress.value = Math.min((elapsed / total) * 100, 100)
    remaining.value = Math.max(0, Math.ceil((total - elapsed) / 1000))
    emit('tick', Math.max(0, props.seconds - Math.floor(elapsed / 1000)))
    if (elapsed >= total) {
      stop()
      emit('done')
    }
  }, 100) as unknown as number
}

function stop() {
  if (timer) { clearInterval(timer); timer = null }
}

defineExpose({ start, stop })
</script>

<style lang="scss" scoped>
.step-timer {
  margin-bottom: 48rpx;
}
.step-timer-head {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 12rpx;
  margin-bottom: 12rpx;
}
.step-timer-label {
  font-family: var(--mono);
  font-size: 22rpx;
  color: var(--ds-dark-text-sub);
  letter-spacing: 2rpx;
  display: block;
  text-align: center;
}
.step-timer-sec {
  font-family: var(--mono);
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ds-dark-text);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.step-timer-bar {
  height: 12rpx;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 6rpx;
  overflow: hidden;
}
.step-timer-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--rescue-red), #FF6B5B);
  width: 0%;
  border-radius: 6rpx;
  transition: width 0.3s linear;
}
</style>
