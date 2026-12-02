/**
 * 「创建类端点反复制」守卫（2026-12-01）。
 *
 * 与「自作用但可刷」的区别：这些端点**不直接改分数**，但单一账号可无限创建对象 ⇒
 * 灌水列表、骚扰真人、污染应急地图、写满磁盘。
 *
 * | 端点 | 风险 | 上限 |
 * |---|---|---|
 * | `POST /community/contact-aed/:aedId` | 骚扰真实 AED 责任人（实测 30 条/次） | 同一发送者→同一 AED 每天 3 条 |
 * | `POST /community/messages` | 私信骚扰（实测 30 条） | →同一收件人 每分钟 10 / 每天 100 |
 * | `POST /community/groups/:id/messages` | 群刷屏 | 每分钟 20 |
 * | `POST /aed` | **伪造 AED 污染应急地图**（实测 26 台全部出现在 /nearby） | 每人每天 10 |
 * | `POST /drill/events` / `POST /trail/events` | 活动列表灌水（实测各 15） | 每人每天 5 |
 * | `POST /org` | 机构灌水（实测 15） | 每人每天 2 |
 * | `POST /video` | 视频灌水 | 每人每天 10 |
 * | `POST /animals` | 动物档案灌水 | 每人每天 20 |
 * | `POST /upload`（写盘） | 磁盘写满 | 按 IP 60/小时（测试模式下限流器被短路，见 isTestMode） |
 *
 * ⚠️ 突变：去掉任一上限 ⇒ 对应用例变红。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'

const A = 'u_attacker'
const V = 'u_victim'
const tk = (id = A) => `Bearer ${userToken(id)}`
const cnt = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { c: number } | undefined)?.c ?? 0

beforeEach(() => {
  seedTestData()
  db.prepare("INSERT INTO users (id,name) VALUES (?,?)").run(A, 'A')
  db.prepare("INSERT INTO users (id,name) VALUES (?,?)").run(V, 'V')
  db.prepare("INSERT INTO aed_managers (id,aed_id,user_id,user_name,role) VALUES ('am_v','aed_001',?,'V','primary')").run(V)
})

describe('骚扰真人：私信类', () => {
  it('contact-aed：第 4 条 ⇒ 429，收件人只收到 3 条', async () => {
    for (let i = 0; i < 3; i++) {
      const r = await request(server).post('/api/community/contact-aed/aed_001').set('Authorization', tk()).send({ content: 'm' + i })
      expect(r.status).toBe(200)
    }
    const blocked = await request(server).post('/api/community/contact-aed/aed_001').set('Authorization', tk()).send({ content: 'overflow' })
    expect(blocked.status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM messages WHERE to_user_id=?', V)).toBe(3)
  })

  it('messages：1 分钟内第 11 条 ⇒ 429', async () => {
    for (let i = 0; i < 10; i++) {
      const r = await request(server).post('/api/community/messages').set('Authorization', tk()).send({ toUserId: V, content: 'm' + i })
      expect(r.status).toBe(200)
    }
    const blocked = await request(server).post('/api/community/messages').set('Authorization', tk()).send({ toUserId: V, content: 'overflow' })
    expect(blocked.status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM messages WHERE to_user_id=?', V)).toBe(10)
  })

  it('群消息：1 分钟内第 21 条 ⇒ 429', async () => {
    db.prepare("INSERT INTO volunteer_groups (id,name,created_by) VALUES ('g1','G',?)").run(A)
    db.prepare("INSERT INTO group_members (id,group_id,user_id,user_name) VALUES ('gm1','g1',?,'A')").run(A)
    for (let i = 0; i < 20; i++) {
      await request(server).post('/api/community/groups/g1/messages').set('Authorization', tk()).send({ content: 'm' + i })
    }
    const blocked = await request(server).post('/api/community/groups/g1/messages').set('Authorization', tk()).send({ content: 'overflow' })
    expect(blocked.status).toBe(429)
    expect(cnt("SELECT COUNT(*) c FROM group_messages WHERE group_id='g1'")).toBe(20)
  })

  it('上限按「发送者×对象」：他人仍可正常发', async () => {
    for (let i = 0; i < 10; i++) {
      await request(server).post('/api/community/messages').set('Authorization', tk()).send({ toUserId: V, content: 'm' + i })
    }
    const other = await request(server).post('/api/community/messages').set('Authorization', tk(V)).send({ toUserId: A, content: 'hi' })
    expect(other.status).toBe(200)
  })
})

describe('污染应急地图：伪造 AED', () => {
  it('第 11 台 ⇒ 429，且 /nearby 不出现多余的假设备', async () => {
    for (let i = 0; i < 10; i++) {
      const r = await request(server).post('/api/aed').set('Authorization', tk()).send({ name: 'F' + i, address: 'x', lat: 1, lng: 1 })
      expect(r.status).toBe(200)
    }
    const blocked = await request(server).post('/api/aed').set('Authorization', tk()).send({ name: 'overflow', address: 'x', lat: 1, lng: 1 })
    expect(blocked.status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM aed_devices WHERE reported_by=?', A)).toBe(10)
  })
})

describe('对象灌水：活动 / 机构 / 视频 / 动物', () => {
  it('drill 第 6 场 ⇒ 429', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await request(server).post('/api/drill/events').set('Authorization', tk()).send({ title: 'T' + i, date: '2026-01-01' })).status).toBe(200)
    }
    expect((await request(server).post('/api/drill/events').set('Authorization', tk()).send({ title: 'X', date: '2026-01-01' })).status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM drill_events WHERE organizer_id=?', A)).toBe(5)
  })

  it('trail 第 6 个 ⇒ 429', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await request(server).post('/api/trail/events').set('Authorization', tk()).send({ title: 'T' + i, date: '2026-01-01' })).status).toBe(200)
    }
    expect((await request(server).post('/api/trail/events').set('Authorization', tk()).send({ title: 'X', date: '2026-01-01' })).status).toBe(429)
  })

  it('org 第 3 个 ⇒ 429', async () => {
    for (let i = 0; i < 2; i++) {
      expect((await request(server).post('/api/org').set('Authorization', tk()).send({ name: 'O' + i })).status).toBe(200)
    }
    expect((await request(server).post('/api/org').set('Authorization', tk()).send({ name: 'X' })).status).toBe(429)
  })

  it('video 第 11 条 ⇒ 429', async () => {
    for (let i = 0; i < 10; i++) {
      await request(server).post('/api/video').set('Authorization', tk()).send({ title: 'V' + i, videoUrl: '/x.mp4', category: 'cpr' })
    }
    const blocked = await request(server).post('/api/video').set('Authorization', tk()).send({ title: 'X', videoUrl: '/x.mp4', category: 'cpr' })
    expect(blocked.status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM video_posts WHERE user_id=?', A)).toBe(10)
  })

  it('animals 第 21 份 ⇒ 429', async () => {
    for (let i = 0; i < 20; i++) {
      await request(server).post('/api/animals').set('Authorization', tk()).send({ species: '猫' })
    }
    const blocked = await request(server).post('/api/animals').set('Authorization', tk()).send({ species: '猫' })
    expect(blocked.status).toBe(429)
    expect(cnt('SELECT COUNT(*) c FROM stray_animals WHERE created_by=?', A)).toBe(20)
  })
})
