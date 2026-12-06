<template>
  <view>
    <view class="header"><text class="h1">{{ $t('interests.title') }}</text><text class="h2">{{ $t('interests.sub') }}</text></view>
    <view class="grid">
      <view v-for="o in options" :key="o.key" class="card" :class="{sel:selected.includes(o.key)}" @click="toggle(o.key)">
        <text class="i">{{o.icon}}</text><text class="l">{{o.label}}</text>
        <text v-if="selected.includes(o.key)" class="c">✓</text>
      </view>
    </view>
    <view class="btns"><view class="btn" @click="save">{{ $t('interests.save') }}</view></view>
  </view>
</template>
<script setup lang="ts">
import { ref,computed,onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedNavTitle } from '@/utils/nav-title-locale';import { useUserStore } from '@/stores/user';import { put } from '@/api/index'
const { t } = useI18n()
useLocalizedNavTitle('nav.interests')
const s=useUserStore()
const OPTION_KEYS: Record<string,string> = { medical:'interests.options.medical', pet:'interests.options.pet', wildlife:'interests.options.wildlife', disaster:'interests.options.disaster', trail:'interests.options.trail' }
const OPTION_ICONS: Record<string,string> = { medical:'🩺', pet:'🐱', wildlife:'🦅', disaster:'🚨', trail:'🥾' }
const options = computed(() => Object.keys(OPTION_KEYS).map(key => ({ key, icon: OPTION_ICONS[key], label: t(OPTION_KEYS[key]) })))
const selected=ref<string[]>(['medical'])
onMounted(()=>{const t=(s.profile as any).volunteer_type||'medical';selected.value=t.split(',').filter(Boolean)})
function toggle(k:string){const i=selected.value.indexOf(k);if(i>=0)selected.value.splice(i,1);else selected.value.push(k)}
// ★ 安全收敛：`/user/interests` 现要求登录，身份由服务端从令牌派生 ⇒ **不再发送 `userId`**
// （该字段此前可被伪造，用于改他人兴趣）。
async function save(){const vt=selected.value.join(',')||'medical';await put('/user/interests',{volunteerType:vt});(s.profile as any).volunteer_type=vt;uni.showToast({title:t('interests.saved'),icon:'success'});setTimeout(()=>uni.navigateBack(),600)}
</script>
<style scoped>
.header{padding:40rpx 32rpx 24rpx;background:var(--rescue-red)}.h1{font-size:40rpx;font-weight:900;color:#fff;display:block}.h2{font-size:24rpx;color:rgba(255,255,255,.7);margin-top:8rpx;display:block}
.grid{display:flex;flex-wrap:wrap;gap:16rpx;padding:28rpx 32rpx;justify-content:center}
.card{width:calc(50% - 12rpx);max-width:220rpx;padding:28rpx 16rpx;border-radius:16rpx;border:2px solid transparent;background:#fff;text-align:center;position:relative;box-shadow:0 2rpx 12rpx rgba(0,0,0,.04)}
.card.sel{border-color:var(--rescue-red);background:#FFF5F5}.i{font-size:44rpx;display:block}.l{font-size:24rpx;font-weight:600;color:var(--ink-primary);margin-top:8rpx;display:block}
.c{position:absolute;top:6rpx;right:10rpx;font-size:20rpx;color:#fff;background:var(--rescue-red);width:32rpx;height:32rpx;border-radius:50%;display:flex;align-items:center;justify-content:center}
.btns{padding:0 32rpx 40rpx}.btn{background:var(--rescue-red);color:#fff;text-align:center;padding:24rpx;border-radius:48rpx;font-size:30rpx;font-weight:700}
</style>
