/**
 * 扇出审计（2026-12-01）确认的 6 条缺陷的修复守卫。
 *
 * 每条都先用真实请求复现过（见提交说明），本文件把「已修复」钉成契约。
 *
 * | # | 缺陷 | 修法 |
 * |---|------|------|
 * | F1 | `POST /wildlife/rescue` 匿名 + body.leaderId 冒名 | 登录 + 令牌身份 |
 * | F1b| `GET /wildlife/conservation-orgs` 匿名泄漏 adminUserId | 不再返回该字段 |
 * | F2 | `PUT /rescue/certification/:id/verify` 自建机构后可自证 | 显式禁止自证 |
 * | F3 | `GET /wildlife/reports` 匿名泄漏 userId(=u_手机号) | 不返回 userId/assignedTo |
 * | F4 | `GET /animals`(:id) 匿名泄漏 createdBy / userId | 不返回 id 字段 |
 * | F5 | `PUT /rescue/mobilizations/:id/approve` 自建机构后可自批 | 仅平台管理员 + 不存在则 404 |
 * | F6 | `POST /task/accept` 匿名刷计数 | 自增移入 `if (uid)` |
 *
 * ⚠️ 突变：把任一修复改回原样 ⇒ 对应 describe 变红。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db, makeAdmin } from './setup'

const A = 'u_attacker'
const V = 'u_victim'
const tk = (id = A) => `Bearer ${userToken(id)}`
const cnt = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { c: number } | undefined)?.c ?? 0
const num = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { v: number } | undefined)?.v ?? 0

function addUser(id: string, type = 'medical'): void {
  db.prepare('INSERT INTO users (id,name,volunteer_type) VALUES (?,?,?)').run(id, id, type)
}

beforeEach(() => {
  seedTestData()
  addUser(A, 'wildlife')
  addUser(V, 'wildlife')
  db.prepare("INSERT INTO organizations (id,name,type,admin_user_id) VALUES ('org_c','保护机构','conservation',?)").run(V)
  db.prepare("INSERT INTO organization_members (id,org_id,user_id,role) VALUES ('om_c','org_c',?,'admin')").run(V)
})

// ── F1 ──────────────────────────────────────────────────────────────────────
describe('F1 wildlife/rescue 身份取自令牌', () => {
  it('匿名 ⇒ 401，且不产生救援任务', async () => {
    db.prepare("INSERT INTO wildlife_reports (id,user_id,category,species) VALUES ('wr_1',?,'wildlife','鹿')").run(V)
    const before = cnt('SELECT COUNT(*) c FROM wildlife_rescue_tasks')
    const res = await request(server).post('/api/wildlife/rescue')
      .send({ title: 'x', leaderId: V, leaderName: 'attacker', reportId: 'wr_1' })
    expect(res.status).toBe(401)
    expect(cnt('SELECT COUNT(*) c FROM wildlife_rescue_tasks')).toBe(before)
    // 报告不得被改派
    expect((db.prepare("SELECT status FROM wildlife_reports WHERE id='wr_1'").get() as { status: string }).status).toBe('reported')
  })

  it('非保护机构成员（持 token，body 谎称是 V）⇒ 被拒，且不产生任务', async () => {
    db.prepare("INSERT INTO wildlife_reports (id,user_id,category,species) VALUES ('wr_1',?,'wildlife','鹿')").run(V)
    const res = await request(server).post('/api/wildlife/rescue')
      .set('Authorization', tk(A)).send({ title: 'x', leaderId: V, reportId: 'wr_1' })
    expect(res.body.code).toBe(-1)
    expect(cnt('SELECT COUNT(*) c FROM wildlife_rescue_tasks')).toBe(0)
  })

  it('保护机构成员本人 ⇒ 200，leader_id 是她本人（不是 body 里的值）', async () => {
    db.prepare("INSERT INTO wildlife_reports (id,user_id,category,species) VALUES ('wr_1',?,'wildlife','鹿')").run(V)
    const res = await request(server).post('/api/wildlife/rescue')
      .set('Authorization', tk(V)).send({ title: 'x', leaderId: A, reportId: 'wr_1' })
    expect(res.status).toBe(200)
    const row = db.prepare('SELECT leader_id FROM wildlife_rescue_tasks').get() as { leader_id: string }
    expect(row.leader_id).toBe(V)
  })

  it('F1b GET /conservation-orgs 不再返回 adminUserId', async () => {
    const res = await request(server).get('/api/wildlife/conservation-orgs')
    expect(res.status).toBe(200)
    expect(JSON.stringify(res.body)).not.toContain(V)
    expect(res.body.data[0].adminUserId).toBeUndefined()
  })
})

// ── F2 ──────────────────────────────────────────────────────────────────────
describe('F2 外部认证不得自证（含「自建机构后自证」）', () => {
  it('自建机构成为 admin 后核实**自己**的认证 ⇒ 403，status 仍 pending', async () => {
    // 攻击者自建机构（自动成为 admin）
    const org = await request(server).post('/api/org').set('Authorization', tk()).send({ name: 'EVIL' })
    expect(org.status).toBe(200)
    // 提交外部认证
    await request(server).post('/api/rescue/certification').set('Authorization', tk())
      .send({ type: 'CPR', issuer: 'fake' })
    const ec = db.prepare('SELECT id FROM external_certifications WHERE user_id=?').get(A) as { id: string }
    // 自证
    const res = await request(server).put(`/api/rescue/certification/${ec.id}/verify`).set('Authorization', tk())
    expect(res.status).toBe(403)
    expect((db.prepare('SELECT status FROM external_certifications WHERE id=?').get(ec.id) as { status: string }).status).toBe('pending')
  })

  it('平台管理员核实**他人**认证 ⇒ 200（能力保留）', async () => {
    await request(server).post('/api/rescue/certification').set('Authorization', tk(V)).send({ type: 'CPR' })
    const ec = db.prepare('SELECT id FROM external_certifications WHERE user_id=?').get(V) as { id: string }
    db.prepare('UPDATE users SET is_platform_admin=1 WHERE id=?').run(A)
    const res = await request(server).put(`/api/rescue/certification/${ec.id}/verify`).set('Authorization', tk())
    expect(res.status).toBe(200)
  })
})

// ── F3 / F4 ─────────────────────────────────────────────────────────────────
describe('F3/F4 匿名读接口不再泄漏 userId（= u_<手机号>）', () => {
  it('wildlife/reports 不含 userId / assignedTo', async () => {
    db.prepare("INSERT INTO users (id,name) VALUES ('u_13800001111','某')").run()
    db.prepare("INSERT INTO wildlife_reports (id,user_id,user_name,category,species) VALUES ('wr_x','u_13800001111','某','pet','猫')").run()
    const body = JSON.stringify((await request(server).get('/api/wildlife/reports')).body)
    expect(body).not.toContain('u_13800001111')
    expect(body).not.toContain('assignedTo')
    expect(body).toContain('某') // userName 仍保留（展示需要）
  })

  it('animals 列表/详情不含 createdBy 与记录 userId', async () => {
    db.prepare("INSERT INTO users (id,name) VALUES ('u_13800002222','某')").run()
    db.prepare("INSERT INTO stray_animals (id,name,species,created_by) VALUES ('sa_1','a','猫','u_13800002222')").run()
    db.prepare("INSERT INTO animal_care_records (id,animal_id,user_id,user_name) VALUES ('acr_1','sa_1','u_13800002222','某')").run()

    const list = JSON.stringify((await request(server).get('/api/animals')).body)
    expect(list).not.toContain('u_13800002222')
    expect(list).not.toContain('createdBy')

    const detail = JSON.stringify((await request(server).get('/api/animals/sa_1')).body)
    expect(detail).not.toContain('u_13800002222')
  })
})

// ── F5 ──────────────────────────────────────────────────────────────────────
describe('F5 动员审批仅平台管理员', () => {
  beforeEach(() => {
    db.prepare("INSERT INTO emergency_mobilizations (id,title,leader_id,created_at) VALUES ('mob_x','M',?,datetime('now'))").run(V)
  })

  it('自建机构成为 admin ⇒ 仍 403，动员仍 pending、发起人未提权', async () => {
    await request(server).post('/api/org').set('Authorization', tk()).send({ name: 'EVIL' })
    const res = await request(server).put('/api/rescue/mobilizations/mob_x/approve').set('Authorization', tk())
    expect(res.status).toBe(403)
    expect((db.prepare("SELECT status FROM emergency_mobilizations WHERE id='mob_x'").get() as { status: string }).status).toBe('pending')
    expect(num('SELECT is_organizer v FROM users WHERE id=?', V)).toBe(0)
  })

  it('平台管理员 ⇒ 200（能力保留）', async () => {
    makeAdmin(A)
    const res = await request(server).put('/api/rescue/mobilizations/mob_x/approve').set('Authorization', tk())
    expect(res.status).toBe(200)
    expect((db.prepare("SELECT status FROM emergency_mobilizations WHERE id='mob_x'").get() as { status: string }).status).toBe('active')
  })

  it('动员不存在 ⇒ 404（不再假成功）', async () => {
    makeAdmin(A)
    const res = await request(server).put('/api/rescue/mobilizations/nope/approve').set('Authorization', tk())
    expect(res.status).toBe(404)
  })
})

// ── F6 ──────────────────────────────────────────────────────────────────────
describe('F6 游客 /accept 不再刷计数', () => {
  it('匿名调用 3 次 ⇒ volunteers_responded 不变、status 不被强置 active', async () => {
    db.prepare("INSERT INTO tasks (id,type,address,distance,lat,lng,volunteers_needed,volunteers_responded,status,created_at) VALUES ('t_x','cpr','a',0,0,0,3,0,'pending',datetime('now'))").run()
    for (let i = 0; i < 3; i++) {
      const r = await request(server).post('/api/task/accept').send({ taskId: 't_x' })
      expect(r.status).toBe(200) // Q1：游客仍返回 200
    }
    expect(num("SELECT volunteers_responded v FROM tasks WHERE id='t_x'")).toBe(0)
    expect((db.prepare("SELECT status FROM tasks WHERE id='t_x'").get() as { status: string }).status).toBe('pending')
  })

  it('已登录用户仍按 §10-Q2 保留非幂等（+1），并产生参与行', async () => {
    db.prepare("INSERT INTO tasks (id,type,address,distance,lat,lng,volunteers_needed,volunteers_responded,status,created_at) VALUES ('t_y','cpr','a',0,0,0,3,0,'pending',datetime('now'))").run()
    const r = await request(server).post('/api/task/accept').set('Authorization', tk()).send({ taskId: 't_y' })
    expect(r.body.data.attributed).toBe(true)
    expect(num("SELECT volunteers_responded v FROM tasks WHERE id='t_y'")).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM task_volunteers WHERE task_id='t_y'")).toBe(1)
  })
})
