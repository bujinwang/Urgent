<template>
  <view class="page-aed-go">
    <!-- 模式横幅（P0-1）：真实急救 ≠ 演习，必须一眼可辨 -->
    <view v-if="entryMode === 'real'" class="aed-emergency-banner" role="alert">
      <view class="aed-emergency-left">
        <text class="aed-emergency-icon">🚨</text>
        <text class="aed-emergency-text">{{ $t('aed.emergencyBanner') }}</text>
      </view>
      <view class="aed-home-btn aed-home-btn-emergency" @click="goHome">
        <text class="aed-home-icon">🏠</text>
        <text class="aed-home-label">{{ $t('aed.home') }}</text>
      </view>
    </view>
    <!-- 演习 / 探索横幅（tabBar 默认入口，行为保持不变） -->
    <view v-else class="aed-drill-banner">
      <view class="aed-drill-left">
        <text class="aed-drill-icon">⚠️</text>
        <text class="aed-drill-text">{{ $t('aed.drillBanner') }}</text>
      </view>
      <view class="aed-home-btn" @click="goHome">
        <text class="aed-home-icon">🏠</text>
        <text class="aed-home-label">{{ $t('aed.home') }}</text>
      </view>
    </view>

    <!-- 顶部探索状态 -->
    <view class="aed-header">
      <view class="aed-header-top">
        <view class="aed-explorer-badge">
          <text class="aed-explorer-icon">🗺️</text>
          <view>
            <text class="aed-explorer-name">{{ user.profile.name }}</text>
            <text class="aed-explorer-tier">{{ tierLabel }} {{ $t('aed.explorerTier') }}</text>
          </view>
        </view>
        <view class="aed-points-pill">
          <text class="aed-points-star">⭐</text>
          <text class="aed-points-value">{{ user.profile.points.toLocaleString() }}</text>
        </view>
      </view>

      <!-- 探索进度条 -->
      <view class="aed-progress-wrap">
        <view class="aed-progress-bar">
          <view class="aed-progress-fill" :style="{ width: aedStore.discoveryProgress + '%' }" />
          <view class="aed-progress-glow" :style="{ left: aedStore.discoveryProgress + '%' }" />
        </view>
        <text class="aed-progress-text">{{ $t('aed.progress', { discovered: aedStore.discoveredCount, total: aedStore.totalCount }) }}</text>
      </view>
    </view>

    <!-- 地图区域 -->
    <view class="aed-map-area">
      <!-- 真地图（PRD D2/D3）：有 Key 且 SDK 加载成功才渲染；否则/加载失败 → fallback 回落草图 -->
      <MapCanvas
        v-if="showRealMap"
        :devices="aedStore.nearbyAeds"
        @fallback="showRealMap = false"
      />
      <!-- 草地质感地图（无 Key 时的降级图） -->
      <view v-else class="aed-map-grass">
        <view class="aed-map-grid" />
        <!-- 草图坐标是模拟值，必须显式告知，避免被当成精确导航（P0-1） -->
        <text class="aed-sketch-notice">{{ $t('aed.sketchNotice') }}</text>
        <view class="aed-map-user-pin">
          <view class="aed-map-user-avatar">{{ user.profile.avatar }}</view>
          <view class="aed-map-user-pulse" />
        </view>
        <!-- AED Pins -->
        <view
          v-for="aed in aedStore.nearbyAeds"
          :key="aed.id"
          class="aed-map-pokestop"
          :class="{
            discovered: aed.discovered,
            verified: aed.verified,
            maintenance: aed.status === 'maintenance',
            in_use: aed.status === 'in_use',
          }"
          :style="aedPinStyle(aed)"
          @click="showAedDetail(aed)"
        >
          <view class="aed-pin-icon">{{ aed.status === 'maintenance' ? '🔧' : aed.verified ? '⚡' : aed.discovered ? '📍' : '❓' }}</view>
          <view class="aed-pin-ring" />
          <view class="aed-pin-ring-2" />
          <view class="aed-pin-label">{{ aed.distance }}m</view>
        </view>
      </view>

      <!-- 浮动统计 -->
      <view class="aed-map-overlay">
        <view class="aed-radar-label">
          <view class="aed-radar-dot" />
          <text>{{ $t('aed.nearby', { count: aedStore.nearbyAeds.length }) }}</text>
        </view>
      </view>
    </view>

    <!-- 附近雷达 -->
    <view class="aed-radar-section">
      <text class="aed-section-title">{{ $t('aed.radarTitle') }}</text>
      <view class="aed-radar-list">
        <view
          v-for="aed in aedStore.nearbyAeds"
          :key="aed.id"
          class="aed-radar-item"
          @click="showAedDetail(aed)"
        >
          <view class="aed-radar-rank" :style="{ opacity: 1 - (aed.distance / 600) }">
            <text>{{ aed.distance }}m</text>
          </view>
          <view class="aed-radar-icon-wrap" :class="{ found: aed.discovered, verified: aed.verified }">
            <text>{{ aed.status === 'maintenance' ? '🔧' : aed.verified ? '✓' : aed.discovered ? '📍' : '?' }}</text>
          </view>
          <view class="aed-radar-info">
            <text class="aed-radar-name">{{ aed.name }}</text>
            <text class="aed-radar-addr">{{ aed.address }}</text>
          </view>
          <view class="aed-radar-status" :class="aed.status">
            <text>{{ aedStatusLabel(aed.status) }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- AED 快速预览（Bottom Sheet 模拟） -->
    <view v-if="previewAed" class="aed-preview-sheet" @click.self="previewAed = null">
      <view class="aed-preview-card">
        <view class="aed-preview-handle" />
        <view class="aed-preview-photo">
          <image :src="previewAed.photo" mode="aspectFill" class="aed-preview-photo-img" />
          <view class="aed-preview-photo-badge" :class="previewAed.status">{{ aedStatusLabel(previewAed.status) }}</view>
        </view>
        <text class="aed-preview-name">{{ previewAed.name }}</text>
        <text class="aed-preview-addr">{{ previewAed.address }}</text>
        <view class="aed-preview-meta">
          <text>📏 {{ previewAed.distance }}m</text>
          <text>🏢 {{ previewAed.indoor ? previewAed.floor : $t('aed.outdoor') }}</text>
          <text>🕐 {{ previewAed.openHours }}</text>
        </view>
        <view class="aed-preview-actions">
          <view class="aed-preview-btn primary" @click="goDetail(previewAed)">
            <text>{{ $t('aed.viewDetail') }}</text>
            <text class="aed-preview-btn-arrow">→</text>
          </view>
          <view class="aed-preview-btn secondary" @click="quickCheckIn(previewAed)">
            <text>{{ $t('aed.checkIn') }}</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { consumeAedEntryMode } from '@/utils/aed-entry'
import { useAedStore } from '@/stores/aed'
import { useUserStore } from '@/stores/user'
import { i18n } from '@/i18n'
import { useLocalizedNavTitle } from '@/utils/nav-title-locale'
import MapCanvas from '@/pages/aed/MapCanvas.vue'
import { isMapEnabled, isMpWeixin } from '@/utils/map/adapter'
import { aedStatusLabel } from '@/utils/map/status'
import type { AedDevice } from '@/api/aed'

/**
 * 页面文案已**全部抽到 i18n**（`aed.*`）。本文件只保留图钉 emoji 等**不翻译**的字形
 * （emoji 不在 CJK 区间，不会被 `@/__tests__/i18n-scope` 的裸 CJK 守卫误伤）。
 *
 * ⚠️ 本页是**独立 AED 探索地图页**，与 `rescue.aed.*`（SOS 流程内联的 AED 阶段）无关。
 */
const aedStore = useAedStore()
const user = useUserStore()
const previewAed = ref<AedDevice | null>(null)

/**
 * 进入上下文（P0-1）：`real` = 从真实急救流程 `switchTab` 进来，`drill` = 演习，
 * `null` = tabBar 默认探索入口（保持既有演习横幅）。
 * 一次性信箱：`onShow` 消费后立即清空，避免横幅在后续 tab 切换里残留。
 */
const entryMode = ref<'real' | 'drill' | null>(null)
onShow(() => {
  entryMode.value = consumeAedEntryMode()
})

/**
 * 真地图是否启用（PRD D3 降级判定）——按平台分流：
 * - 微信小程序：`isMpWeixin()` ⇒ 恒 true，走 uni-app 原生 `<map>`，**免 Key、免 SDK**。
 * - H5 / 其他：`isMapEnabled()` 同步读取 `VITE_TMAP_KEY`；无 Key ⇒ false ⇒ 渲染草图降级图，
 *   绝不白屏 / 阻塞。SDK 加载失败 / 超时 / 实例化异常时 `MapCanvas` 也会 emit('fallback')。
 *
 * ⚠️ 平台分支**只**放在 `.vue` 模板条件编译里；此处用的是显式模块
 * `@/utils/map/platform` 导出的 `isMpWeixin()`（经 adapter 转出）：构建期常量
 * `process.env.UNI_PLATFORM` → `uniPlatform` → wx + 无 DOM，全程 try/catch；
 * 测试宿主恒判 false ⇒ H5 语义可测，且**绝不复用** `src/utils/platform.ts` 的
 * `isWechatMP`（它在 vitest 下恒 true，会让草图 `v-else` 消失、草图探针必红）。
 * 也绝不写条件编译指令做逻辑分支（这类注释在单测里不生效，两个分支会同时执行）；
 * 注释里刻意不写出指令字面量（uni 预处理器指令正则非行首锚定，会被误当真实指令）。
 */
const showRealMap = ref(isMpWeixin() || isMapEnabled())

// --- i18n ---
/**
 * 全局组合式 i18n 实例（收窄为组合式形态以便在 `computed` / 函数体内安全取值）。
 * ⚠️ `t` 只能在 `computed` / 函数体里调用：顶层取值会**冻结语言**（切 en-US 后仍显示中文）。
 */
const i18nGlobal = i18n.global as unknown as {
  locale: { value: string }
  t: (key: string, named?: Record<string, unknown>) => string
}
function t(key: string, named?: Record<string, unknown>): string {
  return i18nGlobal.t(key, named)
}

// 原生导航栏标题随语言切换（P1b）。本页是**标准**导航栏；
// `rescue` / `guide` / `aed/detail` 是 `navigationStyle:'custom'`（自绘标题栏）⇒ 不需要这句。
useLocalizedNavTitle('nav.aedIndex')

/** 等级名（本地渲染；未在表内的 tier 渲染空串，与原 `tierLabel` 行为一致）。 */
const tierLabel = computed<string>(() => {
  const labels: Record<string, string> = {
    gold: t('aed.tier.gold'),
    silver: t('aed.tier.silver'),
    bronze: t('aed.tier.bronze'),
    diamond: t('aed.tier.diamond'),
  }
  return labels[user.profile.tier] || ''
})

/**
 * AED 状态标签 —— 改用唯一权威映射 `aedStatusLabel`（PRD D5）。
 * 旧 `statusLabel` 只特判 available，导致 `in_use` 渲染成"维护中"（PRD §1.2 bug）；
 * 现三值封闭映射，随语言切换。
 */

/** 计算 AED Pin 在地图上的位置（基于简单坐标系模拟） */
const pinMap = new Map<string, { x: number; y: number }>([
  ['aed_001', { x: 30, y: 28 }],
  ['aed_002', { x: 62, y: 22 }],
  ['aed_003', { x: 22, y: 68 }],
  ['aed_004', { x: 75, y: 72 }],
  ['aed_005', { x: 15, y: 42 }],
  ['aed_006', { x: 55, y: 58 }],
  ['aed_007', { x: 40, y: 15 }],
  ['aed_008', { x: 85, y: 40 }],
])

function aedPinStyle(aed: AedDevice) {
  const pos = pinMap.get(aed.id) || { x: 50, y: 50 }
  return { left: pos.x + '%', top: pos.y + '%' }
}

function showAedDetail(aed: AedDevice) {
  aedStore.discoverAed(aed.id)
  previewAed.value = aed
}

function goDetail(aed: AedDevice) {
  previewAed.value = null
  uni.navigateTo({ url: `/pages/aed/detail?id=${aed.id}` })
}

function quickCheckIn(aed: AedDevice) {
  previewAed.value = null
  uni.navigateTo({ url: `/pages/aed/detail?id=${aed.id}&action=checkin` })
}

function goHome() {
  uni.switchTab({ url: '/pages/home/index' })
}
</script>

<style lang="scss" scoped>
.page-aed-go {
  background: linear-gradient(180deg, #0D2818 0%, #0A1F14 100%);
  min-height: 100vh;
  padding-bottom: 40rpx;
}

/* 真实急救横幅（P0-1）：深红实底 + 白字，与琥珀色演习横幅明确区分 */
.aed-emergency-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 16rpx 32rpx;
  background: linear-gradient(135deg, #8B2A1F 0%, #C0392B 100%);
  border-bottom: 2px solid #FF6B5B;
  box-shadow: 0 8rpx 24rpx rgba(192, 57, 43, 0.35);
}
.aed-emergency-left { display: flex; align-items: center; gap: 12rpx; min-width: 0; }
.aed-emergency-icon { font-size: 32rpx; flex-shrink: 0; }
.aed-emergency-text {
  font-size: 24rpx;
  color: #FFFFFF;
  font-weight: 800;
  line-height: 1.35;
  letter-spacing: 0.5rpx;
}

/* 演习横幅 */
.aed-drill-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14rpx 32rpx;
  background: rgba(245, 158, 11, 0.1);
  border-bottom: 1px solid rgba(245, 158, 11, 0.15);
}
.aed-drill-left { display: flex; align-items: center; gap: 10rpx; }
.aed-drill-icon { font-size: 24rpx; }
.aed-drill-text { font-size: 20rpx; color: #F59E0B; font-weight: 600; }
.aed-home-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  min-width: 88rpx;
  min-height: 88rpx; /* P1-4：44px 热区 */
  padding: 0 20rpx;
  border-radius: 20rpx;
  background: rgba(192, 57, 43, 0.12);
  flex-shrink: 0;
}
.aed-home-btn-emergency {
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.45);
}
.aed-home-icon { font-size: 22rpx; }
.aed-home-label { font-size: 20rpx; color: var(--rescue-red); font-weight: 600; }
.aed-home-btn-emergency .aed-home-label { color: #FFFFFF; }

/* ============ 顶部探索状态 ============ */
.aed-header {
  padding: 24rpx 32rpx 0;
}
.aed-header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}
.aed-explorer-badge {
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.aed-explorer-icon {
  font-size: 40rpx;
}
.aed-explorer-name {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: #fff;
  font-family: var(--serif);
}
.aed-explorer-tier {
  display: block;
  font-size: 20rpx;
  color: #F59E0B;
  font-family: var(--mono);
  letter-spacing: 2rpx;
}
.aed-points-pill {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(245, 158, 11, 0.15);
  border: 1px solid rgba(245, 158, 11, 0.3);
  padding: 10rpx 20rpx;
  border-radius: 40rpx;
}
.aed-points-star {
  font-size: 24rpx;
}
.aed-points-value {
  font-family: var(--mono);
  font-weight: 700;
  font-size: 24rpx;
  color: #F59E0B;
}

/* 进度条 */
.aed-progress-wrap {
  position: relative;
}
.aed-progress-bar {
  height: 12rpx;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 6rpx;
  overflow: visible;
  position: relative;
}
.aed-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #34D277, #1F8A5B);
  border-radius: 6rpx;
  transition: width 0.6s ease;
}
.aed-progress-glow {
  position: absolute;
  top: -4rpx;
  width: 20rpx;
  height: 20rpx;
  background: #34D277;
  border-radius: 50%;
  box-shadow: 0 0 16rpx rgba(52, 210, 119, 0.6);
  transform: translateX(-50%);
  transition: left 0.6s ease;
}
.aed-progress-text {
  font-family: var(--mono);
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.5);
  margin-top: 8rpx;
  display: block;
  text-align: right;
}

/* ============ 地图区域 ============ */
.aed-map-area {
  margin: 20rpx 32rpx 0;
  height: 520rpx;
  border-radius: 36rpx;
  overflow: hidden;
  position: relative;
  border: 2px solid rgba(52, 210, 119, 0.15);
}
.aed-map-grass {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, #1B4D2E 0%, #0F301A 50%, #1A3F24 100%);
  position: relative;
}
.aed-map-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
  background-size: 60rpx 60rpx;
}
/* 草图坐标警示（仅降级图显示）：置顶居中、不遮挡图钉点击 */
.aed-sketch-notice {
  position: absolute;
  top: 16rpx;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  max-width: 90%;
  padding: 8rpx 20rpx;
  border-radius: 16rpx;
  background: rgba(0, 0, 0, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #FFFFFF;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.4;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
}

/* 用户位置 */
.aed-map-user-pin {
  position: absolute;
  left: 48%;
  top: 55%;
  transform: translate(-50%, -50%);
  z-index: 10;
}
.aed-map-user-avatar {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, #4A90E2, #2563EB);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--serif);
  font-weight: 700;
  font-size: 28rpx;
  border: 4rpx solid #fff;
  box-shadow: 0 8rpx 24rpx rgba(74, 144, 226, 0.5);
  position: relative;
  z-index: 2;
}
.aed-map-user-pulse {
  position: absolute;
  inset: -16rpx;
  border-radius: 50%;
  border: 2px solid rgba(74, 144, 226, 0.3);
  animation: userPulse 2s ease-out infinite;
}

/* AED Pin — PokéStop 风格 */
.aed-map-pokestop {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6rpx;
}
/* P1-4：视觉图钉 36px，热区外扩到 ≥44px（点击仍由父级 handler 统一处理） */
.aed-map-pokestop::after {
  content: '';
  position: absolute;
  inset: -22rpx;
  z-index: 3;
  border-radius: 50%;
}
.aed-pin-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  border: 2px solid rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 30rpx;
  position: relative;
  z-index: 2;
  backdrop-filter: blur(8rpx);
}
.aed-map-pokestop.discovered .aed-pin-icon {
  background: rgba(245, 158, 11, 0.2);
  border-color: rgba(245, 158, 11, 0.4);
}
.aed-map-pokestop.verified .aed-pin-icon {
  background: rgba(52, 210, 119, 0.2);
  border-color: rgba(52, 210, 119, 0.4);
}
.aed-map-pokestop.maintenance .aed-pin-icon {
  background: rgba(255, 107, 91, 0.2);
  border-color: rgba(255, 107, 91, 0.4);
}
.aed-map-pokestop.in_use .aed-pin-icon {
  background: rgba(245, 158, 11, 0.2);
  border-color: rgba(245, 158, 11, 0.4);
}
.aed-map-pokestop.in_use .aed-pin-ring {
  border-color: rgba(245, 158, 11, 0.4);
}
.aed-map-pokestop.in_use .aed-pin-ring-2 {
  border-color: rgba(245, 158, 11, 0.2);
}
.aed-pin-ring {
  position: absolute;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.2);
  animation: pinPulse 2s ease-out infinite;
}
.aed-pin-ring-2 {
  position: absolute;
  width: 120rpx;
  height: 120rpx;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.1);
  animation: pinPulse 2s ease-out infinite 0.7s;
}
.aed-map-pokestop.verified .aed-pin-ring {
  border-color: rgba(52, 210, 119, 0.4);
}
.aed-map-pokestop.verified .aed-pin-ring-2 {
  border-color: rgba(52, 210, 119, 0.2);
}
.aed-pin-label {
  font-family: var(--mono);
  font-size: 18rpx;
  color: rgba(255, 255, 255, 0.7);
  background: rgba(0, 0, 0, 0.4);
  padding: 4rpx 12rpx;
  border-radius: 16rpx;
}

/* 地图浮层 */
.aed-map-overlay {
  position: absolute;
  bottom: 16rpx;
  left: 16rpx;
  right: 16rpx;
  display: flex;
  justify-content: space-between;
}
.aed-radar-label {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(12rpx);
  padding: 10rpx 20rpx;
  border-radius: 20rpx;
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.8);
  font-family: var(--mono);
}
.aed-radar-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #34D277;
  animation: blink 1.2s infinite;
}

/* ============ 附近雷达 ============ */
.aed-radar-section {
  padding: 32rpx 32rpx 0;
}
.aed-section-title {
  font-family: var(--serif);
  font-size: 30rpx;
  font-weight: 700;
  color: #fff;
  display: block;
  margin-bottom: 20rpx;
}
.aed-radar-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.aed-radar-item {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-height: 88rpx; /* P1-4：44px 热区 */
  padding: 20rpx 24rpx;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 24rpx;
}
.aed-radar-rank {
  width: 80rpx;
  font-family: var(--mono);
  font-size: 22rpx;
  font-weight: 700;
  color: #34D277;
  text-align: right;
  flex-shrink: 0;
}
.aed-radar-icon-wrap {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  flex-shrink: 0;
  &.found { background: rgba(245, 158, 11, 0.15); }
  &.verified { background: rgba(52, 210, 119, 0.15); }
}
.aed-radar-info {
  flex: 1;
  min-width: 0;
}
.aed-radar-name {
  font-size: 26rpx;
  font-weight: 600;
  color: #fff;
  display: block;
  margin-bottom: 4rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aed-radar-addr {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
}
.aed-radar-status {
  padding: 6rpx 16rpx;
  border-radius: 16rpx;
  font-size: 20rpx;
  font-family: var(--mono);
  font-weight: 600;
  flex-shrink: 0;
  &.available { background: rgba(52, 210, 119, 0.15); color: #34D277; }
  &.in_use { background: rgba(245, 158, 11, 0.15); color: #F59E0B; }
  &.maintenance { background: rgba(255, 107, 91, 0.15); color: #FF6B5B; }
}

/* ============ 预览卡片 (Bottom Sheet) ============ */
.aed-preview-sheet {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(8rpx);
  z-index: 9999;
  display: flex;
  align-items: flex-end;
  padding-bottom: 100rpx;
}
.aed-preview-card {
  width: 100%;
  max-height: 70vh;
  overflow-y: auto;
  background: linear-gradient(180deg, #1A3F24 0%, #0F2A18 100%);
  border-radius: 40rpx 40rpx 0 0;
  padding: 0 32rpx 32rpx;
  border-top: 2px solid rgba(52, 210, 119, 0.2);
  animation: slideUp 0.28s ease;
}
.aed-preview-handle {
  width: 56rpx;
  height: 6rpx;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 3rpx;
  margin: 16rpx auto 24rpx;
}
.aed-preview-photo {
  position: relative;
  border-radius: 20rpx;
  overflow: hidden;
  height: 200rpx;
  margin-bottom: 16rpx;
}
.aed-preview-photo-img {
  width: 100%;
  height: 100%;
}
.aed-preview-photo-badge {
  position: absolute;
  top: 16rpx;
  right: 16rpx;
  padding: 8rpx 20rpx;
  border-radius: 20rpx;
  font-family: var(--mono);
  font-size: 20rpx;
  font-weight: 700;
  &.available { background: rgba(52, 210, 119, 0.9); color: #1A1A1A; }
  &.in_use { background: rgba(245, 158, 11, 0.9); color: #1A1A1A; }
  &.maintenance { background: rgba(255, 107, 91, 0.9); color: #1A1A1A; }
}
.aed-preview-name {
  font-family: var(--serif);
  font-size: 34rpx;
  font-weight: 900;
  color: #fff;
  display: block;
  margin-bottom: 8rpx;
}
.aed-preview-addr {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.5);
  display: block;
  margin-bottom: 16rpx;
}
.aed-preview-meta {
  display: flex;
  gap: 24rpx;
  margin-bottom: 24rpx;
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.45);
  font-family: var(--mono);
}
.aed-preview-actions {
  display: flex;
  gap: 16rpx;
}
.aed-preview-btn {
  flex: 1;
  min-height: 88rpx; /* P1-4：44px 热区 */
  padding: 24rpx;
  border-radius: 24rpx;
  font-size: 26rpx;
  font-weight: 700;
  text-align: center;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  &.primary {
    /* P2-3：原 #34D277→#1F8A5B 上白字仅 1.98:1，加深底色后白字 ≥6.5:1 */
    background: linear-gradient(135deg, var(--ds-success), #0F4D33);
    color: #fff;
  }
  &.secondary {
    background: rgba(245, 158, 11, 0.2);
    border: 1px solid rgba(245, 158, 11, 0.3);
    color: #F59E0B;
  }
}
.aed-preview-btn-arrow {
  font-size: 28rpx;
}

/* ============ 动画 ============ */
@keyframes pinPulse {
  0% { transform: scale(0.6); opacity: 0.8; }
  100% { transform: scale(1.5); opacity: 0; }
}
@keyframes userPulse {
  0% { transform: scale(0.8); opacity: 0.6; }
  100% { transform: scale(1.8); opacity: 0; }
}
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
@keyframes slideUp {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
</style>
