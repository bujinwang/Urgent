/**
 * 微信凭证缺失时的「模拟分支」加固（安全收敛 G）
 *
 * 缺陷（修复前，生产形态 `NODE_ENV=production` 且未配置 `WECHAT_APPID/SECRET`）：
 * ```
 * POST /api/auth/wechat-login {"code":"attacker_chosen_code"}
 * → 200, openid=dev_attacker, 192 字节 JWT
 * GET  /api/auth/me (带该 token) → 200, id=dev_attacker
 * ```
 * 即**任何人输入任意 code 即可自选身份拿到业务令牌**（身份 = `dev_<code 前 8 位>`）。
 * 同一 mock 还让 `getWechatAccessToken()` 返回 `dev_...` ⇒ 推送发送分支假报成功
 * ⇒ AED 求助的「推送失败 → 短信降级」**永不触发**，责任人收不到任何通知。
 *
 * 修法：模拟分支**仅限非生产**；生产缺失凭证时登录 503、推送报 `not_configured`。
 *
 * 独立成文件：需在 `NODE_ENV=production` 下**重新加载模块**，故不引入 `setup.ts`（那会把
 * `NODE_ENV` 留在测试形态）。与 `jwt-secret.test.ts` 同范式。
 */
import { describe, it, expect, afterEach, afterAll, beforeEach, vi } from 'vitest'
import os from 'os'
import path from 'path'
import fs from 'fs'
import type { Server } from 'http'

const ENV_KEYS = [
  'DB_PATH', 'NODE_ENV', 'JWT_SECRET', 'GOV_JWT_SECRET',
  'WECHAT_APPID', 'WECHAT_SECRET',
] as const
const ORIG: Record<string, string | undefined> = {}
for (const k of ENV_KEYS) ORIG[k] = process.env[k]

const TMP = path.join(os.tmpdir(), `jiujiaxia-wx-${process.pid}-${Date.now()}.db`)
const servers: Server[] = []

/** 以指定 env 重新加载 app（全新模块图 ⇒ 重新求值 config.ts 的常量）。 */
async function loadApp(env: Record<string, string>): Promise<import('express').Express> {
  for (const k of ENV_KEYS) delete process.env[k]
  process.env.DB_PATH = TMP
  process.env.NODE_ENV = 'development'
  process.env.JWT_SECRET = 'wx-test-secret'
  process.env.GOV_JWT_SECRET = 'wx-test-gov-secret'
  Object.assign(process.env, env)
  vi.resetModules()
  const appMod = await import('../app')
  return appMod.default
}

function serve(app: import('express').Express): Server {
  const s = app.listen(0, '127.0.0.1')
  servers.push(s)
  return s
}

beforeEach(() => { vi.resetModules() })

afterEach(() => {
  while (servers.length) servers.pop()!.close()
  for (const k of ENV_KEYS) {
    if (ORIG[k] === undefined) delete process.env[k]
    else process.env[k] = ORIG[k] as string
  }
})

afterAll(() => {
  for (const f of [TMP, TMP + '-wal', TMP + '-shm', TMP + '-journal']) {
    try { fs.unlinkSync(f) } catch { /* ignore */ }
  }
})

describe('生产环境未配置微信凭证 ⇒ 拒绝模拟身份', () => {
  it('★ 任意 code 不得换到业务令牌（503，且零用户落库）', async () => {
    const request = (await import('supertest')).default
    const app = await loadApp({ NODE_ENV: 'production' })
    const srv = serve(app)
    const db = (await import('../db')).default

    const before = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
    const res = await request(srv).post('/api/auth/wechat-login').send({ code: 'attacker_chosen_code' })

    expect(res.status).toBe(503)
    expect(res.body.code).toBe(-1)
    // 不得签发令牌、不得创建用户
    expect(res.body.data).toBeUndefined()
    const after = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
    expect(after).toBe(before)
  })

  it('★ 推送未配置 ⇒ sendPushToUser 报 not_configured（而非假成功）', async () => {
    await loadApp({ NODE_ENV: 'production' })
    const push = await import('../services/pushService')
    const db = (await import('../db')).default

    db.prepare('INSERT INTO users (id, name, avatar, tier, points, city, volunteer_id, certifications, rescue_count) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('u_wx_probe', '探针', '侠', 'bronze', 0, '', 'XX-PROBE', '[]', 0)
    db.prepare('INSERT INTO push_subscriptions (id, user_id, template_id, accepted) VALUES (?,?,?,?)')
      .run('ps_wx_probe', 'u_wx_probe', push.PUSH_TEMPLATES.aedCustodianRequest, 1)

    const r = await push.sendPushToUser('u_wx_probe', {
      templateId: push.PUSH_TEMPLATES.aedCustodianRequest,
      data: { thing1: { value: 'AED 求助' } },
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('not_configured')
  })

  it('★ 管理员群发推送 ⇒ 503（不假报「已发送」）', async () => {
    const request = (await import('supertest')).default
    const app = await loadApp({ NODE_ENV: 'production' })
    const srv = serve(app)
    const db = (await import('../db')).default
    const { signToken } = await import('../middleware/auth')

    db.prepare('INSERT INTO users (id, name, avatar, tier, points, city, volunteer_id, certifications, rescue_count, is_platform_admin) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run('u_wx_admin', '管理员', '侠', 'bronze', 0, '', 'XX-ADM', '[]', 0, 1)
    db.prepare('INSERT INTO push_subscriptions (id, user_id, template_id, accepted) VALUES (?,?,?,?)')
      .run('ps_wx_admin', 'u_wx_admin', 'tpl_new_mission', 1)

    const token = signToken({ userId: 'u_wx_admin' })
    const res = await request(srv)
      .post('/api/push/send')
      .set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(503)
    expect(res.body.message).toContain('推送未配置')
  })
})

describe('非生产环境保留模拟分支（开发/测试可用）', () => {
  it('development 未配置 ⇒ 仍可模拟登录（既有开发体验不变）', async () => {
    const request = (await import('supertest')).default
    const app = await loadApp({ NODE_ENV: 'development' })
    const srv = serve(app)
    const res = await request(srv).post('/api/auth/wechat-login').send({ code: 'dev_code_xyz' })
    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.data.openid).toBe('dev_dev_code')
    expect(res.body.data.token).toBeTruthy()
  })

  it('development 未配置 ⇒ 推送仍走模拟成功（既有测试契约不变）', async () => {
    await loadApp({ NODE_ENV: 'development' })
    const push = await import('../services/pushService')
    const db = (await import('../db')).default

    db.prepare('INSERT INTO users (id, name, avatar, tier, points, city, volunteer_id, certifications, rescue_count) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('u_wx_dev', '开发', '侠', 'bronze', 0, '', 'XX-DEV', '[]', 0)
    db.prepare('INSERT INTO push_subscriptions (id, user_id, template_id, accepted) VALUES (?,?,?,?)')
      .run('ps_wx_dev', 'u_wx_dev', push.PUSH_TEMPLATES.aedCustodianRequest, 1)

    const r = await push.sendPushToUser('u_wx_dev', {
      templateId: push.PUSH_TEMPLATES.aedCustodianRequest,
      data: { thing1: { value: 'AED 求助' } },
    })
    expect(r.ok).toBe(true)
  })
})

describe('生产环境已配置微信凭证 ⇒ 真实调用（不回落到 mock）', () => {
  it('★ 配置了 APPID/SECRET 时走真实 jscode2session；上游报错则登录失败', async () => {
    const request = (await import('supertest')).default
    const app = await loadApp({
      NODE_ENV: 'production',
      WECHAT_APPID: 'wx_real_appid',
      WECHAT_SECRET: 'real_secret',
    })
    const srv = serve(app)

    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({ errcode: 40029, errmsg: 'invalid code' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(srv).post('/api/auth/wechat-login').send({ code: 'bogus' })
    // 已配置 ⇒ 走真实网络（不被 mock 分支短路）；上游拒绝 ⇒ 500 + 不签发令牌
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('jscode2session')
    expect(res.status).toBe(500)
    expect(res.body.data).toBeUndefined()

    vi.unstubAllGlobals()
  })
})
