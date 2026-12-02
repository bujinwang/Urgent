/**
 * 扇出审计第二轮（2026-12-01）确认的 12 条缺陷的修复守卫。
 *
 * 编号与扇出报告一致；每条都先用真实请求复现过。
 *
 * | # | 缺陷 | 修法 |
 * |---|------|------|
 * | 0 | `DELETE /aed/:id/managers/:managerId` 子行未按父行收口 | 加 `AND aed_id = ?` + 404 |
 * | 1 | `PUT /aed/:id/pickups/:pickupId` 同上 | 同上 |
 * | 2 | `DELETE /aed/:id/certifications/:certId` 同上 | 同上 |
 * | 3 | 公开视图仍带 `checkIns`/`reportedBy`/`linkedUserId` | publicDevice 一并剔除 |
 * | 4 | `GET /org/:id/members` 匿名 | 本机构 admin/manager |
 * | 5 | `GET /org/:id/certificates(/expiring)` 匿名 | 同上 |
 * | 6 | `GET /org/:id/notifications` 匿名 | 同上 |
 * | 7 | `DELETE /video/:id/comment/:cid` 减错视频计数 | 以评论真实 video_id 为准 |
 * | 8 | `GET /gov/dashboard` 不传 district 绕过 scope | 非全域账号必须指定授权区县 |
 * | 9 | `PUT /drill/events/:id/complete` 可重放刷分 | 已完成则不再发放 |
 * | 10| `PUT /trail/events/:id/complete` 可重放刷分 | 同上 |
 * | 11| `POST /drill/events` organizerName 取自 body | 取自令牌用户 |
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db, seedGovViewer } from './setup'

const A = 'u_attacker'
const V = 'u_victim'
const tk = (id = A) => `Bearer ${userToken(id)}`
const num = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { v: number } | undefined)?.v ?? 0
const cnt = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { c: number } | undefined)?.c ?? 0

function aed(id: string): void {
  db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level) VALUES (?,?,?,0,0,0,'available','2026-01-01',100)").run(id, id, id)
}

beforeEach(() => {
  seedTestData()
  db.prepare('INSERT INTO users (id,name) VALUES (?,?)').run(A, 'A')
  db.prepare('INSERT INTO users (id,name) VALUES (?,?)').run(V, 'V')
  aed('aed_A'); aed('aed_B')
  db.prepare("INSERT INTO aed_managers (id,aed_id,user_id,user_name,role) VALUES ('am_A','aed_A',?,'A','primary')").run(A)
})

describe('[0] 责任人行按父行收口', () => {
  it('aed_A 责任人删 aed_B 的责任人行 ⇒ 404 且行仍在', async () => {
    db.prepare("INSERT INTO aed_managers (id,aed_id,user_id,user_name,role) VALUES ('am_B','aed_B',?,'V','primary')").run(V)
    const res = await request(server).delete('/api/aed/aed_A/managers/am_B').set('Authorization', tk())
    expect(res.status).toBe(404)
    expect(cnt("SELECT COUNT(*) c FROM aed_managers WHERE id='am_B'")).toBe(1)
  })
})

describe('[1] 取用行按父行收口', () => {
  it('aed_A 责任人归还 aed_B 的取用 ⇒ 404 且未归还', async () => {
    db.prepare("INSERT INTO aed_pickups (id,aed_id,user_id,user_name) VALUES ('pu_B','aed_B',?,'V')").run(V)
    const res = await request(server).put('/api/aed/aed_A/pickups/pu_B').set('Authorization', tk()).send({})
    expect(res.status).toBe(404)
    expect(num("SELECT COUNT(*) v FROM aed_pickups WHERE id='pu_B' AND return_time IS NULL")).toBe(1)
  })
})

describe('[2] 认证按父行收口', () => {
  it('aed_A 责任人删 aed_B 的认证 ⇒ 404 且仍在', async () => {
    db.prepare("INSERT INTO aed_certifications (id,aed_id,type,name,issue_date,expiry_date) VALUES ('ac_B','aed_B','x','n','2026-01-01','2027-01-01')").run()
    const res = await request(server).delete('/api/aed/aed_A/certifications/ac_B').set('Authorization', tk())
    expect(res.status).toBe(404)
    expect(cnt("SELECT COUNT(*) c FROM aed_certifications WHERE id='ac_B'")).toBe(1)
  })
})

describe('[3] 公开视图不泄漏巡检记录（脱敏保留时间线）', () => {
  it('匿名 /nearby：无身份/照片/备注，但保留计数与日期状态', async () => {
    db.prepare("INSERT INTO aed_checkins (id,aed_id,user_id,user_name,photo,date,status,comment) VALUES ('ci_1','aed_A',?,'志愿者张三','http://p','2026-01-01','ok','备注内容')").run(V)
    db.prepare("UPDATE aed_devices SET reported_by=? WHERE id='aed_A'").run(V)
    const res = await request(server).get('/api/aed/nearby')
    const body = JSON.stringify(res.body)
    // 身份与内容一律不出现
    expect(body).not.toContain('志愿者张三')
    expect(body).not.toContain(V)
    expect(body).not.toContain('备注内容')
    expect(body).not.toContain('http://p')
    expect(body).not.toContain('reportedBy')
    // 时间线仍可用（计数 + 日期/状态），否则前端「我的打卡 / N 次打卡」会永久为空
    const dev = res.body.data.find((d: { id: string }) => d.id === 'aed_A')
    expect(dev.checkIns.length).toBe(1)
    expect(dev.checkIns[0].date).toBe('2026-01-01')
    expect(dev.checkIns[0].status).toBe('ok')
    expect(dev.checkIns[0].userName).toBe('')
  })

  it('责任人本人看详情仍拿得到 checkIns（能力保留）', async () => {
    db.prepare("INSERT INTO aed_checkins (id,aed_id,user_id,user_name,photo,date,status,comment) VALUES ('ci_1','aed_A',?,'志愿者张三','p','2026-01-01','ok','备注')").run(V)
    const res = await request(server).get('/api/aed/aed_A').set('Authorization', tk())
    expect(JSON.stringify(res.body)).toContain('志愿者张三')
  })
})

describe('[4][5][6] org 读接口要求本机构管理员', () => {
  beforeEach(() => {
    db.prepare("INSERT INTO organizations (id,name,type,admin_user_id) VALUES ('org_1','O','company',?)").run(A)
    db.prepare("INSERT INTO organization_members (id,org_id,user_id,role) VALUES ('om_a','org_1',?,'admin')").run(A)
    db.prepare("INSERT INTO organization_members (id,org_id,user_id,role) VALUES ('om_v','org_1',?,'member')").run(V)
  })

  it('匿名 ⇒ 401；普通成员 ⇒ 403；管理员 ⇒ 200', async () => {
    for (const path of ['/api/org/org_1/members', '/api/org/org_1/certificates', '/api/org/org_1/certificates/expiring', '/api/org/org_1/notifications']) {
      expect((await request(server).get(path)).status, `${path} 匿名`).toBe(401)
      expect((await request(server).get(path).set('Authorization', tk(V))).status, `${path} 普通成员`).toBe(403)
      expect((await request(server).get(path).set('Authorization', tk())).status, `${path} 管理员`).toBe(200)
    }
  })
})

describe('[7] 删除评论只减真实所属视频的计数', () => {
  it('用 videoB 路径删 videoA 的评论 ⇒ 404 且两边计数不变', async () => {
    db.prepare("INSERT INTO video_posts (id,user_id,user_name,title,category,comment_count) VALUES ('vA',?,'A','t','cpr',0)").run(A)
    db.prepare("INSERT INTO video_posts (id,user_id,user_name,title,category,comment_count) VALUES ('vB',?,'A','t','cpr',5)").run(A)
    await request(server).post('/api/video/vA/comment').set('Authorization', tk()).send({ content: 'x' })
    const cid = (db.prepare('SELECT id FROM video_comments WHERE video_id=?').get('vA') as { id: string }).id
    const res = await request(server).delete(`/api/video/vB/comment/${cid}`).set('Authorization', tk())
    expect(res.status).toBe(404)
    expect(num("SELECT comment_count v FROM video_posts WHERE id='vB'")).toBe(5)
    expect(num("SELECT comment_count v FROM video_posts WHERE id='vA'")).toBe(1)
  })

  it('用正确路径删 ⇒ 200 且只减该视频', async () => {
    db.prepare("INSERT INTO video_posts (id,user_id,user_name,title,category,comment_count) VALUES ('vA',?,'A','t','cpr',0)").run(A)
    await request(server).post('/api/video/vA/comment').set('Authorization', tk()).send({ content: 'x' })
    const cid = (db.prepare('SELECT id FROM video_comments WHERE video_id=?').get('vA') as { id: string }).id
    const res = await request(server).delete(`/api/video/vA/comment/${cid}`).set('Authorization', tk())
    expect(res.status).toBe(200)
    expect(num("SELECT comment_count v FROM video_posts WHERE id='vA'")).toBe(0)
  })
})

describe('[8] gov 看板：非全域账号必须指定授权区县', () => {
  // ★ 复核修正：最初改成「不传 district 就 403」，会把真实收窄账号的首屏挡在门外
  // （前端首次加载从不传 district），且与设计文档「缺省按授权区县聚合」不符。
  // 现改为**授权区县并集**：不传 ⇒ 按其全部授权区县过滤（不是全域，也不是 403）。
  it('不传 district ⇒ 200 且只含授权区县数据（不退化为全域）', async () => {
    db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level,district) VALUES ('aed_ns','NS','a',0,0,0,'available','2026-01-01',100,'南山区')").run()
    db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level,district) VALUES ('aed_ft','FT','b',0,0,0,'available','2026-01-01',100,'福田区')").run()
    const { token } = seedGovViewer({ scopeAll: false, scopeDistricts: ['南山区'] })
    const res = await request(server).get('/api/gov/dashboard').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    // seedTestData 的 aed_001 无 district，也应被排除 ⇒ 恰好 1
    expect(res.body.data.aed.total).toBe(1)
  })

  it('传数组 district ⇒ 同样按授权区县过滤（不再变成全域）', async () => {
    db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level,district) VALUES ('aed_ns','NS','a',0,0,0,'available','2026-01-01',100,'南山区')").run()
    db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level,district) VALUES ('aed_ft','FT','b',0,0,0,'available','2026-01-01',100,'福田区')").run()
    const { token } = seedGovViewer({ scopeAll: false, scopeDistricts: ['南山区'] })
    const res = await request(server).get('/api/gov/dashboard?district=南山区&district=福田区').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.data.aed.total).toBe(1)
  })

  it('传授权区县 ⇒ 200 且只含该区', async () => {
    db.prepare("INSERT INTO aed_devices (id,name,address,lat,lng,distance,status,last_check,battery_level,district) VALUES ('aed_ns','NS','a',0,0,0,'available','2026-01-01',100,'南山区')").run()
    const { token } = seedGovViewer({ scopeAll: false, scopeDistricts: ['南山区'] })
    const res = await request(server).get('/api/gov/dashboard?district=南山区').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.data.aed.total).toBe(1)
  })

  it('传未授权区县 ⇒ 403（保能力：越权仍需拒绝）', async () => {
    const { token } = seedGovViewer({ scopeAll: false, scopeDistricts: ['南山区'] })
    const res = await request(server).get('/api/gov/dashboard?district=福田区').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(403)
  })

  it('授权区县为空 ⇒ 零数据（绝不退化为全域）', async () => {
    const { token } = seedGovViewer({ scopeAll: false, scopeDistricts: [] })
    const res = await request(server).get('/api/gov/dashboard').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.data.aed.total).toBe(0)
  })
})

describe('[9][10] 完成活动不可重放', () => {
  // ★ 2026-12-01 追加：除「不可重放」外还要求**至少一名非组织者参与者**才发分
  // （否则自建自结即可无限刷分）。
  it('drill complete ×3 ⇒ 只发放一次积分', async () => {
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_o','O',0)").run()
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_part','P',0)").run()
    db.prepare("INSERT INTO drill_events (id,title,date,organizer_id,status,points_reward) VALUES ('de_1','T','2026-01-01','u_o','upcoming',50)").run()
    db.prepare("INSERT INTO drill_participants (id,event_id,user_id,user_name) VALUES ('dp_1','de_1','u_part','P')").run()
    for (let i = 0; i < 3; i++) {
      await request(server).put('/api/drill/events/de_1/complete').set('Authorization', tk('u_o'))
    }
    expect(num("SELECT points v FROM users WHERE id='u_o'")).toBe(50)
    expect(num("SELECT points v FROM users WHERE id='u_part'")).toBe(20)
    expect(cnt("SELECT COUNT(*) c FROM training_records WHERE drill_id='de_1'")).toBe(1)
  })

  it('drill 自建自结（无其他参与者）⇒ 不发分', async () => {
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_solo','S',0)").run()
    db.prepare("INSERT INTO drill_events (id,title,date,organizer_id,status,points_reward) VALUES ('de_2','T','2026-01-01','u_solo','upcoming',50)").run()
    const res = await request(server).put('/api/drill/events/de_2/complete').set('Authorization', tk('u_solo'))
    expect(res.body.data.awarded).toBe(false)
    expect(num("SELECT points v FROM users WHERE id='u_solo'")).toBe(0)
  })

  it('trail complete ×3 ⇒ 只发放一次积分', async () => {
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_p','P',0)").run()
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_other_p','O',0)").run()
    db.prepare("INSERT INTO trail_events (id,title,date,organizer_id,status) VALUES ('te_1','T','2026-01-01','u_p','upcoming')").run()
    db.prepare("INSERT INTO trail_event_participants (id,event_id,user_id,user_name) VALUES ('tp_1','te_1','u_other_p','O')").run()
    for (let i = 0; i < 3; i++) {
      await request(server).put('/api/trail/events/te_1/complete').set('Authorization', tk('u_p'))
    }
    expect(num("SELECT points v FROM users WHERE id='u_p'")).toBe(30)
  })

  it('trail 自建自结（无其他参与者）⇒ 不发分', async () => {
    db.prepare("INSERT INTO users (id,name,points) VALUES ('u_solo2','S2',0)").run()
    db.prepare("INSERT INTO trail_events (id,title,date,organizer_id,status) VALUES ('te_2','T','2026-01-01','u_solo2','upcoming')").run()
    const res = await request(server).put('/api/trail/events/te_2/complete').set('Authorization', tk('u_solo2'))
    expect(res.body.data.awarded).toBe(false)
    expect(num("SELECT points v FROM users WHERE id='u_solo2'")).toBe(0)
  })
})

describe('[11] 演习组织者姓名取自令牌', () => {
  it('body 里的 organizerName 被忽略', async () => {
    const res = await request(server).post('/api/drill/events').set('Authorization', tk())
      .send({ title: 'T', date: '2026-01-01', organizerName: '受害者' })
    expect(res.status).toBe(200)
    const row = db.prepare('SELECT organizer_id, organizer_name FROM drill_events WHERE id=?').get(res.body.data.id) as { organizer_id: string; organizer_name: string }
    expect(row.organizer_id).toBe(A)
    expect(row.organizer_name).toBe('A')
  })
})
