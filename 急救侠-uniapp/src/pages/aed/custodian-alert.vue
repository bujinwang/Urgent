<template>
  <view class="page-custodian-alert">
    <view class="ca-hero">
      <view class="ca-back" @click="goBack">‹</view>
      <text class="ca-title">{{ $t('aed.custodianAlert.title') }}</text>
    </view>

    <!-- 单条求助详情 -->
    <view v-if="alertId" class="ca-card">
      <view v-if="loading" class="ca-muted">{{ $t('aed.custodianAlert.loading') }}</view>
      <view v-else-if="loadError" class="ca-muted">{{ $t('aed.custodianAlert.loadFailed') }}</view>
      <template v-else>
        <view class="ca-row">
          <text class="ca-label">{{ $t('aed.custodianAlert.requester') }}</text>
          <text class="ca-value">{{ alert?.requesterUserName || $t('aed.custodianAlert.requesterFallback') }}</text>
        </view>
        <view class="ca-row">
          <text class="ca-label">{{ $t('aed.custodianAlert.device') }}</text>
          <text class="ca-value">{{ aedName || alert?.aedId }}</text>
        </view>
        <view class="ca-row">
          <text class="ca-label">{{ $t('aed.custodianAlert.status') }}</text>
          <text class="ca-value">{{ $t(statusText) }}</text>
        </view>
        <view v-if="isPending" class="ca-row">
          <text class="ca-label">{{ $t('aed.custodianAlert.remaining') }}</text>
          <text class="ca-value ca-countdown">{{ countdownText }}</text>
        </view>

        <view v-if="isPending" class="ca-actions">
          <view class="ca-btn ca-btn-deny" @click="onRespond('deny')">{{ $t('aed.custodianAlert.deny') }}</view>
          <view class="ca-btn ca-btn-ok" @click="onRespond('authorize')">{{ $t('aed.custodianAlert.authorize') }}</view>
        </view>

        <view v-else class="ca-result">
          <text v-if="resultText" class="ca-result-text">{{ $t(resultText) }}</text>
        </view>

        <!-- 安全承诺：逐字渲染 key，语义不可拆分/改写 -->
        <text class="ca-hint">{{ $t('aed.custodianAlert.hint') }}</text>
      </template>
    </view>

    <!-- 收件箱（无 alertId 时） -->
    <view v-else class="ca-card">
      <text class="ca-inbox-title">{{ $t('aed.custodianAlert.inboxTitle') }}</text>
      <view v-if="store.inboxLoading" class="ca-muted">{{ $t('aed.custodianAlert.loading') }}</view>
      <view v-else-if="store.pending.length === 0" class="ca-muted">{{ $t('aed.custodianAlert.inboxEmpty') }}</view>
      <view
        v-for="p in store.pending"
        :key="p.id"
        class="ca-inbox-item"
        @click="openAlert(p.aedId, p.id)"
      >
        <text class="ca-inbox-name">{{ p.requesterUserName || $t('aed.custodianAlert.requesterFallback') }}</text>
        <text class="ca-inbox-sub">{{ p.aedId }} · {{ $t(statusLabel(p.status)) }}</text>
      </view>
    </view>

    <view style="height: 60rpx;" />
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchCustodianAlert } from '@/api/aed-custodian'
import type { CustodianAlert } from '@/api/aed-custodian'
import { fetchAedById } from '@/api/aed'
import { useCustodianAlertStore } from '@/stores/custodian-alert'

const { t } = useI18n()
const store = useCustodianAlertStore()

const alertId = ref('')
const aedIdParam = ref('')
const alert = ref<CustodianAlert | null>(null)
const aedName = ref('')
const loading = ref(false)
const loadError = ref(false)
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | null = null

const isPending = computed(() => {
  const s = alert.value?.status
  return s === 'pending' || s === 'sent' || s === 'unreachable'
})

const countdownText = computed(() => {
  const left = Math.max(0, (alert.value?.slaDeadlineMs || 0) - now.value)
  const sec = Math.ceil(left / 1000)
  return sec > 0 ? sec + 's' : t('aed.custodianAlert.timeout')
})

const statusText = computed(() => statusLabel(alert.value?.status || ''))

const resultText = computed(() => {
  switch (alert.value?.status) {
    case 'acknowledged': return 'aed.custodianAlert.resultAcknowledged'
    case 'rejected': return 'aed.custodianAlert.resultRejected'
    case 'expired': return 'aed.custodianAlert.resultExpired'
    default: return ''
  }
})

/** 返回 i18n key（未知状态原样返回，交由 `$t` 兜底显示），由模板调用 `$t` 保持响应式。 */
function statusLabel(status: string): string {
  switch (status) {
    case 'acknowledged': return 'aed.custodianAlert.statusAcknowledged'
    case 'rejected': return 'aed.custodianAlert.statusRejected'
    case 'expired': return 'aed.custodianAlert.statusExpired'
    case 'sent': return 'aed.custodianAlert.statusSent'
    case 'unreachable': return 'aed.custodianAlert.statusUnreachable'
    case 'pending': return 'aed.custodianAlert.statusPending'
    default: return status || 'aed.custodianAlert.statusPending'
  }
}

async function loadOne(): Promise<void> {
  if (!alertId.value) return
  loading.value = true
  loadError.value = false
  try {
    alert.value = await fetchCustodianAlert(aedIdParam.value, alertId.value)
  } catch {
    loadError.value = true
  }
  loading.value = false
  try {
    const device = await fetchAedById(aedIdParam.value)
    aedName.value = device.name
  } catch { /* 设备名非关键，失败忽略 */ }
}

async function onRespond(action: 'authorize' | 'deny'): Promise<void> {
  const res = await store.respond(aedIdParam.value, alertId.value, action)
  if (res.code === 0) {
    uni.showToast({
      title: action === 'authorize'
        ? t('aed.custodianAlert.toastAuthorized')
        : t('aed.custodianAlert.toastDenied'),
      icon: 'none',
    })
    await loadOne()
  } else if (res.code === 4004) {
    uni.showToast({ title: t('aed.custodianAlert.toastAlreadyResponded'), icon: 'none' })
    await loadOne()
  } else if (res.code === 4003) {
    uni.showToast({ title: t('aed.custodianAlert.toastForbidden'), icon: 'none' })
  } else {
    uni.showToast({ title: res.message || t('aed.custodianAlert.toastFailed'), icon: 'none' })
  }
}

function openAlert(aedId: string, alid: string): void {
  uni.navigateTo({ url: `/pages/aed/custodian-alert?alertId=${alid}&aedId=${aedId}` })
}

function goBack(): void {
  uni.navigateBack()
}

onMounted(() => {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1] as { options?: Record<string, string> }
  alertId.value = page?.options?.alertId || ''
  aedIdParam.value = page?.options?.aedId || ''
  now.value = Date.now()
  tick = setInterval(() => { now.value = Date.now() }, 1000)
  if (alertId.value) void loadOne()
  else void store.loadInbox()
})

onUnmounted(() => {
  if (tick) { clearInterval(tick); tick = null }
})
</script>

<style lang="scss" scoped>
.page-custodian-alert {
  background: linear-gradient(180deg, #0D2818 0%, #081A10 100%);
  min-height: 100vh;
  color: #fff;
}
.ca-hero {
  position: relative;
  padding: 90rpx 32rpx 24rpx;
  display: flex;
  align-items: center;
}
.ca-back {
  /* P1-4：44px 触控目标（视觉仍为圆形返回键） */
  width: 88rpx; height: 88rpx; box-sizing: border-box; border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  display: flex; align-items: center; justify-content: center;
  font-size: 40rpx; margin-right: 20rpx;
}
.ca-title { font-family: var(--serif); font-size: 38rpx; font-weight: 900; }
.ca-card {
  margin: 0 32rpx 24rpx; padding: 32rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 28rpx;
}
.ca-muted { font-size: 26rpx; color: var(--ds-dark-text-muted, #9AA0A6); }
.ca-row { display: flex; justify-content: space-between; padding: 14rpx 0; }
.ca-label { font-size: 26rpx; color: var(--ds-dark-text-muted, #9AA0A6); }
.ca-value { font-size: 28rpx; font-weight: 600; }
.ca-countdown { color: #F59E0B; font-family: var(--mono); }
.ca-actions { display: flex; gap: 20rpx; margin-top: 32rpx; }
.ca-btn {
  flex: 1; text-align: center; padding: 28rpx; border-radius: 24rpx;
  font-size: 28rpx; font-weight: 700;
  /* P1-4：≥44px 触控高度 */
  min-height: 88rpx; box-sizing: border-box;
  display: flex; align-items: center; justify-content: center;
}
.ca-btn-deny {
  background: rgba(255, 107, 91, 0.12); border: 1.5px solid rgba(255, 107, 91, 0.35); color: #FF6B5B;
}
.ca-btn-ok {
  background: linear-gradient(135deg, #34D277, #1F9D57); color: #fff;
}
.ca-result { margin-top: 24rpx; }
.ca-result-text { font-size: 30rpx; font-weight: 700; color: #34D277; }
.ca-hint {
  display: block; margin-top: 28rpx; font-size: 22rpx; line-height: 1.7;
  /* P2-3：暗底对比度（原 rgba(255,255,255,0.35) 仅 ~2.8:1） */
  color: var(--ds-dark-text-muted, #9AA0A6);
}
.ca-inbox-title { font-family: var(--serif); font-size: 28rpx; font-weight: 700; display: block; margin-bottom: 20rpx; }
.ca-inbox-item {
  padding: 24rpx; border-radius: 20rpx; margin-bottom: 16rpx;
  background: rgba(255, 255, 255, 0.05);
  /* P1-4：≥44px 触控高度 */
  min-height: 88rpx; box-sizing: border-box;
}
.ca-inbox-name { display: block; font-size: 28rpx; font-weight: 600; margin-bottom: 6rpx; }
.ca-inbox-sub { display: block; font-size: 22rpx; color: var(--ds-dark-text-muted, #9AA0A6); font-family: var(--mono); }
</style>
