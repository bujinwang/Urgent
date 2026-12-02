import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import {
  setAedEntryMode,
  consumeAedEntryMode,
  resetAedEntryModeForTest,
} from '@/utils/aed-entry'

/**
 * P0-1 接线守卫（UI/UX 评审 2026-12-02）
 *
 * 缺陷：真实急救流程 `goAedFlow()` 只是 `switchTab` 到 AED 地图，不传上下文；
 * 而 AED 页**无条件**渲染「演习模式」横幅 ⇒ 真实急救中显示演习，可能延误取用。
 *
 * `utils/aed-entry.test.ts` 只证明信箱本身正确；**证明不了两端是否真的接上**。
 * 本文件从界面走真实调用点：
 *  - 急救页点击 `.aed-action` ⇒ 信箱写入 real/drill
 *  - AED 页挂载时 onShow 消费 ⇒ 真实态渲染 `.aed-emergency-banner`、不渲染 `.aed-drill-banner`
 *
 * 突变预期（这两条任一被删 ⇒ 本文件红）：
 *  - 删掉 `goAedFlow()` 里的 `setAedEntryMode(...)` ⇒ 第一条红
 *  - 删掉 AED 页 `onShow` 的 `consumeAedEntryMode()` ⇒ 第二/三条红
 */

describe('P0-1 接线：急救页 → AED 地图的模式上下文', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetAedEntryModeForTest()
    vi.mocked(uni.switchTab).mockClear()
  })

  async function mountRescueAtStep4() {
    const page = await import('@/pages/rescue/index.vue')
    const wrapper = mount(page.default)
    // 直达按压步（该步渲染 AED 入口 `.aed-action`；不驱动完整计时链）
    ;(wrapper.vm as unknown as { stage: string }).stage = 'cpr'
    ;(wrapper.vm as unknown as { cprStep: number }).cprStep = 4
    await nextTick()
    return wrapper
  }

  it('★ 真实急救：点击 AED 入口 ⇒ 写入 real 并 switchTab', async () => {
    const wrapper = await mountRescueAtStep4()
    await wrapper.find('.aed-action').trigger('click')

    expect(consumeAedEntryMode()).toBe('real')
    expect(uni.switchTab).toHaveBeenCalledWith({ url: '/pages/aed/index' })
    wrapper.unmount()
  })

  it('★ 演习模式：点击 AED 入口 ⇒ 写入 drill（不得写成 real）', async () => {
    vi.mocked(getCurrentPages).mockReturnValueOnce([
      { options: { mode: 'drill' }, route: 'pages/rescue/index' },
    ] as unknown as ReturnType<typeof getCurrentPages>)

    const wrapper = await mountRescueAtStep4()
    await wrapper.find('.aed-action').trigger('click')

    expect(consumeAedEntryMode()).toBe('drill')
    wrapper.unmount()
  })
})

describe('P0-1 接线：AED 地图按上下文渲染横幅', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetAedEntryModeForTest()
  })

  async function mountAed() {
    const page = await import('@/pages/aed/index.vue')
    const wrapper = mount(page.default)
    // setup.ts 把 `onShow` mock 为立即执行 ⇒ 消费发生在挂载期
    await nextTick()
    return wrapper
  }

  it('★ 从真实急救进入 ⇒ 真实横幅，且**不出现**演习横幅', async () => {
    setAedEntryMode('real')
    const wrapper = await mountAed()
    expect(wrapper.find('.aed-emergency-banner').exists()).toBe(true)
    expect(wrapper.find('.aed-drill-banner').exists()).toBe(false)
    wrapper.unmount()
  })

  it('★ 从演习进入 ⇒ 演习横幅，不出现真实横幅', async () => {
    setAedEntryMode('drill')
    const wrapper = await mountAed()
    expect(wrapper.find('.aed-drill-banner').exists()).toBe(true)
    expect(wrapper.find('.aed-emergency-banner').exists()).toBe(false)
    wrapper.unmount()
  })

  it('★ tabBar 默认进入（无上下文）⇒ 保持既有演习/探索横幅', async () => {
    const wrapper = await mountAed()
    expect(wrapper.find('.aed-drill-banner').exists()).toBe(true)
    expect(wrapper.find('.aed-emergency-banner').exists()).toBe(false)
    wrapper.unmount()
  })

  it('★ 一次性：消费后再次挂载回到默认态（真实横幅不残留）', async () => {
    setAedEntryMode('real')
    const first = await mountAed()
    expect(first.find('.aed-emergency-banner').exists()).toBe(true)
    first.unmount()

    const second = await mountAed()
    expect(second.find('.aed-emergency-banner').exists()).toBe(false)
    expect(second.find('.aed-drill-banner').exists()).toBe(true)
    second.unmount()
  })
})
