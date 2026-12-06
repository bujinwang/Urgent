<template>
  <view class="pg">
    <view class="hd"><text class="t">{{ $t('changePwd.title') }}</text></view>
    <view class="form">
      <input class="in" :value="oldPwd" @input="oldPwd=uniInputValue($event)" :placeholder="$t('changePwd.old')" type="password" />
      <input class="in" :value="newPwd" @input="newPwd=uniInputValue($event)" :placeholder="$t('changePwd.new')" type="password" />
      <input class="in" :value="newPwd2" @input="newPwd2=uniInputValue($event)" :placeholder="$t('changePwd.confirm')" type="password" />
      <view class="btn" @click="submit">{{ $t('changePwd.save') }}</view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { uniInputValue } from '@/types/uni-events'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedNavTitle } from '@/utils/nav-title-locale';import { requestFull } from '@/api/index'
import { useUserStore } from '@/stores/user'
const { t } = useI18n()
useLocalizedNavTitle('nav.changePwd')
const oldPwd=ref(''),newPwd=ref(''),newPwd2=ref('')
const userStore = useUserStore()
async function submit(){
  if(!oldPwd.value||!newPwd.value){uni.showToast({title:t('changePwd.toastAll'),icon:'none'});return}
  if(newPwd.value!==newPwd2.value){uni.showToast({title:t('changePwd.toastMismatch'),icon:'none'});return}
  // 身份由后端从令牌（authMiddleware）解析；phone 仅作一致性校验，不再从 token 字符串截取
  let uid = userStore.profile.id || ''
  if(!uid.startsWith('u_')){
    // 首次进入 / store 尚未加载：主动拉取一次当前登录用户
    try{ await userStore.refresh() }catch{ /* 下面统一提示 */ }
    uid = userStore.profile.id || ''
  }
  const phone = uid.startsWith('u_') ? uid.slice(2) : ''
  if(!phone){uni.showToast({title:t('changePwd.toastNoAccount'),icon:'none'});return}
  const res = await requestFull({
    url:'/auth/change-password',method:'POST',
    data:{phone,oldPassword:oldPwd.value,newPassword:newPwd.value},
  })
  if(res.code!==0){uni.showToast({title:res.message||t('changePwd.toastFailed'),icon:'none'});return}
  uni.showToast({title:t('changePwd.toastOk'),icon:'success'});setTimeout(()=>uni.navigateBack(),600)
}
</script>
<style scoped>
.pg{padding-bottom:60rpx}.hd{padding:40rpx 32rpx 24rpx;background:var(--rescue-red)}.t{font-size:40rpx;font-weight:900;color:#fff}
.form{padding:28rpx 32rpx}.in{width:100%;height:44px;border:1px solid #ddd;border-radius:8px;padding:0 12px;font-size:14px;box-sizing:border-box;margin-bottom:12px}
.btn{background:var(--rescue-red);color:#fff;text-align:center;padding:24rpx;border-radius:48rpx;font-size:30rpx;font-weight:700;margin-top:16rpx}
</style>
