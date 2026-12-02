<template>
  <view>
    <view style="text-align:center;padding:60rpx 0 20rpx"><text style="font-size:80rpx;display:block">❤️</text><text style="font-size:44rpx;font-weight:900;display:block;margin-top:8rpx">{{ $t('auth.login.appName') }}</text></view>
    <view style="margin:0 40rpx;background:#fff;border-radius:24rpx;padding:30rpx">
      <view style="display:flex;margin-bottom:24rpx">
        <text :style="tabStyle('login')" @click="curTab='login'">{{ $t('auth.login.tabLogin') }}</text>
        <text :style="tabStyle('register')" @click="curTab='register'">{{ $t('auth.login.tabRegister') }}</text>
      </view>
      <input style="width:100%;height:44px;border:1px solid #ddd;border-radius:8px;padding:0 12px;font-size:16px;margin-bottom:12px;box-sizing:border-box" :value="phone" @input="onPhoneInput" :placeholder="$t('auth.login.phone')" type="tel" />
      <input v-if="curTab==='register'" style="width:100%;height:44px;border:1px solid #ddd;border-radius:8px;padding:0 12px;font-size:16px;margin-bottom:12px;box-sizing:border-box" :value="name" @input="name=uniInputValue($event)" :placeholder="$t('auth.login.nameOptional')" />
      <view v-if="curTab==='register'" style="margin-bottom:12px;font-size:12px;color:var(--ds-text-muted)">{{ $t('auth.login.interestsHint') }}</view>
      <view v-if="curTab==='register'" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <text v-for="opt in interestOpts" :key="opt.key" :style="interestStyle(opt.key)" @click="toggle(opt.key)">{{opt.label}}</text>
      </view>
      <view v-if="curTab==='register'" style="display:flex;align-items:center;gap:8px;margin-bottom:12px;padding:10px 14px;background:#EBF5FB;border-radius:12px" @click="isBlueSky=!isBlueSky">
        <text style="font-size:20px">{{isBlueSky?'🔷':'◻️'}}</text>
        <text style="font-size:13px;color:#2C5282;font-weight:600">{{ $t('auth.login.blueSky') }}</text>
      </view>
      <view v-if="curTab==='register' && isBlueSky" style="display:flex;align-items:center;gap:8px;margin-bottom:12px;padding:10px 14px;background:#FFF5F5;border-radius:12px" @click="toggleLeader">
        <text style="font-size:20px">{{isBlueSkyLeader?'👑':'◻️'}}</text>
        <text style="font-size:13px;color:#991B1B;font-weight:600">{{ $t('auth.login.leader') }}</text>
      </view>
      <input style="width:100%;height:44px;border:1px solid #ddd;border-radius:8px;padding:0 12px;font-size:16px;margin-bottom:12px;box-sizing:border-box" :value="pwd" @input="pwd=uniInputValue($event)" :placeholder="$t('auth.login.password')" type="password" />
      <view style="padding:14px;background:#C0392B;color:#fff;text-align:center;border-radius:24px;font-size:18px;font-weight:700;margin-top:8px" @click="submit">{{curTab==='login'?$t('auth.login.submitLogin'):$t('auth.login.submitRegister')}}</view>
      <text v-if="curTab==='login'" style="display:block;margin-top:12px;text-align:center;color:var(--ds-text-muted);font-size:13px" @click="forgotPwd">{{ $t('auth.login.forgot') }}</text>
      <text style="display:block;margin-top:12px;text-align:center;color:#C0392B;font-size:14px;font-weight:600;padding:14px;border:1px dashed #C0392B;border-radius:12px" @click="demoLogin">{{ $t('auth.login.demo') }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { uniInputValue } from '@/types/uni-events'
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { phoneRegister, phoneLogin } from '@/api/auth'
import { request } from '@/api/index'

const { t } = useI18n()
const curTab = ref<'login'|'register'>('login')
const phone = ref(''), name = ref(''), pwd = ref('')
const isBlueSky = ref(false), isBlueSkyLeader = ref(false)
const selected: string[] = ['medical']

const interestKeys = ['medical', 'pet', 'wildlife', 'disaster', 'trail'] as const
const interestOpts = computed(() =>
  interestKeys.map(key => ({ key, label: t('auth.login.interest.' + key) }))
)

function tabStyle(tab: string) {
  const active = curTab.value === tab
  return `flex:1;text-align:center;padding:12rpx;font-size:28rpx;border-bottom:3px solid ${active?'#C0392B':'transparent'};color:${active?'#C0392B':'var(--ds-text-muted)'}`
}

function interestStyle(key: string) {
  return `padding:6px 14px;border-radius:20px;font-size:13px;${selected.includes(key)?'background:#C0392B;color:#fff':'background:#f0f0f0;color:#666'}`
}

function onPhoneInput(e: any) {
  phone.value = uniInputValue(e)
}

function toggle(k: string) {
  const i = selected.indexOf(k)
  if (i >= 0) selected.splice(i, 1); else selected.push(k)
}

/**
 * 「我是队长」仅作为**申报**，不再随注册自授权限：
 * 后端 `is_leader` 同时是管理面判定依据，注册时自封会直接获得管理权限（NEW-1），
 * 因此该标记只用于前端展示，实际队长身份需管理端授予。
 */
function toggleLeader() {
  isBlueSkyLeader.value = !isBlueSkyLeader.value
  if (isBlueSkyLeader.value) {
    uni.showToast({ title: t('auth.login.toasts.leaderNeedsGrant'), icon: 'none' })
  }
}

async function submit() {
  const p = phone.value; const w = pwd.value
  if (!p || p.length < 11) { uni.showToast({ title: t('auth.login.toasts.phoneInvalid'), icon:'none' }); return }
  if (!w) { uni.showToast({ title: t('auth.login.toasts.passwordEmpty'), icon:'none' }); return }
  try {
    const interests = selected.length ? selected.join(',') : 'medical'
    const aff = isBlueSky.value ? '蓝天救援队' : undefined
    // 队长身份（is_leader）不再随注册自授：后端已拒绝该字段，需管理端授予
    const result = curTab.value === 'register'
      ? await phoneRegister(p, w, name.value, interests, aff)
      : await phoneLogin(p, w)
    uni.setStorageSync('jwt_token', result.token)
    uni.showToast({ title: curTab.value === 'register' ? t('auth.login.toasts.registerSuccess') : t('auth.login.toasts.loginSuccess'), icon: 'none' })
    setTimeout(() => { window.location.href = '/#/pages/home/index' }, 800)
  } catch (e: any) {
    uni.showToast({ title: t('auth.login.toasts.failed'), icon: 'none' })
  }
}

/**
 * 重置密码（安全收敛 F1 之后）
 *
 * 后端 `/auth/reset-password` 已要求登录（此前匿名即可改任意账号口令）。
 * 本项目暂无短信/邮箱验证码通道，因此**未登录时不再发起请求**，直接引导用户
 * 用其它方式登录后再重置，避免匿名自助重置造成账号接管。
 */
async function forgotPwd() {
  const p = phone.value
  if (!p || p.length < 11) { uni.showToast({ title: t('auth.login.toasts.phoneInvalid'), icon:'none' }); return }

  const token = (uni.getStorageSync('jwt_token') || '') as string
  const isJwt = token.split('.').length === 3 // demo/历史令牌不是合法 JWT，会被后端 401 拒绝
  if (!isJwt) {
    uni.showToast({ title: t('auth.login.toasts.forgotNeedLogin'), icon:'none' })
    return
  }

  const { value: np } = await uni.showModal({
    title: t('auth.login.toasts.resetTitle'),
    content: t('auth.login.toasts.resetPrompt', { phone: p }),
    editable: true,
    placeholderText: t('auth.login.toasts.resetPlaceholder'),
  }) as any
  if (!np) return
  try {
    await request({ url:'/auth/reset-password', method:'POST', data:{ phone:p, newPassword:np } })
    pwd.value = np
    uni.showToast({ title: t('auth.login.toasts.resetSuccess'), icon:'success' })
  } catch (e: any) {
    uni.showToast({ title: t('auth.login.toasts.resetFailed'), icon: 'none' })
  }
}

function demoLogin() {
  // 仅用于纯 UI 演示（离线预览）。该令牌**不是**合法 JWT，绝不可发往
  // authMiddleware 受保护端点（如 P2-7 AED 联动接口）；真实流程请走手机号登录拿真 JWT。
  uni.setStorageSync('jwt_token', 'demo_token_demo')
  uni.showToast({ title: t('auth.login.toasts.demoSuccess'), icon: 'none' })
  setTimeout(() => { window.location.href = '/#/pages/home/index' }, 500)
}
</script>
