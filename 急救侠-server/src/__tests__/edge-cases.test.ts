import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, clearAll, userToken } from './setup'

describe('Edge Cases', () => {
  beforeEach(() => { seedTestData() })

  // ---- Auth ----
  describe('Auth edge cases', () => {
    it('returns error for empty body', async () => {
      const res = await request(server)
        .post('/api/auth/wechat-login')
        .send('')
      expect(res.status).toBe(200)
      expect(res.body.code).toBe(-1)
    })

    it('returns 401 for me without header', async () => {
      const res = await request(server).get('/api/auth/me')
      expect(res.status).toBe(401)
    })

    it('returns 401 for me with empty token', async () => {
      const res = await request(server)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer ')
      expect(res.status).toBe(401)
    })
  })

  // ---- User ----
  describe('User edge cases', () => {
    it('returns error when no user in DB', async () => {
      clearAll()
      const res = await request(server).get('/api/user/profile')
      expect(res.body.code).toBe(-1)
    })

    it('returns error for negative points', async () => {
      const res = await request(server)
        .post('/api/user/points')
        .set('Authorization', `Bearer ${userToken()}`)
        .send({ amount: -100, reason: 'test' })
      expect(res.status).toBe(200)
    })

    it('stats returns error when empty', async () => {
      clearAll()
      const res = await request(server).get('/api/user/stats')
      expect(res.body.code).toBe(-1)
    })
  })

  // ---- Task ----
  describe('Task edge cases', () => {
    it('returns null for active when no tasks exist', async () => {
      clearAll()
      const res = await request(server).get('/api/task/active')
      expect(res.body.data).toBeNull()
    })

    it('accept non-existent task', async () => {
      const res = await request(server)
        .post('/api/task/accept')
        .send({ taskId: 'nonexistent' })
      expect(res.status).toBe(200)
    })

    it('complete non-existent task', async () => {
      const res = await request(server)
        .post('/api/task/complete')
        .send({ taskId: 'nonexistent' })
      expect(res.status).toBe(200)
    })
  })

  // ---- AED ----
  describe('AED edge cases', () => {
    it('nearby returns empty when no AEDs', async () => {
      clearAll()
      const res = await request(server).get('/api/aed/nearby')
      expect(res.body.data).toEqual([])
    })

    it('detail returns error for non-existent', async () => {
      const res = await request(server).get('/api/aed/zzz')
      expect(res.body.code).toBe(-1)
    })
  })

  // ---- News ----
  describe('News edge cases', () => {
    it('list returns empty when no news', async () => {
      clearAll()
      const res = await request(server).get('/api/news/list')
      expect(res.body.data).toEqual([])
    })

    it('category returns empty when no match', async () => {
      clearAll()
      const res = await request(server).get('/api/news/category/nonexistent')
      expect(res.body.data).toEqual([])
    })

    it('detail returns error for non-existent', async () => {
      const res = await request(server).get('/api/news/zzz')
      expect(res.body.code).toBe(-1)
    })
  })

  // ---- Learn ----
  describe('Learn edge cases', () => {
    it('courses returns empty when none exist', async () => {
      clearAll()
      const res = await request(server).get('/api/learn/courses')
      expect(res.body.data).toEqual([])
    })

    // ★ 安全收敛：该端点现要求登录 ⇒ 边界用例必须带令牌。
    const auth = () => ({ Authorization: `Bearer ${userToken()}` })

    it('progress for non-existent course', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .set(auth())
        .send({ courseId: 'zzz', progress: 0.5 })
      expect(res.status).toBe(200)
    })

    it('progress with missing progress ⇒ 参数不完整（不再静默写 NaN）', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .set(auth())
        .send({ courseId: 'course_001' })
      expect(res.status).toBe(200)
      expect(res.body.code).toBe(-1)
    })

    it('匿名 ⇒ 401', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .send({ courseId: 'course_001', progress: 0.5 })
      expect(res.status).toBe(401)
    })
  })

  // ---- Cases ----
  describe('Cases edge cases', () => {
    it('list returns empty when none', async () => {
      clearAll()
      const res = await request(server).get('/api/cases/list')
      expect(res.body.data).toEqual([])
    })

    it('detail returns error for non-existent', async () => {
      const res = await request(server).get('/api/cases/zzz')
      expect(res.body.code).toBe(-1)
    })
  })

  // ---- Records ----
  describe('Records edge cases', () => {
    it('list returns empty when none', async () => {
      clearAll()
      const res = await request(server).get('/api/records/list')
      expect(res.body.data).toEqual([])
    })
  })

  // ---- Atlas ----
  describe('Atlas edge cases', () => {
    it('cards returns empty when none', async () => {
      clearAll()
      const res = await request(server).get('/api/atlas/cards')
      expect(res.body.data).toEqual([])
    })
  })

  // ---- Volunteer ----
  describe('Volunteer edge cases', () => {
    it('rankings returns empty when none', async () => {
      clearAll()
      const res = await request(server).get('/api/volunteer/rankings')
      expect(res.body.data).toEqual([])
    })
  })

  // ---- Media Alert ----
  describe('Media Alert edge cases', () => {
    it('upload with empty body', async () => {
      const res = await request(server)
        .post('/api/media-alert/upload')
        .send({})
      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('success')
    })

    it('status for any uploadId works', async () => {
      const res = await request(server).get('/api/media-alert/status/random_id')
      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('success')
    })
  })

  // ---- Push auth edge cases ----
  describe('Push edge cases', () => {
    it('register without body still requires auth', async () => {
      const res = await request(server)
        .post('/api/push/register')
      expect(res.status).toBe(401)
    })

    it('send without body still requires auth', async () => {
      const res = await request(server)
        .post('/api/push/send')
      expect(res.status).toBe(401)
    })

    it('register with invalid token', async () => {
      const res = await request(server)
        .post('/api/push/register')
        .set('Authorization', 'Bearer invalid_token_here')
        .send({ templateId: 'test', accepted: true })
      expect(res.status).toBe(401)
    })
  })

  // ---- Malformed requests ----
  describe('Malformed requests', () => {
    it('non-JSON body is handled', async () => {
      const res = await request(server)
        .post('/api/auth/wechat-login')
        .set('Content-Type', 'application/json')
        .send('not json')
      // Express json parser will fail, but should not crash
      expect(res.status).toBe(400)
    })
  })
})
