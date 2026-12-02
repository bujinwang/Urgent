/**
 * 安全收敛 · 审计报告 §3.2「其余匿名写端点」修复守卫（2026-12-01）。
 *
 * 覆盖 6 条此前**匿名可打**的写端点：
 *   - `POST /api/animals`（建档案，body.createdBy 可伪造）
 *   - `POST /api/animals/:id/care` / `:id/health`（body.userId 可伪造）
 *   - `POST /api/wildlife/report`（body.userId 可伪造 + 分类可绕过兴趣校验）
 *   - `POST /api/learn/progress`（匿名可改**全局共享**课程行）
 *
 * ⚠️ 断言按「把对应源码改坏必须精确变红」设计：
 *   - 去掉 `authMiddleware` ⇒ §1 的 401 断言红
 *   - 把 `identityOf(req)` 换回 `req.body.userId` ⇒ §2 的「受害者零变化」断言红
 *   - 去掉分类白名单 ⇒ §3 的「未知分类被拒」断言红
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'

const A = 'u_attacker'
const B = 'u_victim'
const PET = 'u_pet'       // 仅 pet 兴趣
const WILD = 'u_wild'     // wildlife 兴趣

const tk = (id: string) => `Bearer ${userToken(id)}`
const cnt = (sql: string, ...p: unknown[]) =>
  (db.prepare(sql).get(...p) as { c: number } | undefined)?.c ?? 0

function addUser(id: string, volunteerType: string): void {
  db.prepare('INSERT INTO users (id, name, volunteer_type) VALUES (?,?,?)').run(id, id, volunteerType)
}

beforeEach(() => {
  seedTestData()
  addUser(A, 'pet,wildlife')
  addUser(B, 'pet,wildlife')
  addUser(PET, 'pet')
  addUser(WILD, 'wildlife')
})

describe('§1 匿名写 ⇒ 401（且零副作用）', () => {
  it('POST /api/animals', async () => {
    const before = cnt('SELECT COUNT(*) c FROM stray_animals')
    const r = await request(server).post('/api/animals').send({ species: '猫' })
    expect(r.status).toBe(401)
    expect(cnt('SELECT COUNT(*) c FROM stray_animals')).toBe(before)
  })

  it('POST /api/animals/:id/care', async () => {
    db.prepare("INSERT INTO stray_animals (id,name,species) VALUES ('sa_1','a','猫')").run()
    const r = await request(server).post('/api/animals/sa_1/care').send({ userId: B, description: 'x' })
    expect(r.status).toBe(401)
    expect(cnt("SELECT COUNT(*) c FROM animal_care_records WHERE animal_id='sa_1'")).toBe(0)
  })

  it('POST /api/animals/:id/health', async () => {
    db.prepare("INSERT INTO stray_animals (id,name,species) VALUES ('sa_1','a','猫')").run()
    const r = await request(server).post('/api/animals/sa_1/health').send({ userId: B, findings: 'x' })
    expect(r.status).toBe(401)
    expect(cnt("SELECT COUNT(*) c FROM animal_health_records WHERE animal_id='sa_1'")).toBe(0)
  })

  it('POST /api/wildlife/report', async () => {
    const r = await request(server).post('/api/wildlife/report').send({ userId: B, species: '鹿' })
    expect(r.status).toBe(401)
    expect(cnt('SELECT COUNT(*) c FROM wildlife_reports')).toBe(0)
  })

  it('POST /api/learn/progress', async () => {
    const before = (db.prepare("SELECT progress FROM courses WHERE id='course_001'").get() as { progress: number }).progress
    const r = await request(server).post('/api/learn/progress').send({ courseId: 'course_001', progress: 1 })
    expect(r.status).toBe(401)
    expect((db.prepare("SELECT progress FROM courses WHERE id='course_001'").get() as { progress: number }).progress).toBe(before)
  })
})

describe('§2 身份取自令牌（body 里的 userId/createdBy 被忽略）', () => {
  it('animals 建档：createdBy 取自令牌', async () => {
    const r = await request(server).post('/api/animals')
      .set('Authorization', tk(A)).send({ species: '猫', createdBy: B })
    expect(r.status).toBe(200)
    const id = r.body.data.id as string
    expect(cnt('SELECT COUNT(*) c FROM stray_animals WHERE id=? AND created_by=?', id, A)).toBe(1)
    expect(cnt('SELECT COUNT(*) c FROM stray_animals WHERE id=? AND created_by=?', id, B)).toBe(0)
  })

  it('animals care：user_id 取自令牌', async () => {
    db.prepare("INSERT INTO stray_animals (id,name,species) VALUES ('sa_1','a','猫')").run()
    const r = await request(server).post('/api/animals/sa_1/care')
      .set('Authorization', tk(A)).send({ userId: B, userName: '冒充', description: 'x' })
    expect(r.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM animal_care_records WHERE animal_id='sa_1' AND user_id=?", A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM animal_care_records WHERE animal_id='sa_1' AND user_id=?", B)).toBe(0)
  })

  it('animals health：user_id 取自令牌', async () => {
    db.prepare("INSERT INTO stray_animals (id,name,species) VALUES ('sa_1','a','猫')").run()
    const r = await request(server).post('/api/animals/sa_1/health')
      .set('Authorization', tk(A)).send({ userId: B, findings: 'x' })
    expect(r.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM animal_health_records WHERE animal_id='sa_1' AND user_id=?", A)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM animal_health_records WHERE animal_id='sa_1' AND user_id=?", B)).toBe(0)
  })

  it('wildlife report：user_id 取自令牌', async () => {
    const r = await request(server).post('/api/wildlife/report')
      .set('Authorization', tk(WILD)).send({ userId: B, userName: '冒充', species: '鹿' })
    expect(r.status).toBe(200)
    expect(cnt("SELECT COUNT(*) c FROM wildlife_reports WHERE user_id=?", WILD)).toBe(1)
    expect(cnt("SELECT COUNT(*) c FROM wildlife_reports WHERE user_id=?", B)).toBe(0)
  })
})

describe('§3 wildlife 分类校验不可绕过', () => {
  it('未知分类被拒（此前传 category=xxx 可跳过兴趣校验）', async () => {
    const r = await request(server).post('/api/wildlife/report')
      .set('Authorization', tk(WILD)).send({ category: 'bogus', species: '鹿' })
    expect(r.body.code).toBe(-1)
    expect(r.body.message).toContain('不支持')
    expect(cnt('SELECT COUNT(*) c FROM wildlife_reports')).toBe(0)
  })

  it('wildlife 分类需要 wildlife 兴趣（pet-only 用户被拒）', async () => {
    const r = await request(server).post('/api/wildlife/report')
      .set('Authorization', tk(PET)).send({ category: 'wildlife', species: '鹿' })
    expect(r.body.code).toBe(-1)
    expect(cnt('SELECT COUNT(*) c FROM wildlife_reports')).toBe(0)
  })

  it('pet 分类对 pet 兴趣用户放行', async () => {
    const r = await request(server).post('/api/wildlife/report')
      .set('Authorization', tk(PET)).send({ category: 'pet', species: '猫' })
    expect(r.body.code).toBe(0)
    expect(cnt('SELECT COUNT(*) c FROM wildlife_reports WHERE user_id=?', PET)).toBe(1)
  })
})
