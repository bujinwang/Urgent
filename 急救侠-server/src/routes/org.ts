import { Router } from 'express'
import db, { get, all } from '../db'
import {
  success, error,
  Organization, OrgMember, Certificate, CertificateInput, OrgDashboard,
} from '../types'
import type {
  CountRow, StatusCountRow, OrganizationRow, OrgMemberJoinedRow,
  CertificateJoinedRow, NotificationRow, UserNameRow,
} from '../types/rows'
import type { ActivityType, OrgServiceHoursView, ServiceHoursBreakdownItem } from '../types'
import { authMiddleware, identityOf } from '../middleware/auth'
import { COUNTING_WHERE } from '../services/serviceLog'

export const orgRouter = Router()

const ACTIVITY_TYPES: readonly string[] = ['rescue_task', 'drill', 'training', 'aed_checkin', 'manual']

/**
 * 机构管理类端点统一守卫：**调用者必须是该机构的 admin / manager**。
 *
 * ★ 安全收敛（2026-12-01）：本文件此前只有 `GET /:id/service-hours` 与 `POST /:id/certificates`
 * 带鉴权，其余 5 条写操作**匿名可打** —— 可匿名建机构并自封 admin、把人拉进/踢出任意机构、
 * 删除任意证书。现在统一要求「已登录 ∧ 本机构 admin/manager」。
 *
 * @returns `true` 表示已拒绝并写好响应，调用方应立即 `return`。
 */
function denyUnlessOrgManager(req: Parameters<typeof authMiddleware>[0], res: Parameters<typeof authMiddleware>[1], orgId: string): boolean {
  const callerId = identityOf(req)
  if (!callerId) { res.status(401).json(error('未登录')); return true }
  const membership = get<{ role: string }>(
    'SELECT role FROM organization_members WHERE org_id = ? AND user_id = ?',
    orgId, callerId
  )
  if (!membership || (membership.role !== 'admin' && membership.role !== 'manager')) {
    res.status(403).json(error('仅本机构的机构管理员可执行此操作'))
    return true
  }
  return false
}

/* ──── Organization ──── */

// GET /api/org/:id — org info + dashboard
orgRouter.get('/:id', (req, res) => {
  try {
    const org = get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', req.params.id)
    if (!org) return res.json(error('机构不存在'))

    const members = get<CountRow>('SELECT COUNT(*) as cnt FROM organization_members WHERE org_id = ?', req.params.id)
    const certs = all<StatusCountRow>(
      "SELECT status, COUNT(*) as cnt FROM certificates WHERE user_id IN (SELECT user_id FROM organization_members WHERE org_id = ?) GROUP BY status",
      req.params.id
    )

    let active = 0, expiring = 0, expired = 0
    for (const c of certs) {
      if (c.status === 'active') active = c.cnt
      else if (c.status === 'expiring') expiring = c.cnt
      else if (c.status === 'expired') expired = c.cnt
    }

    const dash: OrgDashboard = {
      org: { id: org.id, name: org.name, type: org.type, adminUserId: org.admin_user_id, createdAt: org.created_at },
      totalMembers: members!.cnt,
      activeCertificates: active,
      expiringCertificates: expiring,
      expiredCertificates: expired,
    }
    res.json(success(dash))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/**
 * `GET /api/org/:id/service-hours` —— 机构侧服务时长汇总（★ T05 / §4.3 #6）。
 *
 * 鉴权（**本文件唯一带鉴权的端点**）：`authMiddleware`（401）+ **内联 admin/manager 校验**（403）。
 * **归属判定**：调用者对该机构的 `organization_members.role` 必须是 `admin`/`manager`。
 *
 * ⚠️ **机构隔离（T11）**：汇总按台账的 `l.org_id = :id`（D-7 写入的确定性归属）过滤
 * ⇒ **跨机构成员绝不出现**（也绝不"全量"），且同一用户多机构**只计入其一**、不翻倍。
 * ⚠️ 计入口径**复用** `serviceLog.COUNTING_WHERE`（已闭合 ∧ `is_drill=0` ∧ `confirmed`），杜绝口径漂移。
 *
 * 入参：`page?` / `pageSize?` / `activityType?`（结构对齐 §4.3 #1，`items` 为**按成员**汇总）。
 * 状态码：200 / 401（未登录）/ 403（非本机构 admin/manager）/ 404（机构不存在）。
 */
orgRouter.get('/:id/service-hours', authMiddleware, (req, res) => {
  try {
    const orgId = req.params.id
    const callerId = (req as any).auth?.userId || (req as any).auth?.openid || ''

    const org = get<{ id: string }>('SELECT id FROM organizations WHERE id = ?', orgId)
    if (!org) return res.status(404).json(error('机构不存在'))

    const membership = get<{ role: string }>(
      'SELECT role FROM organization_members WHERE org_id = ? AND user_id = ?',
      orgId, callerId
    )
    if (!membership || (membership.role !== 'admin' && membership.role !== 'manager')) {
      return res.status(403).json(error('无权查看该机构服务时长'))
    }

    const page = Math.max(1, Math.floor(Number(req.query.page) || 1))
    const pageSize = Math.max(1, Math.floor(Number(req.query.pageSize) || 50))
    const rawType = String(req.query.activityType ?? '')
    const activityType = ACTIVITY_TYPES.includes(rawType) ? (rawType as ActivityType) : undefined
    const typeFilter = activityType ? ' AND l.activity_type = ?' : ''
    const baseArgs: Array<string | number> = activityType ? [orgId, activityType] : [orgId]

    // 分项（跨成员，按 activity_type）
    const breakdownRows = all<{ activity_type: ActivityType; minutes: number; cnt: number }>(
      `SELECT l.activity_type AS activity_type, COALESCE(SUM(l.duration_min), 0) AS minutes, COUNT(*) AS cnt
       FROM volunteer_service_logs l
       WHERE l.org_id = ? AND ${COUNTING_WHERE}${typeFilter}
       GROUP BY l.activity_type ORDER BY minutes DESC`,
      ...(baseArgs as never[])
    )
    const breakdown: ServiceHoursBreakdownItem[] = breakdownRows.map((r) => ({
      activityType: r.activity_type, minutes: r.minutes, count: r.cnt,
    }))
    const totalMinutes = breakdown.reduce((s, b) => s + b.minutes, 0)

    // 成员数（有计入时长的去重人数）
    const total = get<{ c: number }>(
      `SELECT COUNT(DISTINCT l.user_id) AS c
       FROM volunteer_service_logs l
       WHERE l.org_id = ? AND ${COUNTING_WHERE}${typeFilter}`,
      ...(baseArgs as never[])
    )?.c ?? 0

    const itemRows = all<{ user_id: string; minutes: number; cnt: number }>(
      `SELECT l.user_id AS user_id, COALESCE(SUM(l.duration_min), 0) AS minutes, COUNT(*) AS cnt
       FROM volunteer_service_logs l
       WHERE l.org_id = ? AND ${COUNTING_WHERE}${typeFilter}
       GROUP BY l.user_id ORDER BY minutes DESC LIMIT ? OFFSET ?`,
      ...(baseArgs as never[]), pageSize, (page - 1) * pageSize
    )

    const view: OrgServiceHoursView = {
      orgId,
      totalMinutes,
      breakdown,
      items: itemRows.map((r) => ({ userId: r.user_id, minutes: r.minutes, count: r.cnt })),
      page,
      pageSize,
      total,
    }
    res.json(success(view))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/org — create organization
// ★ 安全收敛：此前匿名即可建机构并**把任意人设为 admin**（实测匿名 200 且 attacker 自封 admin）。
// 现要求登录；`adminUserId` 不再由 body 采信 —— **创建者本人就是初始 admin**。
orgRouter.post('/', authMiddleware, (req, res) => {
  try {
    const adminUserId = identityOf(req)
    if (!adminUserId) return res.status(401).json(error('未登录'))
    // ★ 对象灌水（2026-12-01）：机构可自建 ⇒ 限每人每天 2 个（实测单账号 15 个）。
    const todayOrgs = get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM organizations WHERE admin_user_id = ? AND date(created_at) = date('now')", adminUserId
    )?.c ?? 0
    if (todayOrgs >= 2) return res.status(429).json(error('今日创建机构已达上限'))
    const { name, type } = req.body
    if (!name) return res.json(error('name 不能为空'))
    const id = 'org_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT INTO organizations (id, name, type, admin_user_id) VALUES (?, ?, ?, ?)').run(id, name, type || 'company', adminUserId)
    // Auto-add admin as member
    const mid = 'om_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT OR IGNORE INTO organization_members (id, org_id, user_id, role) VALUES (?, ?, ?, ?)').run(mid, id, adminUserId, 'admin')
    const org = get<OrganizationRow>('SELECT * FROM organizations WHERE id = ?', id)!
    res.json(success({ id: org.id, name: org.name, type: org.type, adminUserId: org.admin_user_id, createdAt: org.created_at }))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Members ──── */

// GET /api/org/:id/members — list members
// ★ 扇出审计 [4]：此前**匿名**可读整份成员名册（姓名/等级/救援次数/证书数）。
// 现要求本机构 admin/manager。
orgRouter.get('/:id/members', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const rows = all<OrgMemberJoinedRow>(`
      SELECT om.*, u.name as user_name, u.avatar as user_avatar, u.tier as user_tier,
             u.rescue_count as rescue_count
      FROM organization_members om
      JOIN users u ON u.id = om.user_id
      WHERE om.org_id = ?
      ORDER BY om.role = 'admin' DESC, om.role = 'manager' DESC, om.joined_at ASC
    `, req.params.id)

    const members: OrgMember[] = rows.map(row => {
      const certCounts = all<StatusCountRow>(
        "SELECT status, COUNT(*) as cnt FROM certificates WHERE user_id = ? GROUP BY status",
        row.user_id
      )
      let active = 0, expiring = 0
      for (const c of certCounts) {
        if (c.status === 'active') active = c.cnt
        else if (c.status === 'expiring') expiring = c.cnt
      }
      return {
        id: row.id, orgId: row.org_id, userId: row.user_id,
        userName: row.user_name, userAvatar: row.user_avatar,
        userTier: row.user_tier, role: row.role, joinedAt: row.joined_at,
        rescueCount: row.rescue_count,
        activeCertificates: active,
        expiringCertificates: expiring,
      }
    })

    res.json(success(members))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/org/:id/members — add member
// ★ 安全收敛：此前匿名即可把任何人拉进任意机构（可自封 manager）。现仅本机构 admin/manager。
// 注：`userId` 仍留在 body —— 那是**被加入的成员**，不是调用者身份。
orgRouter.post('/:id/members', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const { userId, role } = req.body
    if (!userId) return res.json(error('userId 不能为空'))
    const mid = 'om_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT OR IGNORE INTO organization_members (id, org_id, user_id, role) VALUES (?, ?, ?, ?)').run(mid, req.params.id, userId, role || 'member')
    res.json(success({ id: mid, orgId: req.params.id, userId, role: role || 'member' }, '添加成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// DELETE /api/org/:id/members/:userId — remove member
// ★ 安全收敛：此前匿名即可把任何人踢出任意机构。现仅本机构 admin/manager。
orgRouter.delete('/:id/members/:userId', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    db.prepare('DELETE FROM organization_members WHERE org_id = ? AND user_id = ?').run(req.params.id, req.params.userId)
    res.json(success(null, '移除成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Certificates ──── */

// GET /api/org/:id/certificates — list all member certificates
// ★ 扇出审计 [5]：此前**匿名**可读全部成员证书（含 userId / userName / fileUrl），
// 且不受 `users.is_public` 约束 —— 比公开验真页更宽松。现要求本机构 admin/manager。
orgRouter.get('/:id/certificates', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const rows = all<CertificateJoinedRow>(`
      SELECT c.*, u.name as user_name
      FROM certificates c
      JOIN users u ON u.id = c.user_id
      WHERE c.user_id IN (SELECT user_id FROM organization_members WHERE org_id = ?)
      ORDER BY CASE c.status WHEN 'expired' THEN 0 WHEN 'expiring' THEN 1 ELSE 2 END, c.expiry_date ASC
    `, req.params.id)

    // Update status dynamically based on current date
    const now = new Date()
    const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    const certs: Certificate[] = rows.map(row => {
      const expiry = new Date(row.expiry_date)
      let status = row.status
      if (expiry < now) status = 'expired'
      else if (expiry <= thirtyDays) status = 'expiring'
      else status = 'active'

      // Update DB if status changed
      if (status !== row.status) {
        db.prepare('UPDATE certificates SET status = ? WHERE id = ?').run(status, row.id)
      }

      return {
        id: row.id, userId: row.user_id, userName: row.user_name,
        type: row.type, issuer: row.issuer,
        issueDate: row.issue_date, expiryDate: row.expiry_date,
        status: status, fileUrl: row.file_url,
      }
    })

    res.json(success(certs))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// GET /api/org/:id/certificates/expiring — expiring within 30 days
// ★ 扇出审计 [5]：同 `/:id/certificates`。
orgRouter.get('/:id/certificates/expiring', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const thirtyDays = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    const today = new Date().toISOString().split('T')[0]
    const rows = all<CertificateJoinedRow>(`
      SELECT c.*, u.name as user_name
      FROM certificates c
      JOIN users u ON u.id = c.user_id
      WHERE c.user_id IN (SELECT user_id FROM organization_members WHERE org_id = ?)
        AND c.expiry_date >= ? AND c.expiry_date <= ? AND c.status != 'expired'
      ORDER BY c.expiry_date ASC
    `, req.params.id, today, thirtyDays)

    const certs: Certificate[] = rows.map(row => ({
      id: row.id, userId: row.user_id, userName: row.user_name,
      type: row.type, issuer: row.issuer,
      issueDate: row.issue_date, expiryDate: row.expiry_date,
      status: 'expiring', fileUrl: row.file_url,
    }))
    res.json(success(certs))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/org/:id/certificates — add certificate
// ★ P0-1：保留「机构给成员发证书」能力，但**两端都要限定在本机构内**：
//   ① 调用者必须是本机构 admin/manager，否则 403；
//   ② 目标 `userId` 必须是本机构成员，否则 403（P0-1 补漏：否则可给**任意用户**发证 ⇒ 公开验真页伪造）。
// （目标 `userId` 仍留在 body —— 那是**被发证的成员**，不是调用者身份；调用者身份走 token。）
orgRouter.post('/:id/certificates', authMiddleware, (req, res) => {
  try {
    const orgId = req.params.id
    const callerId = identityOf(req)
    if (!callerId) return res.status(401).json(error('未登录'))

    const org = get<{ id: string }>('SELECT id FROM organizations WHERE id = ?', orgId)
    if (!org) return res.status(404).json(error('机构不存在'))

    // 授权校验模板（同本文件 `/:id/service-hours`：74-80）
    const membership = get<{ role: string }>(
      'SELECT role FROM organization_members WHERE org_id = ? AND user_id = ?',
      orgId, callerId
    )
    if (!membership || (membership.role !== 'admin' && membership.role !== 'manager')) {
      return res.status(403).json(error('无权给该机构成员颁发证书'))
    }

    const { userId, type, issuer, issueDate, expiryDate, fileUrl } = req.body
    if (!userId || !type || !issueDate || !expiryDate) {
      return res.json(error('userId, type, issueDate, expiryDate 不能为空'))
    }

    // ★★ P0-1 补漏（独立 QA 复核挖出的**越权**）：上面只校验了「调用者」是本机构
    // admin/manager，却没校验「**被发证的目标**」属于本机构 ⇒ 机构管理员可给**任意用户**发证
    // （实测 200 且证书行确实被创建）。而证书会出现在**公开验真页** `public/verify/:publicId`
    // ⇒ 仍是一条完整的伪造链路。本能力的语义是「机构给**本机构成员**发证」⇒ 目标必须
    // 在 `organization_members` 里有 (org_id=:id, user_id=userId) 的行，**否则 403 且不得建行**。
    // （目标在本机构的**角色不限**：给普通 member 发证正是本能力的正常用法。）
    const targetMembership = get<{ role: string }>(
      'SELECT role FROM organization_members WHERE org_id = ? AND user_id = ?',
      orgId, userId
    )
    if (!targetMembership) {
      return res.status(403).json(error('目标用户不是本机构成员，无法为其颁发证书'))
    }

    const cid = 'cert_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(
      'INSERT INTO certificates (id, user_id, type, issuer, issue_date, expiry_date, file_url) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(cid, userId, type, issuer || '', issueDate, expiryDate, fileUrl || '')

    // Notify all organizations this user belongs to
    const userOrgs = all<{ org_id: string; org_name: string }>(
      'SELECT om.org_id, o.name as org_name FROM organization_members om JOIN organizations o ON o.id = om.org_id WHERE om.user_id = ?',
      userId
    )
    const userName = (get<UserNameRow>('SELECT name FROM users WHERE id = ?', userId))?.name || userId
    for (const org of userOrgs) {
      db.prepare(
        'INSERT INTO notifications (id, org_id, user_id, type, title, message) VALUES (?, ?, ?, ?, ?, ?)'
      ).run('n_' + Date.now() + '_' + Math.random().toString(36).slice(2,6), org.org_id, userId, 'certificate',
        `${userName} 获得新证书`,
        `${userName} 获得了 ${type} 认证 (${issuer || '未知机构'})，有效期至 ${expiryDate}`)
    }

    res.json(success({ id: cid }, '证书添加成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// GET /api/org/:id/notifications — list notifications
// ★ 扇出审计 [6]：此前**匿名**可枚举机构内部通知（含成员姓名与获证事件）。
orgRouter.get('/:id/notifications', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const rows = all<NotificationRow>(
      'SELECT * FROM notifications WHERE org_id = ? ORDER BY created_at DESC LIMIT 30',
      req.params.id
    )
    res.json(success(rows.map(r => ({
      id: r.id, orgId: r.org_id, userId: r.user_id,
      type: r.type, title: r.title, message: r.message,
      isRead: r.is_read === 1, createdAt: r.created_at,
    }))))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// PUT /api/org/:id/notifications/:nid/read — mark as read
// ★ 安全收敛：此前匿名即可把任意通知标记已读。现要求登录 + 本机构 admin/manager，
// 且 `nid` 必须**确实属于本机构**（否则可跨机构改别人的通知）。
orgRouter.put('/:id/notifications/:nid/read', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const n = get<{ id: string }>('SELECT id FROM notifications WHERE id = ? AND org_id = ?', req.params.nid, req.params.id)
    if (!n) return res.status(404).json(error('通知不存在'))
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(req.params.nid)
    res.json(success(null, '已标记为已读'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// DELETE /api/org/:id/certificates/:certId — delete certificate
// ★ 安全收敛：此前匿名即可删除任意证书（实测 200 且证书行消失）。现要求本机构 admin/manager，
// 且证书必须**属于本机构成员**（否则可跨机构删别人的证书）。
orgRouter.delete('/:id/certificates/:certId', authMiddleware, (req, res) => {
  try {
    if (denyUnlessOrgManager(req, res, req.params.id)) return
    const cert = get<{ id: string }>(
      `SELECT c.id FROM certificates c
       WHERE c.id = ? AND c.user_id IN (SELECT user_id FROM organization_members WHERE org_id = ?)`,
      req.params.certId, req.params.id
    )
    if (!cert) return res.status(404).json(error('证书不存在或不属于本机构'))
    db.prepare('DELETE FROM certificates WHERE id = ?').run(req.params.certId)
    res.json(success(null, '证书已删除'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})
