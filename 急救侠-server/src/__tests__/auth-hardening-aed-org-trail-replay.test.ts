/**
 * 安全收敛 · 全仓残余裸路由审计的修复守卫（2026-12-01）。
 *
 * 审计报告：`deliverables/software-company/route-auth-audit-2026-12-01.md`
 * 本文件锁死三批修复的**行为契约**：
 *   §A `/api/aed` —— 19 条管理端点从「匿名」收紧为「登录 ∧ (本机责任人 ∨ 平台管理员)」；
 *       公开读（nearby / :id）**不得**再返回 `custodian.phone`。
 *   §B `/api/org` —— 5 条写端点收紧为「登录 ∧ 本机构 admin/manager」。
 *   §C `/api/trail` + `/api/replay` —— 身份取自令牌；完结活动仅组织者；点赞/收藏幂等。
 *
 * ⚠️ 断言按「把对应源码改坏必须精确变红」设计（见文件末突变账）：
 *   - 去掉 `authMiddleware` ⇒ §A1/§B1/§C1 的 401 断言红
 *   - 把 `denyUnlessAedManager` 改成 `return false` ⇒ §A2 的 403 断言红
 *   - 把 `identityOf(req)` 换回 `req.body.userId` ⇒ §A3/§C3 的「受害者零变化」断言红
 *   - 把 `publicDevice` 换成 `rowToDevice` ⇒ §A4 的「无 custodian」断言红
 *   - 去掉 replay 的 INSERT OR IGNORE ⇒ §C4 的幂等断言红
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'

const A = 'u_attacker'   // 攻击者（持合法 token，但不是责任人/管理员）
const M = 'u_manager'    // AED 责任人 / 机构 admin
const B = 'u_victim'     // 受害者

const tk = (id: string) => `Bearer ${userToken(id)}`
const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`

function addUser(id: string, name = id): void {
  db.prepare('INSERT INTO users (id, name, avatar, volunteer_type, is_public) VALUES (?,?,?,?,?)')
    .run(id, name, 'A', 'medical', 0)
}

const col = <T>(sql: string, ...p: unknown[]) => db.prepare(sql).get(...p) as T | undefined
const cnt = (sql: string, ...p: unknown[]) => col<{ c: number }>(sql, ...p)?.c ?? 0

beforeEach(() => {
  seedTestData()
  addUser(A, '攻击者')
  addUser(M, '责任人')
  addUser(B, '受害者')
  // M 是 aed_001 的责任人
  db.prepare("INSERT INTO aed_managers (id, aed_id, user_id, user_name, role) VALUES ('am_m','aed_001',?,'责任人','primary')").run(M)
})

// ─────────────────────────────────────────────────────────────────────────────
// §A /api/aed
// ─────────────────────────────────────────────────────────────────────────────
describe('§A /api/aed 管理端点收紧', () => {
  it('§A1 匿名 ⇒ 401（逐端点：写 + 运营读）', async () => {
    const cases: Array<[string, 'get' | 'post' | 'put' | 'delete']> = [
      ['/api/aed/mine', 'get'],
      ['/api/aed/aed_001', 'put'],
      ['/api/aed/aed_001', 'delete'],
      ['/api/aed/aed_001/checkins', 'get'],
      ['/api/aed/aed_001/checkins', 'post'],
      ['/api/aed/aed_001/managers', 'get'],
      ['/api/aed/aed_001/managers', 'post'],
      ['/api/aed/aed_001/maintenance', 'get'],
      ['/api/aed/aed_001/maintenance', 'post'],
      ['/api/aed/aed_001/pickups', 'get'],
      ['/api/aed/aed_001/pickups', 'post'],
      ['/api/aed/aed_001/pickups/pu_x', 'put'],
      ['/api/aed/aed_001/audit', 'get'],
      ['/api/aed/aed_001/certifications', 'get'],
      ['/api/aed/aed_001/certifications', 'post'],
      ['/api/aed/aed_001/certifications/c_x', 'delete'],
      ['/api/aed/aed_001/lifecycle', 'get'],
      ['/api/aed', 'post'],
    ]
    for (const [path, m] of cases) {
      const r = await (request(server) as any)[m](path)
      expect(r.status, `${m.toUpperCase()} ${path} 应 401`).toBe(401)
    }
  })

  it('§A2 非责任人（持合法 token）⇒ 403，且**库无变化**', async () => {
    // 删除 AED：403 且设备仍在
    const d = await request(server).delete('/api/aed/aed_001').set('Authorization', tk(A))
    expect(d.status).toBe(403)
    expect(cnt("SELECT COUNT(*) c FROM aed_devices WHERE id='aed_001'")).toBe(1)

    // 自封责任人：403 且无新行
    const mg = await request(server).post('/api/aed/aed_001/managers')
      .set('Authorization', tk(A)).send({ userId: A, role: 'primary' })
    expect(mg.status).toBe(403)
    expect(cnt("SELECT COUNT(*) c FROM aed_managers WHERE aed_id='aed_001' AND user_id=?", A)).toBe(0)

    // 改写地址：403 且地址不变
    const before = col<{ address: string }>("SELECT address FROM aed_devices WHERE id='aed_001'")!.address
    const p = await request(server).put('/api/aed/aed_001').set('Authorization', tk(A)).send({ address: 'EVIL' })
    expect(p.status).toBe(403)
    expect(col<{ address: string }>("SELECT address FROM aed_devices WHERE id='aed_001'")!.address).toBe(before)
  })

  it('§A3 责任人本人保能力：可读 managers / 可改地址', async () => {
    const mg = await request(server).get('/api/aed/aed_001/managers').set('Authorization', tk(M))
    expect(mg.status).toBe(200)
    expect(mg.body.data.length).toBeGreaterThan(0)

    const p = await request(server).put('/api/aed/aed_001').set('Authorization', tk(M)).send({ address: '新地址' })
    expect(p.status).toBe(200)
    expect(col<{ address: string }>("SELECT address FROM aed_devices WHERE id='aed_001'")!.address).toBe('新地址')
  })

  it('§A4 公开读不泄漏责任人手机号（nearby / :id）', async () => {
    db.prepare("UPDATE aed_devices SET custodian_name='张责任', custodian_phone='13800001111', custodian_role='primary' WHERE id='aed_001'").run()

    const nearby = await request(server).get('/api/aed/nearby')
    expect(nearby.status).toBe(200)
    expect(JSON.stringify(nearby.body)).not.toContain('13800001111')
    expect(nearby.body.data[0].custodian).toBeUndefined()

    const one = await request(server).get('/api/aed/aed_001')
    expect(one.status).toBe(200)
    expect(JSON.stringify(one.body)).not.toContain('13800001111')
    expect(one.body.data.custodian).toBeUndefined()

    // 责任人本人看详情仍拿得到（功能不受损）
    const mine = await request(server).get('/api/aed/aed_001').set('Authorization', tk(M))
    expect(mine.body.data.custodian?.phone).toBe('13800001111')
  })

  it('§A5 平台管理员可管理任意 AED', async () => {
    db.prepare("UPDATE users SET is_platform_admin=1 WHERE id=?").run(A)
    const p = await request(server).put('/api/aed/aed_001').set('Authorization', tk(A)).send({ address: '管理员改的' })
    expect(p.status).toBe(200)
  })

  it('§A6 打卡/取用的身份取自令牌（body.userId 被忽略）', async () => {
    // 打卡：A 打卡，body 谎称是 B
    const c = await request(server).post('/api/aed/aed_001/checkins')
      .set('Authorization', tk(A)).send({ userId: B, userName: '冒充', status: 'ok' })
    expect(c.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM aed_checkins WHERE aed_id='aed_001' AND user_id=?", A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM aed_checkins WHERE aed_id='aed_001' AND user_id=?", B)).toBe(0)

    // 取用：同上
    const p = await request(server).post('/api/aed/aed_001/pickups')
      .set('Authorization', tk(A)).send({ userId: B, userName: '冒充' })
    expect(p.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM aed_pickups WHERE aed_id='aed_001' AND user_id=?", A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM aed_pickups WHERE aed_id='aed_001' AND user_id=?", B)).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// §B /api/org
// ─────────────────────────────────────────────────────────────────────────────
describe('§B /api/org 写端点收紧', () => {
  function seedOrg(orgId: string, adminId: string, memberId?: string): void {
    db.prepare('INSERT INTO organizations (id, name, type, admin_user_id) VALUES (?,?,?,?)').run(orgId, '机构' + orgId, 'company', adminId)
    db.prepare('INSERT INTO organization_members (id, org_id, user_id, role) VALUES (?,?,?,?)').run(`${orgId}_${adminId}`, orgId, adminId, 'admin')
    if (memberId) db.prepare('INSERT INTO organization_members (id, org_id, user_id, role) VALUES (?,?,?,?)').run(`${orgId}_${memberId}`, orgId, memberId, 'member')
  }

  beforeEach(() => {
    seedOrg('org_m', M, B)
    db.prepare("INSERT INTO certificates (id,user_id,type,issuer,issue_date,expiry_date,status) VALUES ('cert_b',?,'CPR','X','2026-01-01','2027-01-01','active')").run(B)
    db.prepare("INSERT INTO notifications (id, org_id, user_id, type, title, message) VALUES ('n_m','org_m',?,'t','t','t')").run(B)
  })

  it('§B1 匿名 ⇒ 401（5 条写）', async () => {
    const cases: Array<[string, 'post' | 'put' | 'delete']> = [
      ['/api/org', 'post'],
      ['/api/org/org_m/members', 'post'],
      ['/api/org/org_m/members/' + B, 'delete'],
      ['/api/org/org_m/notifications/n_m/read', 'put'],
      ['/api/org/org_m/certificates/cert_b', 'delete'],
    ]
    for (const [path, m] of cases) {
      const r = await (request(server) as any)[m](path)
      expect(r.status, `${m.toUpperCase()} ${path} 应 401`).toBe(401)
    }
    // 零副作用
    expect(cnt("SELECT COUNT(*) c FROM certificates WHERE id='cert_b'")).toBe(1)
  })

  it('§B2 非本机构管理员（持 token）⇒ 403 且零副作用', async () => {
    const r = await request(server).delete('/api/org/org_m/certificates/cert_b').set('Authorization', tk(A))
    expect(r.status).toBe(403)
    expect(cnt("SELECT COUNT(*) c FROM certificates WHERE id='cert_b'")).toBe(1)

    const k = await request(server).delete('/api/org/org_m/members/' + B).set('Authorization', tk(A))
    expect(k.status).toBe(403)
    expect(cnt("SELECT COUNT(*) c FROM organization_members WHERE org_id='org_m' AND user_id=?", B)).toBe(1)
  })

  it('§B3 机构管理员保能力', async () => {
    const r = await request(server).delete('/api/org/org_m/certificates/cert_b').set('Authorization', tk(M))
    expect(r.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM certificates WHERE id='cert_b'")).toBe(0)

    const a = await request(server).post('/api/org/org_m/members').set('Authorization', tk(M)).send({ userId: A, role: 'member' })
    expect(a.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM organization_members WHERE org_id='org_m' AND user_id=?", A)).toBe(1)
  })

  it('§B4 建机构：创建者自动成为 admin（body.adminUserId 被忽略）', async () => {
    const r = await request(server).post('/api/org').set('Authorization', tk(A)).send({ name: '新机构', adminUserId: B })
    expect(r.status).toBe(200)
    const orgId = r.body.data.id as string
    expect(cnt("SELECT COUNT(*) c FROM organization_members WHERE org_id=? AND user_id=? AND role='admin'", orgId, A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM organization_members WHERE org_id=? AND user_id=?", orgId, B)).toBe(0)
  })

  it('§B5 跨机构删除被阻断（证书不属于本机构 ⇒ 404 且不删）', async () => {
    seedOrg('org_other', A)
    db.prepare("INSERT INTO certificates (id,user_id,type,issuer,issue_date,expiry_date,status) VALUES ('cert_a',?,'CPR','X','2026-01-01','2027-01-01','active')").run(A)
    // A 是 org_other 的 admin，但 cert_a 属于 A —— 用 org_m 的 id 去删（M 是 org_m admin）
    const r = await request(server).delete('/api/org/org_m/certificates/cert_a').set('Authorization', tk(M))
    expect(r.status).toBe(404)
    expect(cnt("SELECT COUNT(*) c FROM certificates WHERE id='cert_a'")).toBe(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// §C /api/trail + /api/replay
// ─────────────────────────────────────────────────────────────────────────────
describe('§C trail / replay 收紧', () => {
  beforeEach(() => {
    db.prepare("INSERT INTO trail_events (id,title,date,organizer_id) VALUES ('te_m','活动','2026-01-01',?)").run(M)
    db.prepare("INSERT INTO rescue_replays (id, task_id, title) VALUES ('rp_1','t_1','回放')").run()
  })

  it('§C1 匿名写 ⇒ 401', async () => {
    const cases: Array<[string, 'post' | 'put']> = [
      ['/api/trail/experience', 'post'],
      ['/api/trail/events', 'post'],
      ['/api/trail/events/te_m/join', 'post'],
      ['/api/trail/events/te_m/complete', 'put'],
      ['/api/replay/rp_1/like', 'post'],
      ['/api/replay/rp_1/comment', 'post'],
      ['/api/replay/rp_1/bookmark', 'post'],
    ]
    for (const [path, m] of cases) {
      const r = await (request(server) as any)[m](path)
      expect(r.status, `${m.toUpperCase()} ${path} 应 401`).toBe(401)
    }
  })

  it('§C2 完结活动：非组织者 403 且积分不变；组织者本人可完结', async () => {
    // ★ 2026-12-01：完结发分现要求「至少一名非组织者参与者」，故补一名参与者。
    db.prepare("INSERT INTO trail_event_participants (id,event_id,user_id,user_name) VALUES ('tp_m','te_m',?,'A')").run(A)
    const before = col<{ points: number }>('SELECT points FROM users WHERE id=?', M)!.points
    const bad = await request(server).put('/api/trail/events/te_m/complete').set('Authorization', tk(A))
    expect(bad.status).toBe(403)
    expect(col<{ points: number }>('SELECT points FROM users WHERE id=?', M)!.points).toBe(before)

    const ok = await request(server).put('/api/trail/events/te_m/complete').set('Authorization', tk(M))
    expect(ok.status).toBe(200)
    expect(col<{ points: number }>('SELECT points FROM users WHERE id=?', M)!.points).toBe(before + 30)
  })

  it('§C3 experience / comment 身份取自令牌（body.userId 被忽略）', async () => {
    // ★ 2026-12-01：`/trail/experience` 的里程由客户端自报且可无限累加 ⇒ 已收紧为平台管理员专用。
    // 普通用户 403；管理员录入时身份仍取自令牌（body.userId 被忽略）。
    const denied = await request(server).post('/api/trail/experience')
      .set('Authorization', tk(A)).send({ userId: B, distance: 10, elevation: 100 })
    expect(denied.status).toBe(403)
    expect(cnt('SELECT COUNT(*) c FROM user_trails WHERE user_id=?', A)).toBe(0)

    db.prepare('UPDATE users SET is_platform_admin=1 WHERE id=?').run(A)
    const e = await request(server).post('/api/trail/experience')
      .set('Authorization', tk(A)).send({ userId: B, userName: '冒充', distance: 10, elevation: 100 })
    expect(e.status).toBe(200)
    expect(cnt('SELECT COUNT(*) c FROM user_trails WHERE user_id=?', A)).toBe(1)
    expect(cnt('SELECT COUNT(*) c FROM user_trails WHERE user_id=?', B)).toBe(0)

    const c = await request(server).post('/api/replay/rp_1/comment')
      .set('Authorization', tk(A)).send({ userId: B, userName: '冒充', content: 'hi' })
    expect(c.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM replay_comments WHERE replay_id='rp_1' AND user_id=?", A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM replay_comments WHERE replay_id='rp_1' AND user_id=?", B)).toBe(0)
  })

  it('§C4 点赞 / 收藏幂等：同一用户重复点只计一次', async () => {
    for (let i = 0; i < 3; i++) {
      const r = await request(server).post('/api/replay/rp_1/like').set('Authorization', tk(A))
      expect(r.status).toBe(200)
    }
    expect(col<{ like_count: number }>("SELECT like_count FROM rescue_replays WHERE id='rp_1'")!.like_count).toBe(1)

    for (let i = 0; i < 3; i++) {
      await request(server).post('/api/replay/rp_1/bookmark').set('Authorization', tk(A))
    }
    expect(col<{ bookmark_count: number }>("SELECT bookmark_count FROM rescue_replays WHERE id='rp_1'")!.bookmark_count).toBe(1)

    // 另一个用户仍可各计一次
    await request(server).post('/api/replay/rp_1/like').set('Authorization', tk(B))
    expect(col<{ like_count: number }>("SELECT like_count FROM rescue_replays WHERE id='rp_1'")!.like_count).toBe(2)
  })
})
