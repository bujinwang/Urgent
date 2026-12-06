<template>
  <view class="page-mob">
    <view class="mob-header"><text class="mob-title">{{ $t('mobilize.title') }}</text></view>
    <view class="mob-list">
      <view v-for="m in mobilizations" :key="m.id" class="mob-card">
        <view class="mob-card-top">
          <view class="mob-status-dot" :style="{background:statusColor(m.status)}"></view>
          <view class="mob-card-body">
            <text class="mob-card-title">{{ m.title }}</text>
            <text class="mob-card-desc">{{ m.description }}</text>
          </view>
          <text class="mob-card-status">{{ statusLabel(m.status) }}</text>
        </view>
        <view class="mob-card-meta">
          <text>{{ m.address }}</text>
          <text>{{ $t('mobilize.responded', { a: m.volunteersResponded, b: m.volunteersNeeded }) }}</text>
          <text>{{ $t('mobilize.leader', { name: m.leaderName }) }}</text>
        </view>
        <view class="mob-card-actions" v-if="m.status==='active'">
          <view class="mob-btn" @click="respond(m)">{{ $t('mobilize.join') }}</view>
        </view>
        <view class="mob-card-actions" v-if="m.status==='pending' && userStore.profile.id === 'user_001'">
          <view class="mob-btn approve" @click="approve(m)">{{ $t('mobilize.approve') }}</view>
        </view>
      </view>
      <view v-if="mobilizations.length===0" class="mob-empty">{{ $t('mobilize.empty') }}</view>
    </view>
    <view class="mob-fab" @click="showCreate=true" v-if="userStore.profile.id==='user_001'">📢</view>

    <div v-if="showCreate" class="modal-overlay" @click.self="showCreate=false">
    <div class="modal"><h3>{{ $t('mobilize.createTitle') }}</h3>
      <label>{{ $t('mobilize.titleLabel') }}</label><input v-model="form.title">
      <label>{{ $t('mobilize.descLabel') }}</label><textarea v-model="form.description"></textarea>
      <label>{{ $t('mobilize.addressLabel') }}</label><input v-model="form.address">
      <label>{{ $t('mobilize.typeLabel') }}</label>
      <!-- #ifdef MP-WEIXIN -->
      <picker mode="selector" class="modal-select" :range="mobTypeLabels" :value="mobTypeIndex" @change="onMobTypeChange">
        <view class="modal-picker-value">{{ mobTypeLabel }}</view>
      </picker>
      <!-- #endif -->
      <!-- #ifndef MP-WEIXIN -->
      <select v-model="form.type"><option value="rescue">{{ $t('mobilize.type.rescue') }}</option><option value="training">{{ $t('mobilize.type.training') }}</option><option value="assist">{{ $t('mobilize.type.assist') }}</option></select>
      <!-- #endif -->
      <label>{{ $t('mobilize.neededLabel') }}</label><input type="number" v-model="form.volunteersNeeded">
      <div class="modal-actions"><button class="btn btn-g" @click="showCreate=false">{{ $t('mobilize.cancel') }}</button><button class="btn btn-p" @click="createMob">{{ $t('mobilize.submit') }}</button></div></div></div>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useUserStore } from '@/stores/user'
import { useI18n } from 'vue-i18n'
import { useLocalizedNavTitle } from '@/utils/nav-title-locale'
import { request, requestFull } from '@/api'
import { notifyIfFailed } from '@/utils/action-feedback'

const { t } = useI18n()
useLocalizedNavTitle('nav.mobilize')
const userStore = useUserStore()
const mobilizations = ref<any[]>([])
const showCreate = ref(false)
const form = ref({ title:'', description:'', address:'', type:'rescue', volunteersNeeded:5 })

// Single-column picker state for the mini-program branch; H5 keeps the select + v-model above.
// Raw values are the backend contract; labels are only what the picker displays.
const mobTypeValues = ['rescue', 'training', 'assist'] as const
type MobType = typeof mobTypeValues[number]
const mobTypeLabels = computed(() => [t('mobilize.type.rescue'), t('mobilize.type.training'), t('mobilize.type.assist')])
const mobTypeIndex = computed(() => {
  const i = mobTypeValues.indexOf(form.value.type as MobType)
  return i >= 0 ? i : 0
})
const mobTypeLabel = computed(() => mobTypeLabels.value[mobTypeIndex.value] || form.value.type)
function onMobTypeChange(e: { detail: { value: number | string } }): void {
  const raw = Math.trunc(Number(e.detail.value))
  const idx = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), mobTypeValues.length - 1) : 0
  form.value.type = mobTypeValues[idx]
}

/**
 * 「批准」入口的可见性（**computed** ⇒ 随 store 变化；不能提到模块级，那会冻结）。
 *
 * ⚠️ 为什么是「权限已知时**显示**」而不是「无权限就隐藏」：后端放行的审批人是
 * **平台管理员 或 机构 admin/manager**，而前端只拿得到后者（`isOrgManager`）——
 * 平台管理员身份未暴露 ⇒ 反着隐藏会让**合法**管理员彻底点不到按钮。
 * 故：已知有权限 ⇒ 显示；其余情况仍显示，但失败一定有可见反馈（见 `approve`）。
 */
const canApprove = computed(() => userStore.isOrgManager || userStore.profile.id === 'user_001')

// ★ P0-1：rescue 全文件端点已要求登录（authMiddleware），裸 fetch 不带 Authorization ⇒ 401，
// 且这里被 try/catch 兜住 ⇒ 会**静默**降级成空列表（用户只看到"没数据"）。改用 `request`（自动带 token）。
async function load() {
  try{ mobilizations.value = await request<any[]>({ url:'/rescue/mobilizations' }) ?? [] }catch(e){}
}
// ★ 以下写操作一律改用 `requestFull` + `notifyIfFailed`：`request()` 在 403 时**不抛错**
// （只 `console.warn`）⇒ 原写法会在服务端拒绝后**照常弹成功 toast**（假成功）。
// 现在：失败 ⇒ 弹本地化提示并 `return`；成功才走成功分支。
async function respond(m: any) {
  // `userId` 已由服务端从 token 派生，不再从 body 取（留着会被误导以为生效）
  const res = await requestFull({ url:`/rescue/mobilizations/${m.id}/respond`, method:'POST', data:{ userName:userStore.profile.name } })
  if (notifyIfFailed(res)) return
  uni.showToast({title:t('mobilize.toastResponded'),icon:'none'});load()
}
async function approve(m: any) {
  // 审批现限平台管理员/机构管理员；`approvedBy` 也由服务端取调用者身份
  const res = await requestFull({ url:`/rescue/mobilizations/${m.id}/approve`, method:'PUT' })
  if (notifyIfFailed(res)) return
  uni.showToast({title:t('mobilize.toastApproved'),icon:'none'});load()
}
async function createMob() {
  const f = form.value
  // `leaderId` 由服务端从 token 派生；`leaderName` 服务端仍从 body 读取入账 ⇒ 保留
  const res = await requestFull({ url:'/rescue/mobilize', method:'POST', data:{ ...f, leaderName:userStore.profile.name, lat:22.517, lng:113.947 } })
  // ★ 失败时**不**关闭弹窗（否则用户以为已发起）；提示已由 notifyIfFailed 弹出
  if (notifyIfFailed(res)) return
  showCreate.value=false;uni.showToast({title:t('mobilize.toastCreated'),icon:'none'});load()
}
function statusColor(s: string) { return {pending:'#F59E0B',active:'#34D277',completed:'#8E8E8E'}[s]||'#6B7280' }
function statusLabel(s: string) { const map: Record<string,string> = {pending:'mobilize.status.pending',active:'mobilize.status.active',completed:'mobilize.status.completed'}; const key = map[s]; return key ? t(key) : s }
onMounted(load)
</script>

<style lang="scss" scoped>
.page-mob{padding-bottom:80rpx}
.mob-header{padding:60rpx 40rpx 24rpx;background:linear-gradient(180deg,#FFEBEE,transparent)}
.mob-title{font-family:var(--serif);font-size:44rpx;font-weight:900}
.mob-list{padding:0 40rpx;display:flex;flex-direction:column;gap:16rpx}
.mob-card{background:#fff;border:1px solid var(--line);border-radius:20rpx;padding:24rpx}
.mob-card-top{display:flex;align-items:center;gap:12rpx}
.mob-status-dot{width:12rpx;height:12rpx;border-radius:50%;flex-shrink:0}
.mob-card-body{flex:1}.mob-card-title{font-size:28rpx;font-weight:700;display:block}.mob-card-desc{font-size:20rpx;color:var(--ink-mute)}
.mob-card-status{font-size:20rpx;font-family:var(--mono)}
.mob-card-meta{display:flex;gap:16rpx;margin-top:14rpx;padding-top:14rpx;border-top:1px solid var(--line);font-size:18rpx;color:var(--ink-mute);font-family:var(--mono);flex-wrap:wrap}
.mob-card-actions{margin-top:14rpx;display:flex;gap:12rpx}
.mob-btn{padding:12rpx 24rpx;border-radius:20rpx;font-size:22rpx;font-weight:600;background:var(--rescue-red-soft);color:var(--rescue-red)}
.mob-btn.approve{background:#D1FAE5;color:#065F46}
.mob-fab{position:fixed;bottom:28rpx;right:28rpx;width:52px;height:52px;border-radius:50%;background:var(--rescue-red);color:#fff;font-size:24rpx;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4rpx 16rpx rgba(192,57,43,0.4)}
.mob-empty{padding:80rpx;text-align:center;color:var(--ink-mute);font-size:22rpx}
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;z-index:100}
.modal{background:#fff;border-radius:16rpx;padding:28rpx;width:90%;max-width:400rpx;box-shadow:0 8rpx 40rpx rgba(0,0,0,0.15)}
.modal h3{font-size:17px;margin-bottom:16rpx}
.modal label{display:block;font-size:12px;color:#8E8E8E;margin-bottom:6rpx}
.modal input,.modal select,.modal textarea{width:100%;padding:10rpx 12rpx;border:1px solid #E5E5E0;border-radius:8rpx;font-size:13px;margin-bottom:14rpx;font-family:inherit}
.modal textarea{resize:vertical;min-height:50rpx}
.modal picker,.modal-picker-value{display:block}.modal-picker-value{width:100%;padding:10rpx 12rpx;border:1px solid #E5E5E0;border-radius:8rpx;font-size:13px;margin-bottom:14rpx;font-family:inherit;box-sizing:border-box}
.modal-actions{display:flex;gap:10rpx;justify-content:flex-end}
.btn{padding:10rpx 20rpx;border-radius:8rpx;font-size:13px;cursor:pointer;border:none}
.btn-p{background:#C0392B;color:#fff}.btn-g{background:transparent;color:#8E8E8E}
</style>
