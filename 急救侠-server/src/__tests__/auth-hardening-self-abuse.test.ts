/**
 * 「自作用但可刷」类端点的收敛守卫（2026-12-01）。
 *
 * 与前面几轮的区别：这些端点的**身份是对的**（取自令牌），问题在于「能无限重复」——
 * 登录用户可自我放大分数/里程/内容量，污染排行榜与等级。
 *
 * | 端点 | 问题 | 修法 |
 * |---|---|---|
 * | `POST /user/points` | `amount` 取自 body ⇒ 自铸任意分（实测 999999 直升钻石） | 平台管理员专用 |
 * | `POST /trail/experience` | 里程客户端自报且可无限累加（3×100km ⇒ 300km） | 平台管理员专用 |
 * | `PUT /drill/events/:id/complete` | 自建自结（0 参与者）也能拿 50 分 | 需≥1 名非组织者参与者 |
 * | `PUT /trail/events/:id/complete` | 同样（+30/次） | 同上 |
 * | `POST /aed/:id/checkins` | 可无限重复打卡（20 次 20 行） | 同人同 AED 每天一次 |
 * | `POST /animals/:id/care|health` | 无上限追加 | 同人同动物每天 ≤10 |
 * | `POST /video/:id/comment` / `replay/:id/comment` | 无上限 | 同人同内容每天 ≤20 |
 *
 * ⚠️ 突变：把任一限制去掉 ⇒ 对应用例变红。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db, makeAdmin } from './setup'

const A = 'u_attacker'
const tk = (id = A) => `Bearer ${userToken(id)}`
const num = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { v: number } | undefined)?.v ?? 0
const cnt = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { c: number } | undefined)?.c ?? 0

beforeEach(() => {
  seedTestData()
  db.prepare("INSERT INTO users (id,name,points,tier) VALUES (?,?,0,'bronze')").run(A, 'A')
})

describe('自铸分数', () => {
  it('普通用户 POST /user/points ⇒ 403，分数不变', async () => {
    const res = await request(server).post('/api/user/points').set('Authorization', tk())
      .send({ amount: 999999, reason: 'x' })
    expect(res.status).toBe(403)
    expect(num('SELECT points v FROM users WHERE id=?', A)).toBe(0)
  })

  it('平台管理员 ⇒ 200（能力保留）', async () => {
    makeAdmin(A)
    const res = await request(server).post('/api/user/points').set('Authorization', tk())
      .send({ amount: 100, reason: 'x' })
    expect(res.status).toBe(200)
    expect(num('SELECT points v FROM users WHERE id=?', A)).toBe(100)
  })
})

describe('自刷里程', () => {
  it('普通用户 POST /trail/experience ⇒ 403，无里程行', async () => {
    const res = await request(server).post('/api/trail/experience').set('Authorization', tk())
      .send({ distance: 100, elevation: 1000 })
    expect(res.status).toBe(403)
    expect(cnt('SELECT COUNT(*) c FROM user_trails WHERE user_id=?', A)).toBe(0)
  })
})

describe('自建自结刷积分', () => {
  it('drill：无其他参与者 ⇒ 不发分', async () => {
    db.prepare("INSERT INTO drill_events (id,title,date,organizer_id,status,points_reward) VALUES ('de_x','T','2026-01-01',?,'upcoming',50)").run(A)
    const res = await request(server).put('/api/drill/events/de_x/complete').set('Authorization', tk())
    expect(res.body.data.awarded).toBe(false)
    expect(num('SELECT points v FROM users WHERE id=?', A)).toBe(0)
  })

  it('drill：有他人参与 ⇒ 正常发分', async () => {
    db.prepare("INSERT INTO users (id,name) VALUES ('u_p','P')").run()
    db.prepare("INSERT INTO drill_events (id,title,date,organizer_id,status,points_reward) VALUES ('de_y','T','2026-01-01',?,'upcoming',50)").run(A)
    db.prepare("INSERT INTO drill_participants (id,event_id,user_id,user_name) VALUES ('dp_y','de_y','u_p','P')").run()
    const res = await request(server).put('/api/drill/events/de_y/complete').set('Authorization', tk())
    expect(res.body.data.awarded).toBe(true)
    expect(num('SELECT points v FROM users WHERE id=?', A)).toBe(50)
  })

  it('trail：无其他参与者 ⇒ 不发分', async () => {
    db.prepare("INSERT INTO trail_events (id,title,date,organizer_id,status) VALUES ('te_x','T','2026-01-01',?,'upcoming')").run(A)
    const res = await request(server).put('/api/trail/events/te_x/complete').set('Authorization', tk())
    expect(res.body.data.awarded).toBe(false)
    expect(num('SELECT points v FROM users WHERE id=?', A)).toBe(0)
  })
})

describe('内容写入日上限', () => {
  it('打卡：同人同 AED 当天重复 ⇒ 幂等，只 1 行', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await request(server).post('/api/aed/aed_001/checkins').set('Authorization', tk()).send({ status: 'ok' })
      expect(r.status).toBe(200)
    }
    expect(cnt("SELECT COUNT(*) c FROM aed_checkins WHERE aed_id='aed_001' AND user_id=?", A)).toBe(1)
  })

  it('动物照护：第 11 条被拒', async () => {
    db.prepare("INSERT INTO stray_animals (id,name,species) VALUES ('sa_1','a','猫')").run()
    for (let i = 0; i < 10; i++) {
      await request(server).post('/api/animals/sa_1/care').set('Authorization', tk()).send({ description: 'x' + i })
    }
    const res = await request(server).post('/api/animals/sa_1/care').set('Authorization', tk()).send({ description: 'y' })
    expect(res.body.code).toBe(-1)
    expect(cnt("SELECT COUNT(*) c FROM animal_care_records WHERE animal_id='sa_1' AND user_id=?", A)).toBe(10)
  })

  it('视频评论：第 21 条被拒', async () => {
    db.prepare("INSERT INTO video_posts (id,user_id,user_name,title,category) VALUES ('v1',?,'A','t','cpr')").run(A)
    for (let i = 0; i < 20; i++) {
      await request(server).post('/api/video/v1/comment').set('Authorization', tk()).send({ content: 'c' + i })
    }
    const res = await request(server).post('/api/video/v1/comment').set('Authorization', tk()).send({ content: 'overflow' })
    expect(res.body.code).toBe(-1)
    expect(cnt("SELECT COUNT(*) c FROM video_comments WHERE video_id='v1' AND user_id=?", A)).toBe(20)
  })

  it('回放评论：第 21 条被拒', async () => {
    db.prepare("INSERT INTO rescue_replays (id, task_id, title) VALUES ('rp_1','t','r')").run()
    for (let i = 0; i < 20; i++) {
      await request(server).post('/api/replay/rp_1/comment').set('Authorization', tk()).send({ content: 'c' + i })
    }
    const res = await request(server).post('/api/replay/rp_1/comment').set('Authorization', tk()).send({ content: 'overflow' })
    expect(res.body.code).toBe(-1)
    expect(cnt("SELECT COUNT(*) c FROM replay_comments WHERE replay_id='rp_1' AND user_id=?", A)).toBe(20)
  })

  it('上限是按「用户×对象」而非全局：他人仍可写', async () => {
    db.prepare("INSERT INTO users (id,name) VALUES ('u_b','B')").run()
    db.prepare("INSERT INTO video_posts (id,user_id,user_name,title,category) VALUES ('v2',?,'A','t','cpr')").run(A)
    for (let i = 0; i < 20; i++) {
      await request(server).post('/api/video/v2/comment').set('Authorization', tk()).send({ content: 'c' + i })
    }
    const other = await request(server).post('/api/video/v2/comment').set('Authorization', tk('u_b')).send({ content: 'hi' })
    expect(other.body.code).toBe(0)
  })
})
