import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'

describe('User Routes', () => {
  beforeEach(() => { seedTestData() })

  describe('GET /api/user/profile', () => {
    it('returns user profile', async () => {
      const res = await request(server).get('/api/user/profile')
      expect(res.status).toBe(200)
      expect(res.body.code).toBe(0)
      expect(res.body.data.name).toBe('陆远')
      expect(res.body.data.tier).toBe('gold')
      expect(res.body.data.points).toBe(2340)
    })
  })

  describe('GET /api/user/stats', () => {
    it('returns platform stats', async () => {
      const res = await request(server).get('/api/user/stats')
      expect(res.status).toBe(200)
      expect(res.body.data.certifiedRescuers).toBe(12847)
      expect(res.body.data.networkedAeds).toBe(3256)
      expect(res.body.data.monthlyRescues).toBe(89)
    })
  })

  // ★ 2026-12-01：该端点会改分数，`amount` 又取自 body ⇒ 已收紧为平台管理员专用。
  describe('POST /api/user/points', () => {
    const asAdmin = () => {
      db.prepare('UPDATE users SET is_platform_admin = 1 WHERE id = ?').run('user_001')
      return `Bearer ${userToken()}`
    }

    it('普通用户 ⇒ 403（防自铸分数）', async () => {
      const res = await request(server)
        .post('/api/user/points')
        .set('Authorization', `Bearer ${userToken()}`)
        .send({ amount: 999999, reason: '自铸' })
      expect(res.status).toBe(403)
    })

    it('awards points and updates tier', async () => {
      const res = await request(server)
        .post('/api/user/points')
        .set('Authorization', asAdmin())
        .send({ amount: 200, reason: '测试奖励' })
      expect(res.status).toBe(200)
      expect(res.body.data.points).toBe(2540)
      expect(res.body.data.tier).toBe('gold')
    })

    it('upgrades tier when threshold reached', async () => {
      const res = await request(server)
        .post('/api/user/points')
        .set('Authorization', asAdmin())
        .send({ amount: 3000, reason: '大量奖励' })
      expect(res.body.data.points).toBe(5340)
      expect(res.body.data.tier).toBe('diamond')
    })
  })
})
