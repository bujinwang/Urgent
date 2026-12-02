/**
 * 第三层审计 · `GET /api/aed/:id/custodian-alerts/:alertId` 的 IDOR 修复守卫（2026-12-01）。
 *
 * 缺陷：该端点此前**只校验登录**，不校验调用者与告警的关系 ⇒ 任意登录用户只要
 * 猜到/遍历 `alertId` 即可读取**他人**的求助记录（求助者姓名、责任人姓名、SLA、解锁状态）。
 * 实测：攻击者拿到 200 与完整记录。
 *
 * 现判据：**求助者本人 ∨ 该 AED 责任人 ∨ 平台管理员**；无权返回 **404**
 * （刻意不用 403 —— 避免向枚举者泄漏「该 alertId 存在」）。
 *
 * ⚠️ 突变：删掉 `!isRequester && !isCustodian && !isPlatformAdminUser` 那行 ⇒ §1 变红。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db, makeAdmin } from './setup'

const A = 'u_attacker'
const B = 'u_victim'
const M = 'u_manager'

const tk = (id: string) => `Bearer ${userToken(id)}`
const url = '/api/aed/aed_001/custodian-alerts/alert_x'

function addUser(id: string, name = id): void {
  db.prepare('INSERT INTO users (id, name) VALUES (?,?)').run(id, name)
}

beforeEach(() => {
  seedTestData()
  addUser(A, '攻击者')
  addUser(B, '求助者')
  addUser(M, '责任人')
  db.prepare("INSERT INTO aed_managers (id, aed_id, user_id, user_name, role) VALUES ('am_m','aed_001',?,'责任人','primary')").run(M)
  db.prepare(`INSERT INTO aed_custodian_alerts
    (id, aed_id, requester_user_id, requester_user_name, requester_user_phone,
     custodian_user_id, custodian_name, custodian_phone_snapshot, status,
     notify_time_ms, sla_deadline_ms, created_at, updated_at)
    VALUES ('alert_x','aed_001',?,'求助者','13900002222',
            ?,'求助者','13900002222','pending', 0, 0, 0, 0)`).run(B, B)
})

describe('custodian-alert 归属校验（IDOR）', () => {
  it('§1 无关用户（持合法 token）⇒ 404（不泄漏记录存在性）', async () => {
    const res = await request(server).get(url).set('Authorization', tk(A))
    expect(res.status).toBe(404)
    // 关键：响应体不得含求助者姓名
    expect(JSON.stringify(res.body)).not.toContain('求助者')
  })

  it('§2 求助者本人 ⇒ 200', async () => {
    const res = await request(server).get(url).set('Authorization', tk(B))
    expect(res.status).toBe(200)
    expect(res.body.data.id).toBe('alert_x')
  })

  it('§3 该 AED 责任人 ⇒ 200', async () => {
    const res = await request(server).get(url).set('Authorization', tk(M))
    expect(res.status).toBe(200)
  })

  it('§4 平台管理员 ⇒ 200', async () => {
    makeAdmin(A)
    const res = await request(server).get(url).set('Authorization', tk(A))
    expect(res.status).toBe(200)
  })

  it('§5 未登录 ⇒ 401', async () => {
    const res = await request(server).get(url)
    expect(res.status).toBe(401)
  })

  it('§6 revoke-consent 同样拒绝无关用户（403）', async () => {
    const res = await request(server)
      .post(url + '/revoke-consent')
      .set('Authorization', tk(A))
      .send({ consentGranted: false })
    expect(res.status).toBe(403)
  })
})
