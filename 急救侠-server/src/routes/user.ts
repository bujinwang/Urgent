import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error, UserProfile, Stats } from '../types'
import { optionalAuth, authMiddleware, identityOf } from '../middleware/auth'
import type { AuthPayload } from '../middleware/auth'
import type { UserRow, StatRow, OrgRoleRow, TrainingRecordRow } from '../types/rows'

export const userRouter = Router()

userRouter.get('/profile', optionalAuth, (req, res) => {
  try {
    // 身份取自令牌（userId 优先）；未登录时保持既有行为（回退首个用户）
    const a = (req as { auth?: AuthPayload }).auth
    const userId = a ? (a.userId || a.openid || '') : ''
    const row = userId
      ? (get<UserRow>('SELECT * FROM users WHERE id = ?', userId))
      : (get<UserRow>('SELECT * FROM users LIMIT 1'))
    if (!row) return res.json(error('用户不存在'))
    const user: UserProfile = {
      id: row.id, name: row.name, avatar: row.avatar,
      tier: row.tier, points: row.points, city: row.city,
      volunteerId: row.volunteer_id,
      certifications: JSON.parse(row.certifications),
      rescueCount: row.rescue_count,
    }
    res.json(success(user))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

userRouter.get('/stats', (_req, res) => {
  try {
    const row = get<StatRow>('SELECT * FROM stats WHERE id = 1')
    if (!row) return res.json(error('统计数据不存在'))
    const stats: Stats = {
      certifiedRescuers: row.certified_rescuers,
      networkedAeds: row.networked_aeds,
      monthlyRescues: row.monthly_rescues,
      onlineVolunteers: row.online_volunteers,
      aedsWithin1km: row.aeds_within_1km,
    }
    res.json(success(stats))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/**
 * GET /api/user/org-roles — 调用者本人在哪些机构任 admin / manager。
 *
 * ★ 安全收敛：此前**匿名**且身份取 `?userId=` ⇒ 任何人可枚举他人管辖的机构。
 * 现改为：必须登录 + 身份取自令牌（硬约束 #1）。`?userId=` 即使传入也**一律忽略**。
 */
userRouter.get('/org-roles', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const rows = all<OrgRoleRow>(`
      SELECT om.org_id, om.role, o.name as org_name, o.type as org_type
      FROM organization_members om
      JOIN organizations o ON o.id = om.org_id
      WHERE om.user_id = ? AND om.role IN ('admin', 'manager')
    `, userId)
    const roles = rows.map(r => ({
      orgId: r.org_id, orgName: r.org_name, orgType: r.org_type, role: r.role,
    }))
    res.json(success(roles))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/**
 * GET /api/user/training-records — 调用者本人的培训记录（不含证书）。
 *
 * ★ 安全收敛：此前**匿名**且身份取 `?userId=` ⇒ 任何人可读取他人培训历史。
 * 现改为：必须登录 + 身份取自令牌（硬约束 #1）。
 */
userRouter.get('/training-records', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const rows = all<TrainingRecordRow>('SELECT * FROM training_records WHERE user_id = ? ORDER BY date DESC LIMIT 30', userId)
    res.json(success(rows.map((r: TrainingRecordRow) => ({
      id: r.id, scenario: r.scenario, date: r.date,
      organizerName: r.organizer_name, drillId: r.drill_id, notes: r.notes,
    }))))
  } catch (e: any) { res.status(500).json(error(e.message || '服务器错误')) }
})

/**
 * PUT /api/user/interests — 更新**调用者本人**的志愿兴趣方向。
 *
 * ★ 安全收敛：此前**匿名**且身份取 `req.body.userId` ⇒ 任何人可改他人兴趣。
 * 现改为：必须登录 + 身份取自令牌（硬约束 #1）；body 里的 `userId` 一律忽略。
 *
 * 兼容两种既有入参形态：`interests: string[]`（原实现）与 `volunteerType: string`
 * （`pages/cert/interests.vue` 实际发送的形态）。两者合并去空后写入同一列。
 */
userRouter.put('/interests', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { interests, volunteerType } = req.body || {}
    const parts: string[] = Array.isArray(interests)
      ? interests.map((v: unknown) => String(v))
      : String(volunteerType || '').split(',')
    const vt = parts.map(s => s.trim()).filter(Boolean).join(',')
    db.prepare('UPDATE users SET volunteer_type = ? WHERE id = ?').run(vt, userId)
    res.json(success({ volunteerType: vt }, '兴趣已更新'))
  } catch (e: any) { res.status(500).json(error(e.message || '服务器错误')) }
})

/**
 * PUT /api/user/privacy — 开关**调用者本人**的公开档案。
 *
 * ★ 安全收敛：此前**匿名**且身份取 `req.body.userId` ⇒ 任何人可把他人档案改成公开
 * （写操作，且 `users.is_public` 直接决定「附近的人」等功能的可见性）。
 * 现改为：必须登录 + 身份取自令牌（硬约束 #1）。
 */
userRouter.put('/privacy', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { isPublic } = req.body || {}
    db.prepare('UPDATE users SET is_public = ? WHERE id = ?').run(isPublic ? 1 : 0, userId)
    res.json(success({ isPublic: !!isPublic }, isPublic ? '已开启公开档案' : '已关闭公开档案'))
  } catch (e: any) { res.status(500).json(error(e.message || '服务器错误')) }
})

/**
 * 增加积分（安全收敛 F3）
 *
 * 此前**无鉴权且身份取 `SELECT * FROM users LIMIT 1`** —— 匿名请求即可给
 * 「表里第一个用户」加积分并改等级。现改为：必须登录 + 身份取自令牌。
 */
userRouter.post('/points', authMiddleware, (req, res) => {
  try {
    const a = (req as { auth?: AuthPayload }).auth
    const userId = a && (a.userId || a.openid)
    if (!userId) return res.status(401).json(error('未登录'))

    // ★★ 自作用可刷（2026-12-01）：此前只校验「登录」，但 `amount` 取自 body
    // ⇒ **任何登录用户都能给自己加任意分**（实测一次 POST 加 999999 分并直升钻石），
    // 直接污染排行榜与等级。加分的正当来源是系统发放 / 机构操作，不是用户自报。
    // 本端点**无任何前端调用方**（`api/user.ts` 的 `awardPointsApi` 本身无人调用）
    // ⇒ 收紧为平台管理员专用。
    const admin = get<{ is_platform_admin: number }>('SELECT is_platform_admin FROM users WHERE id = ?', userId)
    if (!admin?.is_platform_admin) {
      return res.status(403).json(error('仅平台管理员可调整积分'))
    }

    const { amount, reason } = req.body
    const row = get<UserRow>('SELECT * FROM users WHERE id = ?', userId)
    if (!row) return res.json(error('用户不存在'))
    const newPoints = row.points + (amount || 0)
    let newTier = row.tier
    if (newPoints >= 5000) newTier = 'diamond'
    else if (newPoints >= 2500) newTier = 'gold'
    else if (newPoints >= 1000) newTier = 'silver'
    db.prepare('UPDATE users SET points = ?, tier = ? WHERE id = ?').run(newPoints, newTier, row.id)
    res.json(success({ points: newPoints, tier: newTier, reason }, '积分更新成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})
