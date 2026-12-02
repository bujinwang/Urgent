/**
 * AED 入口上下文契约（P0-1 的承重件）
 *
 * 为什么单独锁这个：
 * - 急救页 → AED 地图只能 `uni.switchTab`（tabBar 页不支持 URL query），上下文靠这个模块信箱传递；
 * - 若 `consumeAedEntryMode()` 不清空，真实急救横幅会在后续所有 tab 切换里**永久残留**，
 *   反向误导（把正常探索当成真实急救）；
 * - 若 `setAedEntryMode` 被误写成持久存储，同样会残留。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  setAedEntryMode,
  consumeAedEntryMode,
  resetAedEntryModeForTest,
} from '@/utils/aed-entry'

describe('aed-entry：一次性上下文信箱', () => {
  beforeEach(() => resetAedEntryModeForTest())

  it('未设置时消费为 null（tabBar 直接进入 = 默认探索态）', () => {
    expect(consumeAedEntryMode()).toBeNull()
  })

  it('set("real") 后消费得到 real', () => {
    setAedEntryMode('real')
    expect(consumeAedEntryMode()).toBe('real')
  })

  it('set("drill") 后消费得到 drill', () => {
    setAedEntryMode('drill')
    expect(consumeAedEntryMode()).toBe('drill')
  })

  it('★ 只生效一次：消费后立即清空（否则真实横幅会永久残留）', () => {
    setAedEntryMode('real')
    expect(consumeAedEntryMode()).toBe('real')
    expect(consumeAedEntryMode()).toBeNull()
  })

  it('后写覆盖先写（以最近一次进入为准）', () => {
    setAedEntryMode('drill')
    setAedEntryMode('real')
    expect(consumeAedEntryMode()).toBe('real')
  })
})
