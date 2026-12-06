<template>
  <view class="pg">
    <view class="hd"><text class="t">{{ $t('certUpload.title') }}</text><text class="s">{{ $t('certUpload.sub') }}</text></view>
    <view class="form">
      <view class="row"><text class="lb">{{ $t('certUpload.labelType') }}</text><input class="in" :value="type" @input="type=uniInputValue($event)" :placeholder="$t('certUpload.phType')" /></view>
      <view class="row"><text class="lb">{{ $t('certUpload.labelIssuer') }}</text><input class="in" :value="issuer" @input="issuer=uniInputValue($event)" :placeholder="$t('certUpload.phIssuer')" /></view>
      <view class="row"><text class="lb">{{ $t('certUpload.labelNumber') }}</text><input class="in" :value="certNumber" @input="certNumber=uniInputValue($event)" :placeholder="$t('certUpload.phOptional')" /></view>
      <view class="row"><text class="lb">{{ $t('certUpload.labelIssue') }}</text><input class="in" type="date" :value="issueDate" @input="issueDate=uniInputValue($event)" /></view>
      <view class="row"><text class="lb">{{ $t('certUpload.labelExpiry') }}</text><input class="in" type="date" :value="expiryDate" @input="expiryDate=uniInputValue($event)" /></view>
      <view class="btn" @click="submit">{{ $t('certUpload.submit') }}</view>
    </view>
    <view v-if="list.length" class="sec"><text class="st">{{ $t('certUpload.myRecords') }}</text>
      <view v-for="c in list" :key="c.id" class="li"><view class="ld">{{c.status==='verified'?'✅':c.status==='pending'?'⏳':'❌'}} {{c.type}}</view><view class="ls">{{c.issuer}} · {{c.issueDate}} – {{c.expiryDate}}</view></view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { uniInputValue } from '@/types/uni-events'
import { ref,onMounted } from 'vue';import { useI18n } from 'vue-i18n';import { useLocalizedNavTitle } from '@/utils/nav-title-locale';import { request, ApiBusinessError } from '@/api/index'
// ★ P0-1：`GET /rescue/certifications` 与 `POST /rescue/certification` 的身份一律由服务端从 token 派生，
// 故不再传 `?userId=`（服务端已忽略，留着会误导后人以为生效）。
const { t } = useI18n()
useLocalizedNavTitle('nav.certUpload')
const type=ref(''),issuer=ref(''),certNumber=ref(''),issueDate=ref(''),expiryDate=ref(''),list=ref<any[]>([])
onMounted(async()=>{try{list.value=await request({url:'/rescue/certifications'})}catch{}})
async function submit(){
  if(!type.value||!issuer.value){uni.showToast({title:t('certUpload.toastRequired'),icon:'none'});return}
  try {
    await request({url:'/rescue/certification',method:'POST',data:{type:type.value,issuer:issuer.value,certNumber:certNumber.value,issueDate:issueDate.value,expiryDate:expiryDate.value}})
    uni.showToast({title:t('certUpload.toastSubmitted'),icon:'success'})
    type.value=issuer.value=certNumber.value=issueDate.value=expiryDate.value=''
    try{list.value=await request({url:'/rescue/certifications'})}catch{}
  } catch (e:any) {
    // ★ P1-1：request() 现已抛错 ⇒ 失败必须有反馈，禁止「假成功」
    uni.showToast({ title: e instanceof ApiBusinessError ? e.message : t('certUpload.toastFailed'), icon:'none' })
  }
}
</script>
<style scoped>
.pg{padding-bottom:60rpx}.hd{padding:40rpx 32rpx 24rpx;background:var(--rescue-red)}.t{font-size:40rpx;font-weight:900;color:#fff;display:block}.s{font-size:24rpx;color:rgba(255,255,255,.7);margin-top:8rpx;display:block}
.form{padding:28rpx 32rpx}.row{margin-bottom:20rpx}.lb{font-size:22rpx;color:var(--ink-mute);display:block;margin-bottom:8rpx}.in{width:100%;height:44px;border:1px solid #ddd;border-radius:8px;padding:0 12px;font-size:14px;box-sizing:border-box}
.btn{background:var(--rescue-red);color:#fff;text-align:center;padding:24rpx;border-radius:48rpx;font-size:30rpx;font-weight:700;margin-top:16rpx}
.sec{margin:0 32rpx 40rpx}.st{font-size:28rpx;font-weight:700;display:block;margin-bottom:20rpx}.li{padding:20rpx;background:#fff;border:1px solid #E5E5E0;border-radius:12rpx;margin-bottom:10rpx}.ld{font-size:24rpx;font-weight:600}.ls{font-size:20rpx;color:var(--ink-mute);margin-top:4rpx}
</style>
