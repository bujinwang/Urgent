/**
 * AED 地图「进入上下文」传递（P0-1，UI/UX 评审 2026-12-02）
 *
 * 背景：`pages/aed/index` 是 tabBar 页，跨页只能 `uni.switchTab`，**不支持 URL 查询参数**
 * （`switchTab` 的 `url` 不能带 query）。而急救流程需要告诉 AED 页：
 * 「你是从**真实急救**进来的，不是从首页探索进来的」。
 *
 * 因此用**模块级一次性信箱**（不落盘、不跨进程）：
 * - 急救页在 `goAedFlow()` 里 `setAedEntryMode('real' | 'drill')` 再 `switchTab`；
 * - AED 页 `onShow` 里 `consumeAedEntryMode()` 取走并**立即清空**。
 *
 * 「一次性」是关键：用户随后从 tabBar 再次进入 AED 页时应回到默认（探索/演习）态，
 * 而不是永远沿用上一次急救的 `real` —— 否则真实横幅会长期误导。
 *
 * 为什么不用 `uni.setStorageSync`：存储是持久的，tabBar 切换不会清除它，
 * 会导致「一次真实急救后，AED tab 永久显示真实急救横幅」。
 */

export type AedEntryMode = 'real' | 'drill'

let pending: AedEntryMode | null = null

/** 急救页调用：声明本次进入 AED 页的上下文。 */
export function setAedEntryMode(mode: AedEntryMode): void {
  pending = mode
}

/** AED 页 `onShow` 调用：取走上下文并清空（只生效一次）。 */
export function consumeAedEntryMode(): AedEntryMode | null {
  const mode = pending
  pending = null
  return mode
}

/** 仅供测试重置。 */
export function resetAedEntryModeForTest(): void {
  pending = null
}
