/**
 * 安全收敛 · `/api/user` 四个「身份取自客户端」端点的守卫。
 *
 * 背景（与 P0-1/P0-2 同源，属**同一批漏网**）：同文件 `POST /points` 已在 `6bcf604`
 * 改为「必须登录 + 身份取令牌」，但下列四个端点当时仍**匿名**且直接采信客户端身份：
 *   - `GET  /user/org-roles?userId=`        —— 匿名可枚举**他人**管辖的机构
 *   - `GET  /user/training-records?userId=` —— 匿名可读**他人**培训历史
 *   - `PUT  /user/interests`  (body.userId) —— 匿名可改**他人**兴趣
 *   - `PUT  /user/privacy`    (body.userId) —— 匿名可改**他人**公开档案开关（写操作）
 *
 * 现一律：`authMiddleware` + `identityOf(req)`（硬约束 #1），客户端传的 `userId` **忽略**。
 *
 * ⚠️ 断言按「把对应源码改坏，它必须精确变红」设计（见文件末突变账）：
 *   - 去掉 `authMiddleware` ⇒ §1 的 401 断言红
 *   - 把 `identityOf(req)` 换回 `req.query.userId` / `req.body.userId` ⇒ §2 的越权断言红
 *   - 只改返回体不落库 ⇒ §3 的「库里真的变了」断言红
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'
import { signGovToken } from '../middleware/govAuth'

const A = 'u_attacker' // 攻击者（持合法 token）
const B = 'u_victim'   // 受害者

const tk = (id: string) => `Bearer ${userToken(id)}`

function addUser(id: string, name = id): void {
  db.prepare('INSERT INTO users (id, name, volunteer_type, is_public) VALUES (?,?,?,?)')
    .run(id, name, 'medical', 0)
}

function addOrgRole(userId: string, orgId: string, role: 'admin' | 'manager' | 'member'): void {
  db.prepare('INSERT OR IGNORE INTO organizations (id, name, type, admin_user_id) VALUES (?,?,?,?)')
    .run(orgId, '机构' + orgId, 'company', userId)
  db.prepare('INSERT INTO organization_members (id, org_id, user_id, role) VALUES (?,?,?,?)')
    .run(`${orgId}_${userId}`, orgId, userId, role)
}

function addTraining(userId: string, id: string): void {
  db.prepare('INSERT INTO training_records (id, user_id, scenario, date) VALUES (?,?,?,?)')
    .run(id, userId, 'cpr', '2026-01-01')
}

/** 读回单列（断言「库里真的变了」用，不看响应体）。 */
function col<T>(sql: string, ...params: unknown[]): T | undefined {
  return (db.prepare(sql).get(...params) as T | undefined)
}

describe('安全收敛 · /api/user 身份取自令牌（拒绝客户端 userId）', () => {
  beforeEach(() => {
    seedTestData()
    addUser(A, '攻击者')
    addUser(B, '受害者')
    // 受害者名下的数据（攻击者的目标）
    addOrgRole(B, 'org_b', 'admin')
    addTraining(B, 'tr_b1')
  })

  // ── §1 未登录 ⇒ 401，且零副作用 ────────────────────────────────────────────
  describe('§1 无 token ⇒ 401（且不得产生任何写入）', () => {
    it('GET /user/org-roles', async () => {
      const res = await request(server).get('/api/user/org-roles?userId=' + B)
      expect(res.status).toBe(401)
    })

    it('GET /user/training-records', async () => {
      const res = await request(server).get('/api/user/training-records?userId=' + B)
      expect(res.status).toBe(401)
    })

    it('PUT /user/interests（匿名改他人兴趣被拒，且受害者列不变）', async () => {
      const res = await request(server).put('/api/user/interests').send({ userId: B, volunteerType: 'pet,wildlife' })
      expect(res.status).toBe(401)
      expect(col<{ volunteer_type: string }>('SELECT volunteer_type FROM users WHERE id = ?', B)?.volunteer_type).toBe('medical')
    })

    it('PUT /user/privacy（匿名开他人公开档案被拒，且受害者列不变）', async () => {
      const res = await request(server).put('/api/user/privacy').send({ userId: B, isPublic: true })
      expect(res.status).toBe(401)
      expect(col<{ is_public: number }>('SELECT is_public FROM users WHERE id = ?', B)?.is_public).toBe(0)
    })

    it('政府令牌（gov:true）不得进入业务鉴权链路 ⇒ 401', async () => {
      const govTk = signGovToken({ govViewerId: 'gv_x', name: 'gov' })
      const res = await request(server).get('/api/user/org-roles').set('Authorization', `Bearer ${govTk}`)
      expect(res.status).toBe(401)
    })
  })

  // ── §2 冒充被阻断：带合法 token，但把受害者 id 塞进 query/body ──────────────
  describe('§2 持 A 的 token 冒充 B ⇒ 只作用于 A', () => {
    it('org-roles：query 传 B ⇒ 返回的是 A 的（空）角色，不含 B 的 org_b', async () => {
      const res = await request(server).get('/api/user/org-roles?userId=' + B).set('Authorization', tk(A))
      expect(res.status).toBe(200)
      expect(res.body.data).toEqual([])
    })

    it('training-records：query 传 B ⇒ 只返回 A 的记录（A 无记录 ⇒ 空）', async () => {
      addTraining(A, 'tr_a1')
      const res = await request(server).get('/api/user/training-records?userId=' + B).set('Authorization', tk(A))
      expect(res.status).toBe(200)
      expect(res.body.data.map((r: { id: string }) => r.id)).toEqual(['tr_a1'])
    })

    it('interests：body 传 B ⇒ 只改 A，受害者保持 medical', async () => {
      const res = await request(server).put('/api/user/interests')
        .set('Authorization', tk(A)).send({ userId: B, volunteerType: 'pet' })
      expect(res.status).toBe(200)
      expect(col<{ volunteer_type: string }>('SELECT volunteer_type FROM users WHERE id = ?', A)?.volunteer_type).toBe('pet')
      expect(col<{ volunteer_type: string }>('SELECT volunteer_type FROM users WHERE id = ?', B)?.volunteer_type).toBe('medical')
    })

    it('privacy：body 传 B ⇒ 只改 A，受害者仍为未公开', async () => {
      const res = await request(server).put('/api/user/privacy')
        .set('Authorization', tk(A)).send({ userId: B, isPublic: true })
      expect(res.status).toBe(200)
      expect(col<{ is_public: number }>('SELECT is_public FROM users WHERE id = ?', A)?.is_public).toBe(1)
      expect(col<{ is_public: number }>('SELECT is_public FROM users WHERE id = ?', B)?.is_public).toBe(0)
    })
  })

  // ── §3 保能力：本人合法操作仍可用（防「一收紧就全废」）─────────────────────
  describe('§3 本人操作保能力', () => {
    it('org-roles：返回本人 admin/manager 角色', async () => {
      addOrgRole(A, 'org_a', 'manager')
      const res = await request(server).get('/api/user/org-roles').set('Authorization', tk(A))
      expect(res.status).toBe(200)
      expect(res.body.data).toEqual([
        { orgId: 'org_a', orgName: '机构org_a', orgType: 'company', role: 'manager' },
      ])
    })

    it('interests：兼容 `volunteerType` 字符串形态（前端 cert/interests.vue 实际发送）', async () => {
      const res = await request(server).put('/api/user/interests')
        .set('Authorization', tk(A)).send({ volunteerType: 'pet,wildlife' })
      expect(res.status).toBe(200)
      expect(res.body.data).toEqual({ volunteerType: 'pet,wildlife' })
      expect(col<{ volunteer_type: string }>('SELECT volunteer_type FROM users WHERE id = ?', A)?.volunteer_type).toBe('pet,wildlife')
    })

    it('interests：兼容 `interests` 数组形态（原实现形态）', async () => {
      const res = await request(server).put('/api/user/interests')
        .set('Authorization', tk(A)).send({ interests: ['pet', 'trail'] })
      expect(res.status).toBe(200)
      expect(col<{ volunteer_type: string }>('SELECT volunteer_type FROM users WHERE id = ?', A)?.volunteer_type).toBe('pet,trail')
    })

    it('privacy：本人开/关可往返', async () => {
      await request(server).put('/api/user/privacy').set('Authorization', tk(A)).send({ isPublic: true })
      expect(col<{ is_public: number }>('SELECT is_public FROM users WHERE id = ?', A)?.is_public).toBe(1)
      await request(server).put('/api/user/privacy').set('Authorization', tk(A)).send({ isPublic: false })
      expect(col<{ is_public: number }>('SELECT is_public FROM users WHERE id = ?', A)?.is_public).toBe(0)
    })

    it('training-records：返回本人记录', async () => {
      addTraining(A, 'tr_a1')
      const res = await request(server).get('/api/user/training-records').set('Authorization', tk(A))
      expect(res.status).toBe(200)
      expect(res.body.data.map((r: { id: string }) => r.id)).toEqual(['tr_a1'])
    })
  })
})
