import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken } from './setup'

describe('Learn Routes', () => {
  beforeEach(() => { seedTestData() })

  describe('GET /api/learn/courses', () => {
    it('returns course list', async () => {
      const res = await request(server).get('/api/learn/courses')
      expect(res.status).toBe(200)
      expect(res.body.data.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('POST /api/learn/progress', () => {
    // ★ 安全收敛：该端点现要求登录（此前匿名可改全局课程进度）。
    const auth = () => `Bearer ${userToken()}`

    it('匿名 ⇒ 401', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .send({ courseId: 'course_001', progress: 0.8 })
      expect(res.status).toBe(401)
    })

    it('updates course progress', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .set('Authorization', auth())
        .send({ courseId: 'course_001', progress: 0.8 })
      expect(res.status).toBe(200)
      expect(res.body.code).toBe(0)
      expect(res.body.data.progress).toBe(0.8)
    })

    it('marks course completed when progress >= 1', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .set('Authorization', auth())
        .send({ courseId: 'course_001', progress: 1.0 })
      expect(res.body.data.completed).toBe(true)
    })

    it('progress 被钳制到 [0,1]（防越界写入）', async () => {
      const res = await request(server)
        .post('/api/learn/progress')
        .set('Authorization', auth())
        .send({ courseId: 'course_001', progress: 99 })
      expect(res.body.data.progress).toBe(1)
    })
  })
})
