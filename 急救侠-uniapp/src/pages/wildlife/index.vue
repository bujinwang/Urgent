<template>
  <view class="page-wl">
    <view class="wl-header"><text class="wl-title">{{ $t('wildlife.title') }}</text></view>
    <view class="wl-legal">
      <text class="wl-legal-title">{{ $t('wildlife.legalTitle') }}</text>
      <text class="wl-legal-text">{{ $t('wildlife.legalText') }}</text>
    </view>
    <view class="wl-tabs">
      <view class="wl-tab" :class="{active:tab==='wildlife'}" @click="tab='wildlife';lr()">{{ $t('wildlife.tab.wildlife') }}</view>
      <view class="wl-tab" :class="{active:tab==='pet'}" @click="tab='pet';lr()">{{ $t('wildlife.tab.pet') }}</view>
      <view class="wl-tab" :class="{active:tab==='rescue'}" @click="tab='rescue';lt()">{{ $t('wildlife.tab.rescue') }}</view>
    </view>

    <view v-if="tab!=='rescue'" class="wl-list">
      <view v-for="r in dr" :key="r.id" class="wl-card">
        <view class="wl-card-top"><text class="wl-species">{{r.category==='pet'?'🐱':'🦅'}} {{r.species}}</text><text class="wl-status" :style="{color:r.status==='reported'?'#F59E0B':'#34D277'}">{{ r.status==='reported' ? $t('wildlife.status.reported') : $t('wildlife.status.assigned') }}</text></view>
        <text class="wl-desc">{{r.description}}</text>
        <view v-if="r.photos" class="wl-photos"><image v-for="(p,i) in r.photos.split(',')" :key="i" :src="p" mode="aspectFill" class="wl-photo" @click="pv(p)"></image></view>
        <view class="wl-meta"><text>📍 {{r.location}}</text><text>👤 {{ r.userName || $t('wildlife.volunteer') }}</text></view>
        <view v-if="r.status==='reported'&&r.category==='pet'" class="wl-btn" @click="cr(r)">{{ $t('wildlife.startRescue') }}</view>
        <view v-else-if="r.status==='reported'&&r.category==='wildlife'" class="wl-btn-legal" @click="nc">{{ $t('wildlife.notifyAuthority') }}</view>
      </view>
      <view v-if="dr.length===0" class="wl-empty">{{ $t('wildlife.emptyReports') }}</view>
    </view>

    <view v-if="tab==='rescue'" class="wl-list">
      <view v-for="t in tasks" :key="t.id" class="wl-card">
        <view class="wl-card-top"><text class="wl-species">{{t.species}} · {{t.title}}</text><text class="wl-status" :style="{color:sc(t.status)}">{{sl(t.status)}}</text></view>
        <text class="wl-desc">{{t.description}}</text>
        <view class="wl-meta"><text>📍 {{t.address}}</text><text>👤 {{t.leaderName}}</text><text>{{ $t('wildlife.volunteersCount', { a: t.volunteersResponded, b: t.volunteersNeeded }) }}</text></view>
        <view v-if="t.status==='active'" class="wl-btn" @click="nc">{{ $t('wildlife.joinRescue') }}</view>
      </view>
      <view v-if="tasks.length===0" class="wl-empty">{{ $t('wildlife.emptyTasks') }}</view>
    </view>

    <view class="wl-fab" @click="showReport=true">📝</view>

    <div v-if="showReport" class="modal-overlay" @click.self="showReport=false">
    <div class="modal"><h3>{{ $t('wildlife.reportTitle') }}</h3>
      <label>{{ $t('wildlife.typeLabel') }}</label>
      <!-- #ifdef MP-WEIXIN -->
      <picker mode="selector" class="modal-select" :range="reportCategoryLabels" :value="reportCategoryIndex" @change="onReportCategoryChange">
        <view class="modal-picker-value">{{ reportCategoryLabel }}</view>
      </picker>
      <!-- #endif -->
      <!-- #ifndef MP-WEIXIN -->
      <select v-model="form.category"><option value="pet">{{ $t('wildlife.petOption') }}</option><option value="wildlife">{{ $t('wildlife.wildlifeOption') }}</option></select>
      <!-- #endif -->
      <label>{{ $t('wildlife.speciesLabel') }}</label><input v-model="form.species">
      <label>{{ $t('wildlife.descLabel') }}</label><textarea v-model="form.description"></textarea>
      <view class="wl-gps-row">
        <text class="wl-gps-icon" :class="{ok:gpsDone}">{{gpsDone?'📍':'⏳'}}</text>
        <text class="wl-gps-text">{{ gpsDone ? $t('wildlife.gpsOk', { lat: form.lat.toFixed(4), lng: form.lng.toFixed(4) }) : $t('wildlife.gpsLocating') }}</text>
      </view>
      <label>{{ $t('wildlife.notesLabel') }}</label><textarea v-model="form.notes" :placeholder="$t('wildlife.notesPlaceholder')" style="min-height:60rpx"></textarea>
      <label>{{ $t('wildlife.photosLabel') }}</label>
      <view class="wl-upload-row"><image v-for="(p,i) in form.photos" :key="i" :src="p" class="wl-upload-pv" @click="rp(i)"></image><view class="wl-upload-btn" @click="tp">📷</view></view>
      <text v-if="form.category==='wildlife'" class="wl-legal-text" style="margin-bottom:10rpx;display:block">{{ $t('wildlife.wildlifeWarning') }}</text>
      <div class="modal-actions"><button class="btn btn-g" @click="showReport=false">{{ $t('wildlife.cancel') }}</button><button class="btn btn-p" @click="sub">{{ $t('wildlife.submit') }}</button></div></div></div>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedNavTitle } from '@/utils/nav-title-locale'
import { useUserStore } from '@/stores/user'
import { getLocation } from '@/utils/location'
import { request } from '@/api'
const { t } = useI18n()
useLocalizedNavTitle('nav.wildlife')
const U='/api',s=useUserStore()
const tab=ref<'wildlife'|'pet'|'rescue'>('wildlife'),ar=ref<any[]>([]),tasks=ref<any[]>([])
const showReport=ref(false),gpsDone=ref(false)
const form=ref({category:'pet',species:'',description:'',notes:'',lat:22.517,lng:113.947,photos:[] as string[]})
const formReset=()=>{form.value={category:'pet',species:'',description:'',notes:'',lat:22.517,lng:113.947,photos:[]};gpsDone.value=false}

// Single-column picker state for the mini-program branch; H5 keeps the select + v-model above.
// Raw values are the backend contract; labels are only what the picker displays.
const reportCategoryValues = ['pet', 'wildlife'] as const
type ReportCategory = typeof reportCategoryValues[number]
const reportCategoryLabels = computed(() => [t('wildlife.petOption'), t('wildlife.wildlifeOption')])
const reportCategoryIndex = computed(() => {
  const i = reportCategoryValues.indexOf(form.value.category as ReportCategory)
  return i >= 0 ? i : 0
})
const reportCategoryLabel = computed(() => reportCategoryLabels.value[reportCategoryIndex.value] || form.value.category)
function onReportCategoryChange(e: { detail: { value: number | string } }): void {
  const raw = Math.trunc(Number(e.detail.value))
  const idx = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), reportCategoryValues.length - 1) : 0
  form.value.category = reportCategoryValues[idx]
}

// 打开表单时自动获取 GPS
watch(showReport,async (v)=>{if(!v)return
  gpsDone.value=false
  try{const loc=await getLocation();form.value.lat=loc.lat;form.value.lng=loc.lng;gpsDone.value=true}catch{}
})
const dr=computed(()=>ar.value.filter(r=>r.category===tab.value))
async function lr(){
  try{
    // 动物救援上报 (wildlife_reports)
    const reports=(await fetch(`${U}/wildlife/reports`).then(r=>r.json())).data||[]
    // 动物档案 (stray_animals) — 映射为 category='pet' 合并展示
    let strays:any[]=[]
    try{
      const sa=await fetch(`${U}/animals`).then(r=>r.json())
      strays=(sa.data||[]).map((a:any)=>({
        id:a.id, userId:a.createdBy||'', userName:'',
        category:'pet', species:a.species,
        description:[a.name,a.color,a.size,a.features].filter(Boolean).join(' · '),
        lat:a.lat, lng:a.lng, location:a.location, photos:a.photos||'',
        status:a.status==='stray'?'reported':a.status||'reported',
        createdAt:a.createdAt, _from:'stray',
      }))
    }catch{}
    ar.value=[...reports,...strays]
  }catch{}
}
async function lt(){try{tasks.value=(await fetch(`${U}/wildlife/rescue`).then(r=>r.json())).data||[]}catch(e){}}
function tp(){uni.chooseImage({count:1,sizeType:['compressed'],success:async(res)=>{const p=Array.isArray(res.tempFilePaths)?res.tempFilePaths[0]:res.tempFilePaths;if(!p)return;const fs=uni.getFileSystemManager(),b64=fs.readFileSync(p,'base64'),m=p.endsWith('.png')?'image/png':'image/jpeg';try{const r=await fetch(`${U}/upload`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:`data:${m};base64,${b64}`})}).then(r=>r.json());if(r.code===0)form.value.photos.push(r.data.url)}catch(e){uni.showToast({title:t('wildlife.toastUploadFailed'),icon:'none'})}}})}
function rp(i:number){form.value.photos.splice(i,1)}
function pv(url:string){uni.previewImage({urls:[url]})}
// ★ 安全收敛：`/wildlife/report` 现要求登录，上报人身份由服务端从令牌派生
// ⇒ 不再发送 `userId`/`userName`；且必须走 `request`（裸 fetch 不带 Authorization 会 401）。
async function sub(){
  const f=form.value
  try {
    await request({ url: '/wildlife/report', method: 'POST', data: {
      category:f.category,species:f.species,description:f.description,
      location:f.notes,lat:f.lat,lng:f.lng,photos:f.photos.join(','),
    }})
  } catch (e:any) {
    uni.showToast({title:e?.message||t('wildlife.toastReportFailed'),icon:'none'});return
  }
  uni.showToast({title:t('wildlife.toastReported'),icon:'success'})
  showReport.value=false
  formReset()
  lr()
}
// ★ 安全收敛（扇出审计 F1）：`/wildlife/rescue` 现要求登录，发起人由服务端从令牌派生
// ⇒ 不再发送 `leaderId`/`leaderName`；且必须走 `request`（裸 fetch 不带 token 会 401）。
async function cr(r:any){
  try {
    await request({ url: '/wildlife/rescue', method: 'POST', data: {
      title:t('wildlife.rescueTaskTitle',{species:r.species}),species:r.species,description:r.description,
      address:r.location,lat:r.lat,lng:r.lng,reportId:r.id,
    }})
  } catch (e:any) { uni.showToast({title:e?.message||t('wildlife.toastRescueFailed'),icon:'none'});return }
  lr();lt()
}
async function nc(){uni.showModal({title:t('wildlife.authorityModalTitle'),content:t('wildlife.authorityModalContent'),showCancel:false,confirmText:t('wildlife.authorityModalOk')})}
function sc(s:string){return{pending:'#F59E0B',active:'#34D277',completed:'#8E8E8E'}[s]||'#6B7280'}
function sl(s:string){const map:Record<string,string>={pending:'wildlife.taskStatus.pending',active:'wildlife.taskStatus.active',completed:'wildlife.taskStatus.completed'};const key=map[s];return key?t(key):s}
onMounted(lr)
</script>

<style lang="scss" scoped>
.page-wl{padding-bottom:80rpx}.wl-header{padding:60rpx 40rpx 10rpx;background:linear-gradient(180deg,#E8F5E9,transparent)}.wl-title{font-family:var(--serif);font-size:44rpx;font-weight:900}
.wl-legal{margin:16rpx 40rpx;padding:20rpx;background:#FFF8E0;border:1px solid #FCD34D;border-radius:14rpx}.wl-legal-title{font-size:22rpx;font-weight:700;color:#92400E;display:block}.wl-legal-text{font-size:20rpx;color:#92400E;line-height:1.6;margin-top:6rpx;display:block}
.wl-tabs{display:flex;gap:12rpx;padding:20rpx 40rpx}.wl-tab{padding:14rpx 28rpx;border-radius:32rpx;font-size:24rpx;border:1px solid var(--line);color:var(--ink-mute)}.wl-tab.active{background:var(--ink);color:#fff;border-color:var(--ink)}
.wl-list{padding:0 40rpx;display:flex;flex-direction:column;gap:16rpx}.wl-card{background:#fff;border:1px solid var(--line);border-radius:20rpx;padding:24rpx}
.wl-card-top{display:flex;justify-content:space-between;align-items:center}.wl-species{font-size:28rpx;font-weight:700}.wl-status{font-size:20rpx;font-family:var(--mono)}.wl-desc{font-size:22rpx;color:var(--ink-mute);margin-top:8rpx;display:block}
.wl-photos{display:flex;gap:8rpx;margin-top:10rpx;flex-wrap:wrap}.wl-photo{width:120rpx;height:120rpx;border-radius:12rpx;background:#E5E5E0}
.wl-meta{display:flex;gap:16rpx;margin-top:12rpx;padding-top:12rpx;border-top:1px solid var(--line);font-size:18rpx;color:var(--ink-mute);flex-wrap:wrap}
.wl-btn{padding:12rpx 24rpx;border-radius:20rpx;font-size:22rpx;font-weight:600;background:#D1FAE5;color:#065F46;display:inline-block;margin-top:10rpx}
.wl-btn-legal{padding:12rpx 24rpx;border-radius:20rpx;font-size:22rpx;font-weight:600;background:#FEF3C7;color:#92400E;display:inline-block;margin-top:10rpx}
.wl-fab{position:fixed;bottom:28rpx;right:28rpx;width:52px;height:52px;border-radius:50%;background:#10B981;color:#fff;font-size:24rpx;display:flex;align-items:center;justify-content:center;box-shadow:0 4rpx 16rpx rgba(16,185,129,0.4)}.wl-empty{padding:80rpx;text-align:center;color:var(--ink-mute);font-size:22rpx}
.wl-gps-row{display:flex;align-items:center;gap:8rpx;margin-bottom:14rpx;padding:10rpx 12rpx;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8rpx}
.wl-gps-icon{font-size:16px}.wl-gps-icon.ok{font-size:16px}.wl-gps-text{font-size:12px;color:#166534}
.wl-upload-row{display:flex;gap:8rpx;flex-wrap:wrap;margin-bottom:14rpx}.wl-upload-pv{width:80rpx;height:80rpx;border-radius:10rpx;background:#E5E5E0}.wl-upload-btn{width:80rpx;height:80rpx;border-radius:10rpx;border:1px dashed var(--line);display:flex;align-items:center;justify-content:center;font-size:28rpx;background:#FAFAF7}
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;z-index:100}
.modal{background:#fff;border-radius:16rpx;padding:28rpx;width:90%;max-width:400rpx;max-height:85vh;overflow-y:auto;box-shadow:0 8rpx 40rpx rgba(0,0,0,0.15)}.modal h3{font-size:17px;margin-bottom:16rpx}.modal label{display:block;font-size:12px;color:#8E8E8E;margin-bottom:6rpx}
.modal input,.modal select,.modal textarea{width:100%;padding:10rpx 12rpx;border:1px solid #E5E5E0;border-radius:8rpx;font-size:13px;margin-bottom:14rpx;font-family:inherit}.modal textarea{resize:vertical;min-height:50rpx}.modal-actions{display:flex;gap:10rpx;justify-content:flex-end}
.modal picker,.modal-picker-value{display:block}.modal-picker-value{width:100%;padding:10rpx 12rpx;border:1px solid #E5E5E0;border-radius:8rpx;font-size:13px;margin-bottom:14rpx;font-family:inherit;box-sizing:border-box}
.btn{padding:10rpx 20rpx;border-radius:8rpx;font-size:13px;cursor:pointer;border:none}.btn-p{background:#10B981;color:#fff}.btn-g{background:transparent;color:#8E8E8E}
</style>
