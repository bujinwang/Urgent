import { Router, Request, Response } from 'express'
import db, { get, all } from '../db'
import {
  success, error, AlertCode, CUSTODIAN_SLA_MS,
  CustodianNotifyInput, CustodianActionInput, ConsentRevokeInput,
  AedDevice, AedCheckin, AedDeviceInput, AedManager, AedMaintenance, AedPickup, AedAuditEvent, AedCertification,
} from '../types'
import type { AedCustodianAlert } from '../types'
import type {
  AedRow, AedCheckinRow, AedManagerRow, AedMaintenanceRow, AedPickupRow,
  AedAuditLogRow, AedCertificationRow, AedCustodianAlertRow, UserRow, CountRow,
} from '../types/rows'
import { authMiddleware, optionalAuth, AuthPayload } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { logAudit } from '../services/aedAudit'
import { sendPushToUser, PUSH_TEMPLATES } from '../services/pushService'
import { isSmsConfigured, sendSms } from '../services/smsService'
import { resolveCustodianPhone } from '../services/custodianPhone'

export const aedRouter = Router()

/** 读取当前登录者 id（责任人联动各接口统一口径）。 */
function callerOf(req: Request): string {
  const a = (req as { auth?: AuthPayload }).auth
  return (a && (a.userId || a.openid)) || ''
}

/** 调用者是否平台管理员（`users.is_platform_admin`）。 */
function isPlatformAdminUser(userId: string): boolean {
  if (!userId) return false
  const row = get<{ is_platform_admin: number }>(
    'SELECT is_platform_admin FROM users WHERE id = ?',
    userId
  )
  return !!row?.is_platform_admin
}

/**
 * 是否是**该 AED 的责任人 / 平台管理员**（AED 管理类操作的唯一授权判据）。
 *
 * ★ 安全收敛（2026-12-01）：此前 `aed.ts` 除 `notify-custodian` / `unlock` 外的 19 条端点
 * **完全无鉴权** —— 匿名即可删除 AED、改写地址、把自己指派成责任人、读取全部责任人手机号。
 * 现在管理类操作统一要求「已登录 ∧ (本机责任人 ∨ 平台管理员)」。
 */
function isAedManagerOrAdmin(req: Request, aedId: string): boolean {
  const callerId = callerOf(req)
  if (!callerId) return false
  const mgr = get<{ id: string }>(
    'SELECT id FROM aed_managers WHERE aed_id = ? AND user_id = ?',
    aedId, callerId
  )
  if (mgr) return true
  const admin = get<{ is_platform_admin: number }>(
    'SELECT is_platform_admin FROM users WHERE id = ?',
    callerId
  )
  return !!admin?.is_platform_admin
}

/**
 * 管理类端点统一守卫：401（未登录）/ 403（非责任人且非管理员）。
 * 返回 `true` 表示已拒绝并写好响应，调用方应立即 `return`。
 */
function denyUnlessAedManager(req: Request, res: Response, aedId: string): boolean {
  if (!callerOf(req)) { res.status(401).json(error('未登录')); return true }
  if (!isAedManagerOrAdmin(req, aedId)) {
    res.status(403).json(error('仅该 AED 的责任人或平台管理员可执行此操作'))
    return true
  }
  return false
}

/**
 * 公开视图：**剔除责任人联系块**。
 *
 * ★ 安全收敛：`GET /aed/nearby` 与 `GET /aed/:id` 保持公开（附近 AED 是急救主链路），
 * 但此前会带出 `custodian.phone` ⇒ 匿名即可批量抓取责任人手机号。
 *
 * 为什么整块剔除而不是只删 `phone`：`AedCustodian` 的 `phone` 是**必填**字段，
 * 只删 phone 会让类型不成立；且姓名+角色组合本身也接近可识别信息。
 * 前端详情页对「无 custodian」已有兜底文案（`aed.detail.custodian.nameFallback`），
 * 且"通知责任人"走的是独立的 `POST /:id/notify-custodian`（服务端自己解析号码），
 * **不需要**前端持有手机号 ⇒ 公开视图去掉该块不破坏任何功能。
 */
function publicDevice(row: AedRow): AedDevice {
  const d = rowToDevice(row)
  // ★ 扇出审计 [3]：此前只删 `custodian`，但 `rowToDevice` 还会带出
  //   `checkIns`（巡检人 userId/userName/photo/comment/findingTip）、`reportedBy`、`linkedUserId`。
  //   ⇒ 匿名 `/nearby` 等于绕过了 `GET /:id/checkins` 的责任人鉴权。公开视图一律不返回。
  delete d.custodian
  delete d.reportedBy
  delete d.linkedUserId
  // ★ 复核修正：先前整段删除 `checkIns` 会让前端「打卡时间线 / 我的打卡 / N 次打卡」全部失效
  // （公开页无替代数据源）。现改为**脱敏保留**：只留「什么时候、状态如何」，
  // 剔除身份与内容（userId / userName / photo / comment / findingTip）。
  // 管理者仍经 `deviceForCaller` 拿到完整记录。
  if (d.checkIns) {
    d.checkIns = d.checkIns.map((ci) => ({
      ...ci,
      userId: '',
      userName: '',
      photo: '',
      comment: '',
      findingTip: undefined,
    }))
  }
  return d
}

/** 责任人本人（或平台管理员）看详情时保留联系块。 */
function deviceForCaller(req: Request, row: AedRow): AedDevice {
  return isAedManagerOrAdmin(req, row.id) ? rowToDevice(row) : publicDevice(row)
}

/** 读取路由参数为字符串（`validate` 中间件会使 `req.params` 推导为 ParamsDictionary）。 */
function getParam(req: Request, name: string): string {
  const v = (req.params as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(v) ? (v[0] || '') : (v || '')
}

/** 反滥用：同请求者 × 同 AED 的冷却期（ms，默认 120s；env `AED_NOTIFY_COOLDOWN_MS`，0=关闭）。 */
function notifyCooldownMs(): number {
  const n = parseInt(process.env.AED_NOTIFY_COOLDOWN_MS || '', 10)
  return Number.isFinite(n) && n >= 0 ? n : 120000
}

/** 反滥用：同请求者小时频次上限（默认 10；env `AED_NOTIFY_HOURLY_LIMIT`）。 */
function notifyHourlyLimit(): number {
  const n = parseInt(process.env.AED_NOTIFY_HOURLY_LIMIT || '', 10)
  return Number.isFinite(n) && n > 0 ? n : 10
}


function rowToDevice(row: AedRow): AedDevice {
  const checkins = all<AedCheckinRow>(
    'SELECT * FROM aed_checkins WHERE aed_id = ? ORDER BY date DESC',
    row.id
  )
  return {
    id: row.id, name: row.name, address: row.address,
    lat: row.lat, lng: row.lng, distance: row.distance,
    status: row.status, lastCheck: row.last_check,
    batteryLevel: row.battery_level,
    model: row.model || undefined,
    serialNumber: row.serial_number || undefined,
    batteryExpiry: row.battery_expiry || undefined,
    electrodeExpiry: row.electrode_expiry || undefined,
    lastMaintenance: row.last_maintenance || undefined,
    indoor: row.indoor === 1,
    floor: row.floor || undefined,
    openHours: row.open_hours || undefined,
    findingInstructions: row.finding_instructions || undefined,
    custodian: row.custodian_name ? {
      name: row.custodian_name,
      phone: row.custodian_phone,
      role: row.custodian_role,
    } : undefined,
    checkIns: checkins.map((ci: AedCheckinRow): AedCheckin => ({
      id: ci.id, aedId: ci.aed_id, userId: ci.user_id,
      userName: ci.user_name, photo: ci.photo,
      date: ci.date, status: ci.status,
      comment: ci.comment, findingTip: ci.finding_tip || undefined,
    })),
    reportedBy: row.reported_by || undefined,
    reportedAt: row.reported_at || undefined,
    isMobile: row.is_mobile === 1,
    linkedUserId: row.linked_user_id || undefined,
  }
}

/* ──── List & Detail ──── */

// ★ 公开（急救主链路）：附近 AED。**不返回责任人联系块**（见 `publicDevice`）。
aedRouter.get('/nearby', (_req, res) => {
  try {
    const rows = all<AedRow>('SELECT * FROM aed_devices ORDER BY distance ASC')
    res.json(success(rows.map(publicDevice)))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// GET /api/aed/mine — devices managed by **the caller**
// ★ 安全收敛：此前匿名 + `?userId=` ⇒ 可枚举任意用户名下的 AED。现身份取自令牌。
aedRouter.get('/mine', authMiddleware, (req, res) => {
  try {
    const userId = callerOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const rows = all<AedRow>(`
      SELECT DISTINCT ad.* FROM aed_devices ad
      JOIN aed_managers am ON am.aed_id = ad.id
      WHERE am.user_id = ?
      ORDER BY ad.distance ASC
    `, userId)
    const devices: Array<AedDevice & { activePickups: number }> =
      rows.map(rowToDevice).map(device => ({ ...device, activePickups: 0 }))
    // Attach pending alerts
    for (const d of devices) {
      const pickups = get<CountRow>(
        "SELECT COUNT(*) as cnt FROM aed_pickups WHERE aed_id = ? AND return_time IS NULL",
        d.id
      )
      d.activePickups = pickups?.cnt ?? 0
    }
    res.json(success(devices))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// ★ 公开（急救主链路）。责任人联系块**仅对责任人本人 / 平台管理员**返回。
aedRouter.get('/:id', optionalAuth, (req, res) => {
  try {
    const row = get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', req.params.id)
    if (!row) return res.json(error('AED 设备不存在'))
    res.json(success(deviceForCaller(req, row)))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Admin CRUD ──── */

// POST /api/aed — add device
// ★ 安全收敛：此前匿名即可新增 AED。现要求登录（新增不绑定具体设备 ⇒ 不做责任人校验，
// 平台管理员与普通志愿者均可上报新设备；这是产品上"发现新 AED"的入口）。
aedRouter.post('/', authMiddleware, (req, res) => {
  try {
    const callerId = callerOf(req)
    if (!callerId) return res.status(401).json(error('未登录'))
    // ★ 对象灌水（2026-12-01）：AED 会全量出现在公开地图 ⇒ 恶意灌入假设备会**误导急救**
    // （实测单账号 26 台全部出现在 /nearby）。限每人每天 10 台（正常上报远低于此）。
    const createdToday = get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM aed_devices WHERE reported_by = ? AND date(reported_at) = date('now')",
      callerId
    )?.c ?? 0
    if (createdToday >= 10) return res.status(429).json(error('今日新增 AED 已达上限'))
    const input = req.body as Record<string, any>
    const id = 'aed_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(`
      INSERT INTO aed_devices (id, name, address, lat, lng, status, last_check,
        model, serial_number, battery_expiry, electrode_expiry, last_maintenance,
        indoor, floor, open_hours, finding_instructions,
        custodian_name, custodian_phone, custodian_role, reported_by, reported_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      id, input.name, input.address, input.lat, input.lng, input.status || 'available',
      input.model || '', input.serialNumber || '', input.batteryExpiry || '',
      input.electrodeExpiry || '', input.lastMaintenance || '',
      input.indoor ? 1 : 0, input.floor || '', input.openHours || '',
      input.findingInstructions || '',
      input.custodianName || '', input.custodianPhone || '', input.custodianRole || '',
      callerId,
    )
    const row = get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', id)!
    logAudit(id, 'device_created', `新增 AED: ${input.name}`, callerId, '')
    res.json(success(rowToDevice(row), 'AED 添加成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// PUT /api/aed/:id — update device
// ★ 安全收敛：仅本机责任人或平台管理员。
aedRouter.put('/:id', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const existing = get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', req.params.id)
    if (!existing) return res.json(error('AED 设备不存在'))
    const input = req.body as Record<string, any>
    db.prepare(`
      UPDATE aed_devices SET
        name = ?, address = ?, lat = ?, lng = ?, status = ?,
        model = ?, serial_number = ?, battery_expiry = ?, electrode_expiry = ?,
        last_maintenance = ?, indoor = ?, floor = ?, open_hours = ?,
        finding_instructions = ?,
        custodian_name = ?, custodian_phone = ?, custodian_role = ?,
        reported_by = ?, reported_at = datetime('now')
      WHERE id = ?
    `).run(
      input.name ?? existing.name, input.address ?? existing.address,
      input.lat ?? existing.lat, input.lng ?? existing.lng,
      input.status ?? existing.status,
      input.model ?? existing.model, input.serialNumber ?? existing.serial_number,
      input.batteryExpiry ?? existing.battery_expiry,
      input.electrodeExpiry ?? existing.electrode_expiry,
      input.lastMaintenance ?? existing.last_maintenance,
      input.indoor != null ? (input.indoor ? 1 : 0) : existing.indoor,
      input.floor ?? existing.floor, input.openHours ?? existing.open_hours,
      input.findingInstructions ?? existing.finding_instructions,
      input.custodianName ?? existing.custodian_name,
      input.custodianPhone ?? existing.custodian_phone,
      input.custodianRole ?? existing.custodian_role,
      input.reportedBy ?? existing.reported_by,
      req.params.id,
    )
    if (input.lastCheck) {
      db.prepare('UPDATE aed_devices SET last_check = ? WHERE id = ?').run(input.lastCheck, req.params.id)
    }
    const row = get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', req.params.id)!
    if (input.status && input.status !== existing.status) {
      logAudit(req.params.id, 'status_change', `状态变更: ${existing.status} → ${input.status}`, input.reportedBy || existing.reported_by, input.reportedBy || existing.reported_by, existing.status, input.status)
    }
    res.json(success(rowToDevice(row), 'AED 更新成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// DELETE /api/aed/:id — delete device
// ★ 安全收敛：仅本机责任人或平台管理员（此前匿名即可删除任意 AED）。
aedRouter.delete('/:id', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const existing = get<{ name: string }>('SELECT name FROM aed_devices WHERE id = ?', req.params.id)
    db.prepare('DELETE FROM aed_checkins WHERE aed_id = ?').run(req.params.id)
    db.prepare('DELETE FROM aed_devices WHERE id = ?').run(req.params.id)
    logAudit(req.params.id, 'device_deleted', `删除 AED: ${existing?.name || req.params.id}`, '', '')
    res.json(success(null, 'AED 已删除'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Checkins ──── */

// GET /api/aed/:id/checkins
// ★ 安全收敛：巡检记录含打卡人姓名 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/checkins', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedCheckinRow>(
      'SELECT * FROM aed_checkins WHERE aed_id = ? ORDER BY date DESC',
      req.params.id
    )
    const checkins: AedCheckin[] = rows.map(ci => ({
      id: ci.id, aedId: ci.aed_id, userId: ci.user_id,
      userName: ci.user_name, photo: ci.photo,
      date: ci.date, status: ci.status,
      comment: ci.comment, findingTip: ci.finding_tip || undefined,
    }))
    res.json(success(checkins))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/checkins — add checkin
// ★ 安全收敛：此前匿名 + body.userId ⇒ 可伪造他人巡检记录。
// 现要求登录，**打卡人身份取自令牌**；body 里的 userId 一律忽略。
// （不要求是责任人：志愿者巡检打卡是正常功能，但要留真实身份。）
aedRouter.post('/:id/checkins', authMiddleware, (req, res) => {
  try {
    const userId = callerOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { userName, photo, status, comment, findingTip } = req.body
    // ★ 自作用可刷（2026-12-01）：打卡此前可无限重复（实测 20 次产生 20 行）。
    // 「今天这台 AED 我已巡检」每天一次即足；重复调用幂等返回既有记录。
    const today = get<{ id: string }>(
      "SELECT id FROM aed_checkins WHERE aed_id = ? AND user_id = ? AND date(date) = date('now') LIMIT 1",
      getParam(req, 'id'), userId
    )
    if (today) return res.json(success({ id: today.id, duplicate: true }, '今日已打卡'))
    const cid = 'ci_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(
      'INSERT INTO aed_checkins (id, aed_id, user_id, user_name, photo, date, status, comment, finding_tip) VALUES (?, ?, ?, ?, ?, datetime(\'now\'), ?, ?, ?)'
    ).run(cid, req.params.id, userId, userName || '', photo || '', status || 'ok', comment || '', findingTip || '')
    db.prepare('UPDATE aed_devices SET last_check = datetime(\'now\') WHERE id = ?').run(req.params.id)
    logAudit(req.params.id, 'checkin', `志愿者 ${userName || userId} 打卡: ${status || 'ok'}`, userId, userName || '')
    res.json(success({ id: cid }, '打卡成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Managers ──── */

// GET /api/aed/:id/managers
// ★ 安全收敛：责任人名单含姓名 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/managers', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedManagerRow>(
      'SELECT * FROM aed_managers WHERE aed_id = ? ORDER BY role',
      req.params.id
    )
    const managers: AedManager[] = rows.map(r => ({
      id: r.id, aedId: r.aed_id, userId: r.user_id,
      userName: r.user_name, role: r.role, assignedAt: r.assigned_at,
    }))
    res.json(success(managers))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/managers
// ★ 安全收敛（**最重的一条**）：此前匿名即可把自己指派成任意 AED 的责任人
// ⇒ 进而接收取用告警、拿到短信/语音触达通道。现仅本机责任人或平台管理员可指派。
// 注：`userId` 仍留在 body —— 那是**被指派的对象**，不是调用者身份。
aedRouter.post('/:id/managers', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const { userId, userName, role } = req.body
    if (!userId) return res.json(error('userId 不能为空'))
    const mid = 'am_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT OR IGNORE INTO aed_managers (id, aed_id, user_id, user_name, role) VALUES (?, ?, ?, ?, ?)').run(mid, req.params.id, userId, userName || '', role || 'primary')
    logAudit(req.params.id, 'manager_assigned', `指派管理者: ${userName || userId} (${role || 'primary'})`, userId, userName || '')
    res.json(success({ id: mid }, '管理者添加成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// DELETE /api/aed/:id/managers/:managerId
// ★ 安全收敛：仅本机责任人或平台管理员。
aedRouter.delete('/:id/managers/:managerId', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    // ★ 扇出审计 [0]：子行必须按**父行**收口。此前只查/删 `WHERE id = ?`，
    // A 的责任人可删 B 的责任人行（实测 200 且行消失）。现加 `AND aed_id = ?`。
    const aedId = getParam(req, 'id')
    const mgr = get<AedManagerRow>('SELECT * FROM aed_managers WHERE id = ? AND aed_id = ?', req.params.managerId, aedId)
    if (!mgr) return res.status(404).json(error('责任人记录不存在'))
    db.prepare('DELETE FROM aed_managers WHERE id = ? AND aed_id = ?').run(req.params.managerId, aedId)
    if (mgr) logAudit(req.params.id, 'manager_removed', `移除管理者: ${mgr.user_name || mgr.user_id}`, mgr.user_id, mgr.user_name)
    res.json(success(null, '管理者已移除'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Maintenance ──── */

// GET /api/aed/:id/maintenance
// ★ 安全收敛：维保记录（含执行人）⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/maintenance', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedMaintenanceRow>(
      'SELECT * FROM aed_maintenance WHERE aed_id = ? ORDER BY date DESC',
      req.params.id
    )
    const records: AedMaintenance[] = rows.map(r => ({
      id: r.id, aedId: r.aed_id, type: r.type,
      date: r.date, performedBy: r.performed_by,
      notes: r.notes, nextDue: r.next_due, createdAt: r.created_at,
    }))
    res.json(success(records))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/maintenance
// ★ 安全收敛：维保记录仅本机责任人或平台管理员可写。
aedRouter.post('/:id/maintenance', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const { type, date, performedBy, notes, nextDue } = req.body
    if (!type || !date) return res.json(error('type 和 date 不能为空'))
    const mid = 'mt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(
      'INSERT INTO aed_maintenance (id, aed_id, type, date, performed_by, notes, next_due) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(mid, req.params.id, type, date, performedBy || '', notes || '', nextDue || '')
    // Update device last_maintenance
    db.prepare('UPDATE aed_devices SET last_maintenance = ? WHERE id = ?').run(date, req.params.id)
    logAudit(req.params.id, 'maintenance', `${type}: ${notes || '无备注'} (执行人: ${performedBy || '-'})`, performedBy || '', performedBy || '')
    res.json(success({ id: mid }, '维护记录已添加'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Pickups ──── */

// GET /api/aed/:id/pickups
// ★ 安全收敛：取用记录含取用人姓名 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/pickups', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedPickupRow>(
      'SELECT * FROM aed_pickups WHERE aed_id = ? ORDER BY pickup_time DESC',
      req.params.id
    )
    const pickups: AedPickup[] = rows.map(r => ({
      id: r.id, aedId: r.aed_id, userId: r.user_id,
      userName: r.user_name, pickupTime: r.pickup_time,
      returnTime: r.return_time || null,
      missionId: r.mission_id || undefined,
      notes: r.notes || undefined,
      isReturned: r.return_time != null,
    }))
    res.json(success(pickups))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/pickups — pickup AED
// ★ 安全收敛：此前匿名 + body.userId ⇒ 可伪造任意人取用 AED（篡改设备状态）。
// 现要求登录，**取用人身份取自令牌**（取用登记本来就是"我拿了这台 AED"）。
aedRouter.post('/:id/pickups', authMiddleware, (req, res) => {
  try {
    const userId = callerOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { userName, missionId, notes } = req.body
    const pid = 'pu_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(
      'INSERT INTO aed_pickups (id, aed_id, user_id, user_name, mission_id, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(pid, req.params.id, userId, userName || '', missionId || '', notes || '')
    // Update device status
    db.prepare("UPDATE aed_devices SET status = 'in_use' WHERE id = ?").run(req.params.id)
    logAudit(req.params.id, 'pickup', `AED 被 ${userName || userId} 取用${missionId ? ' (任务: '+missionId+')' : ''}`, userId, userName || '', 'available', 'in_use')
    res.json(success({ id: pid }, 'AED 已取用'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// PUT /api/aed/:id/pickups/:pickupId — return AED
// ★ 安全收敛：仅本机责任人或平台管理员（归还登记影响设备状态）。
aedRouter.put('/:id/pickups/:pickupId', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    // ★ 扇出审计 [1]：子行必须按**父行**收口（此前 A 的责任人可归还 B 的取用记录）。
    const aedId = getParam(req, 'id')
    const updated = db.prepare(
      'UPDATE aed_pickups SET return_time = datetime(\'now\'), notes = notes || ? WHERE id = ? AND aed_id = ?'
    ).run(req.body.notes ? ' | 归还备注: ' + req.body.notes : '', req.params.pickupId, aedId)
    if (updated.changes === 0) return res.status(404).json(error('取用记录不存在'))
    // Check if any active pickups remain
    const active = get<CountRow>(
      'SELECT COUNT(*) as cnt FROM aed_pickups WHERE aed_id = ? AND return_time IS NULL',
      req.params.id
    )?.cnt ?? 0
    if (active === 0) {
      db.prepare("UPDATE aed_devices SET status = 'available' WHERE id = ?").run(req.params.id)
    }
    logAudit(req.params.id, 'return', 'AED 已归还', '', '', 'in_use', active === 0 ? 'available' : 'in_use')
    res.json(success(null, 'AED 已归还'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Audit Log ──── */

// GET /api/aed/:id/audit
// ★ 安全收敛：审计日志含操作人 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/audit', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedAuditLogRow>(
      'SELECT * FROM aed_audit_log WHERE aed_id = ? ORDER BY created_at DESC LIMIT 50',
      req.params.id
    )
    const events: AedAuditEvent[] = rows.map(r => ({
      id: r.id, aedId: r.aed_id, eventType: r.event_type,
      description: r.description, userId: r.user_id, userName: r.user_name,
      oldValue: r.old_value || undefined, newValue: r.new_value || undefined,
      createdAt: r.created_at,
    }))
    res.json(success(events))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Certifications ──── */

// GET /api/aed/:id/certifications
// ★ 安全收敛：设备认证信息 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/certifications', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const rows = all<AedCertificationRow>(
      'SELECT * FROM aed_certifications WHERE aed_id = ? ORDER BY expiry_date ASC',
      req.params.id
    )
    const certs: AedCertification[] = rows.map(r => ({
      id: r.id, aedId: r.aed_id, type: r.type, name: r.name,
      issuer: r.issuer, issueDate: r.issue_date, expiryDate: r.expiry_date,
      status: r.status, fileUrl: r.file_url || undefined, createdAt: r.created_at,
    }))
    res.json(success(certs))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/certifications
// ★ 安全收敛：设备认证仅本机责任人或平台管理员可写。
aedRouter.post('/:id/certifications', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const callerId = callerOf(req)
    const { type, name, issuer, issueDate, expiryDate, fileUrl } = req.body
    if (!name || !issueDate || !expiryDate) return res.json(error('name, issueDate, expiryDate 不能为空'))
    const cid = 'ac_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare(
      'INSERT INTO aed_certifications (id, aed_id, type, name, issuer, issue_date, expiry_date, file_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(cid, req.params.id, type || 'manufacturer', name, issuer || '', issueDate, expiryDate, fileUrl || '')
    logAudit(req.params.id, 'certification_added', `添加认证: ${name} (${type || 'manufacturer'})`, callerId, '')
    res.json(success({ id: cid }, '认证添加成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// DELETE /api/aed/:id/certifications/:certId
// ★ 安全收敛：仅本机责任人或平台管理员。
aedRouter.delete('/:id/certifications/:certId', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    // ★ 扇出审计 [2]：子行必须按**父行**收口（此前 A 的责任人可删 B 的认证）。
    const aedId = getParam(req, 'id')
    const cert = get<{ name: string }>('SELECT name FROM aed_certifications WHERE id = ? AND aed_id = ?', req.params.certId, aedId)
    if (!cert) return res.status(404).json(error('认证不存在'))
    db.prepare('DELETE FROM aed_certifications WHERE id = ? AND aed_id = ?').run(req.params.certId, aedId)
    if (cert) logAudit(req.params.id, 'certification_removed', `移除认证: ${cert.name}`, '', '')
    res.json(success(null, '认证已删除'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// GET /api/aed/:id/lifecycle — full lifecycle overview
// ★ 安全收敛：聚合了责任人/巡检/取用/审计 ⇒ 仅本机责任人或平台管理员可读。
aedRouter.get('/:id/lifecycle', authMiddleware, (req, res) => {
  try {
    if (denyUnlessAedManager(req, res, getParam(req, 'id'))) return
    const device = rowToDevice(get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', req.params.id)!)
    const managers = all<AedManagerRow>('SELECT * FROM aed_managers WHERE aed_id = ?', req.params.id)
    const maintenance = all<AedMaintenanceRow>('SELECT * FROM aed_maintenance WHERE aed_id = ? ORDER BY date DESC', req.params.id)
    const pickups = all<AedPickupRow>('SELECT * FROM aed_pickups WHERE aed_id = ? ORDER BY pickup_time DESC LIMIT 10', req.params.id)
    const activePickups = get<CountRow>('SELECT COUNT(*) as cnt FROM aed_pickups WHERE aed_id = ? AND return_time IS NULL', req.params.id)?.cnt ?? 0
    const auditLog = all<AedAuditLogRow>('SELECT * FROM aed_audit_log WHERE aed_id = ? ORDER BY created_at DESC LIMIT 20', req.params.id)
    const certifications = all<AedCertificationRow>('SELECT * FROM aed_certifications WHERE aed_id = ? ORDER BY expiry_date ASC', req.params.id)

    res.json(success({
      device,
      managers: managers.map((r: AedManagerRow) => ({ id: r.id, userId: r.user_id, userName: r.user_name, role: r.role, assignedAt: r.assigned_at })),
      maintenance: maintenance.map((r: AedMaintenanceRow) => ({ id: r.id, type: r.type, date: r.date, performedBy: r.performed_by, notes: r.notes, nextDue: r.next_due })),
      recentPickups: pickups.map((r: AedPickupRow) => ({
        id: r.id, userId: r.user_id, userName: r.user_name,
        pickupTime: r.pickup_time, returnTime: r.return_time, isReturned: r.return_time != null,
      })),
      activePickups: activePickups,
      auditLog: auditLog.map((r: AedAuditLogRow) => ({
        id: r.id, eventType: r.event_type, description: r.description,
        userId: r.user_id, userName: r.user_name, createdAt: r.created_at,
      })),
      certifications: certifications.map((r: AedCertificationRow) => ({
        id: r.id, type: r.type, name: r.name, issuer: r.issuer,
        issueDate: r.issue_date, expiryDate: r.expiry_date, status: r.status,
      })),
    }))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/* ──── Custodian linkage（AED 责任人实时联动 + 「确认授权」）────
 *
 * 语义：责任人「**确认授权**」，**不做物理开锁**；接口名为 unlock 仅为兼容指令生命周期，
 * 物理执行由未来 IoT 网关凭 unlock_token 承接。任何 UI / 响应禁止出现「已远程开锁」。
 * 通知范围：primary + backup **并行推送**，谁先确认谁生效（首个确认者锁定 alert）。
 */

/** 仍处于「待处理」的 alert 状态（超时惰性置 expired 的判定范围）。 */
const CUSTODIAN_PENDING_STATUSES: Array<AedCustodianAlertRow['status']> = ['pending', 'sent', 'unreachable']

function genAlertId(): string {
  return 'ca_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
}

function genUnlockToken(): string {
  return 'ut_' + Math.random().toString(36).slice(2, 18)
}

/** 责任人身份锚点：该设备的**全部**管理者（primary 优先，其次 backup）。 */
function resolveCustodians(aedId: string): AedManagerRow[] {
  return all<AedManagerRow>(
    "SELECT * FROM aed_managers WHERE aed_id = ? ORDER BY CASE role WHEN 'primary' THEN 0 ELSE 1 END",
    aedId
  )
}

/** 行 → 对外的 camelCase 领域对象（不返回责任人手机号）。 */
function rowToAlert(row: AedCustodianAlertRow): AedCustodianAlert {
  return {
    id: row.id,
    aedId: row.aed_id,
    pickupId: row.pickup_id,
    status: row.status,
    channel: row.channel,
    requesterUserId: row.requester_user_id,
    requesterUserName: row.requester_user_name,
    custodianUserId: row.custodian_user_id,
    custodianName: row.custodian_name,
    custodianRole: row.custodian_role,
    notifyTimeMs: row.notify_time_ms,
    firstSentTimeMs: row.first_sent_time_ms,
    respondedTimeMs: row.responded_time_ms,
    slaDeadlineMs: row.sla_deadline_ms,
    responseLatencyMs: row.response_latency_ms,
    slaMet: row.sla_met === null ? null : row.sla_met === 1,
    unlockAction: row.unlock_action,
    unlockCommandStatus: row.unlock_command_status,
    deliveryState: row.delivery_state,
    consentGranted: row.consent_granted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * 惰性过期：任何读写 alert 前调用。超过 SLA 且仍未响应 → 置 `expired` 并写审计。
 * **不提前返回**：超时后迟到的「确认授权」仍受理（急救安全优先，届时 sla_met=0）。
 */
function refreshExpiry(row: AedCustodianAlertRow): AedCustodianAlertRow {
  if (CUSTODIAN_PENDING_STATUSES.includes(row.status) && Date.now() > row.sla_deadline_ms) {
    const now = Date.now()
    db.prepare("UPDATE aed_custodian_alerts SET status = 'expired', updated_at = ? WHERE id = ?").run(now, row.id)
    logAudit(row.aed_id, 'custodian_unreachable', `责任人超时未响应（SLA ${CUSTODIAN_SLA_MS}ms）`, '', '')
    return { ...row, status: 'expired', updated_at: now }
  }
  return row
}

// POST /api/aed/:id/notify-custodian — 急救者通知责任人（需 PIPL 同意）
aedRouter.post('/:id/notify-custodian', authMiddleware, validate(CustodianNotifyInput), async (req, res) => {
  try {
    const callerId = callerOf(req)
    const aedId = getParam(req, 'id')
    const body = req.body as CustodianNotifyInput

    // PIPL：必须显式同意
    if (body.consentGranted !== true) {
      return res.json(error('需先同意信息共享', AlertCode.CONSENT_REQUIRED))
    }

    const device = get<AedRow>('SELECT * FROM aed_devices WHERE id = ?', aedId)
    if (!device) return res.status(404).json(error('AED 设备不存在', AlertCode.DEVICE_NOT_FOUND))

    const managers = resolveCustodians(aedId)
    if (managers.length === 0) {
      // 不阻断急救：不落 alert，前端展示「直接取用并留痕」兜底指引
      return res.json(error('设备暂无责任人，可直接取用并留痕', AlertCode.NO_CUSTODIAN))
    }
    // 规格修正：primary + backup 并行推送；canonical（快照）取 primary，无则首个
    const canonical = managers[0]

    const now = Date.now()
    // KPI 起点：有 pickupId 时取「取用时刻」与 now 的较早值
    let notifyTimeMs = now
    if (body.pickupId) {
      // ★ 复核补充 [0-2]：取用记录必须属于**本 AED**（此前只按 id 查 ⇒ 可用他人的 pickupId
      // 影响本告警的 KPI 起点，并造成 aed_id 与 pickup_id 的跨设备脏关联）。
      const pickup = get<AedPickupRow>('SELECT * FROM aed_pickups WHERE id = ? AND aed_id = ?', body.pickupId, aedId)
      if (!pickup) return res.status(404).json(error('取用记录不存在', AlertCode.PICKUP_NOT_FOUND))
      const parsed = Date.parse(pickup.pickup_time.replace(' ', 'T') + 'Z')
      if (!Number.isNaN(parsed)) notifyTimeMs = Math.min(now, parsed)
    }

    const requester = get<UserRow>('SELECT * FROM users WHERE id = ?', callerId)

    // ---- 反滥用护栏（P1）----
    // ★ 关键不变量：必须在**任何写入/触达之前**判完 ⇒ 被拒绝时**零副作用**
    //   （不落 alert、不发推送/短信/语音、不消耗语音日配额）。冷却与超限用**不同 message** 便于前端区分。
    const cooldownMs = notifyCooldownMs()
    if (cooldownMs > 0) {
      const last = get<{ last: number | null }>(
        'SELECT MAX(notify_time_ms) AS last FROM aed_custodian_alerts WHERE aed_id = ? AND requester_user_id = ?',
        aedId, callerId
      )
      const lastMs = last?.last
      if (lastMs != null && now - lastMs < cooldownMs) {
        const waitSec = Math.ceil((cooldownMs - (now - lastMs)) / 1000)
        logAudit(aedId, 'custodian_notify_blocked', `重复通知被拒（冷却中，剩余约 ${waitSec} 秒）`, callerId, requester?.name || '')
        return res.status(429).json(error(`请勿重复通知，${waitSec} 秒后可再次发起`, AlertCode.RATE_LIMITED))
      }
    }
    const hourlyLimit = notifyHourlyLimit()
    const hourly = get<CountRow>(
      'SELECT COUNT(*) AS cnt FROM aed_custodian_alerts WHERE requester_user_id = ? AND notify_time_ms >= ?',
      callerId, now - 60 * 60 * 1000
    )
    if ((hourly?.cnt || 0) >= hourlyLimit) {
      logAudit(aedId, 'custodian_notify_blocked', `小时频次超限被拒（上限 ${hourlyLimit} 次/小时）`, callerId, requester?.name || '')
      return res.status(429).json(error('操作过于频繁，请稍后再试', AlertCode.RATE_LIMITED))
    }

    const alertId = genAlertId()
    const slaDeadlineMs = notifyTimeMs + CUSTODIAN_SLA_MS

    db.prepare(`INSERT INTO aed_custodian_alerts (
      id, aed_id, pickup_id, requester_user_id, requester_user_name, requester_user_phone,
      custodian_user_id, custodian_name, custodian_phone_snapshot, custodian_role,
      channel, status, notify_time_ms, sla_deadline_ms,
      consent_granted, consent_version, consent_at_ms, notes, created_at, updated_at
    ) VALUES (?,?,?,?,?,?, ?,?,?,?, ?,?,?,?, ?,?,?,?,?,?)`).run(
      alertId, aedId, body.pickupId || '', callerId, requester?.name || '', '',
      canonical.user_id, canonical.user_name || '', '', canonical.role,
      'push', 'pending', notifyTimeMs, slaDeadlineMs,
      1, body.consentVersion || 'v1', now, body.notes || '', now, now
    )

    // 定向推送：全部责任人并行（谁先确认谁生效）。最小必要字段（PIPL）
    const pushData = {
      thing1: { value: 'AED 求助' },
      thing2: { value: device.name },
      thing3: { value: requester?.name || '急救者' },
      thing4: { value: device.address || '' },
    }
    let delivered = false
    let anyHasSubscription = false
    const failedManagers: AedManagerRow[] = []
    for (const m of managers) {
      const r = await sendPushToUser(m.user_id, {
        templateId: PUSH_TEMPLATES.aedCustodianRequest,
        page: `pages/aed/custodian-alert?alertId=${alertId}&aedId=${aedId}`,
        data: pushData,
      })
      if (r.ok) delivered = true
      else failedManagers.push(m)
      if (r.reason !== 'no_subscription') anyHasSubscription = true
    }

    // P1 短信即时降级：**逐人粒度** —— 对**每一位推送失败**的责任人单独短信（inline，无定时器、无新端点）。
    // 与是否另有推送成功者**无关**：即便 primary 已送达，仍会为失败的 backup 单独降级（谁先确认谁生效，
    // 但"失败者"不应被漏掉）。
    // 号码现取现用（users.phone → 空则设备 custodian_phone），**不写** custodian_phone_snapshot（不在库中留存 PII）。
    let smsAccepted = 0
    if (failedManagers.length > 0 && isSmsConfigured()) {
      for (const m of failedManagers) {
        const phone = resolveCustodianPhone(m.user_id, device)
        const r = await sendSms(phone, {
          device: device.name,
          address: device.address || '',
        })
        if (r.ok) {
          smsAccepted++
          if (r.bizId) {
            // 记录短信下发流水（**仅 biz_id/alert_id/custodian_user_id，不存手机号**）：
            // 状态报告回调按 biz_id 对账，并在「未送达」时用 custodian_user_id 回库解析号码触发语音降级。
            const dispatchId = 'sd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
            db.prepare(
              'INSERT INTO aed_sms_dispatches (id, biz_id, alert_id, custodian_user_id) VALUES (?,?,?,?)'
            ).run(dispatchId, r.bizId, alertId, m.user_id)
          }
        }
      }
    }

    // `delivered` 为**聚合**判定：任一责任人推送送达即为 true。
    // ⚠️ 因降级改为**逐人**粒度，`delivery_state === 'delivered'` 的语义已**收窄**为
    //    「**全部**责任人推送均送达（无任何短信降级）」；混合场景（有成功亦有人被降级）标为 `sms_fallback`。
    const smsSent = smsAccepted > 0
    const sent = delivered || smsSent
    const status: AedCustodianAlertRow['status'] = sent ? 'sent' : 'unreachable'
    // delivery_state 优先级（精确）：sms_fallback > delivered > failed > no_subscription。
    // sms_fallback 置顶 ⇒ 只要发生过短信降级就如实标出（便于运维/成本监控），哪怕同时有推送成功者。
    const deliveryState: AedCustodianAlertRow['delivery_state'] = smsSent
      ? 'sms_fallback'
      : delivered
        ? 'delivered'
        : anyHasSubscription ? 'failed' : 'no_subscription'

    db.prepare(
      'UPDATE aed_custodian_alerts SET status = ?, first_sent_time_ms = ?, delivery_state = ?, updated_at = ? WHERE id = ?'
    ).run(status, sent ? now : null, deliveryState, now, alertId)

    logAudit(
      aedId,
      'custodian_notified',
      smsSent
        ? `通知责任人（${managers.length} 名；推送未送达者已短信降级 ${smsAccepted} 名，投递：${deliveryState}）`
        : delivered
          ? `已通知责任人（${managers.length} 名，投递：${deliveryState}）`
          : `通知责任人未送达（${deliveryState}）`,
      callerId,
      requester?.name || ''
    )

    res.json(success({
      alertId,
      status,
      channel: 'push',
      custodian: { name: canonical.user_name || '', role: canonical.role },
      notifyTimeMs,
      slaDeadlineMs,
      commandStatus: 'not_issued',
      consentGranted: true,
      deliveryState,
    }, '已通知责任人'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/unlock — 责任人「确认授权 / 拒绝」（幂等；不做物理开锁）
aedRouter.post('/:id/unlock', authMiddleware, validate(CustodianActionInput), (req, res) => {
  try {
    const callerId = callerOf(req)
    const aedId = getParam(req, 'id')
    const body = req.body as CustodianActionInput

    const found = get<AedCustodianAlertRow>(
      'SELECT * FROM aed_custodian_alerts WHERE id = ? AND aed_id = ?',
      body.alertId, aedId
    )
    if (!found) return res.status(404).json(error('求助记录不存在', AlertCode.ALERT_NOT_FOUND))

    // 强校验责任人：primary / backup 均可
    const isCustodian = get<{ one: number }>(
      'SELECT 1 AS one FROM aed_managers WHERE aed_id = ? AND user_id = ? LIMIT 1',
      aedId, callerId
    )
    if (!isCustodian) return res.status(403).json(error('非该设备责任人', AlertCode.NOT_CUSTODIAN))

    // 惰性过期（不提前返回：允许事后授权）
    const alert = refreshExpiry(found)
    const now = Date.now()

    // 幂等 / 首确认锁定：
    // - 同一命令者重试同一动作 → 幂等 200（不覆盖 responded_time_ms，不重复计数）
    // - 其它人（或不同动作）→ 「该求助已响应」409（谁先确认谁生效）
    if (alert.responded_time_ms != null) {
      if (alert.responder_user_id === callerId && alert.unlock_action === body.action) {
        return res.json(success({
          alertId: alert.id,
          status: alert.status,
          unlockAction: alert.unlock_action,
          commandStatus: alert.unlock_command_status,
          unlockToken: alert.unlock_action === 'authorize' ? alert.unlock_token : undefined,
          respondedTimeMs: alert.responded_time_ms,
          responseLatencyMs: alert.response_latency_ms,
          slaMet: alert.sla_met === 1,
          idempotent: true,
        }, '该求助已响应'))
      }
      return res.status(409).json(error('该求助已被他人确认', AlertCode.ALREADY_RESPONDED))
    }

    const responseLatencyMs = now - alert.notify_time_ms
    const slaMet = responseLatencyMs <= CUSTODIAN_SLA_MS && alert.status !== 'expired'
    const unlockToken = body.action === 'authorize' ? genUnlockToken() : ''
    const newStatus: AedCustodianAlertRow['status'] = body.action === 'authorize' ? 'acknowledged' : 'rejected'
    const commandStatus: AedCustodianAlertRow['unlock_command_status'] = body.action === 'authorize' ? 'issued' : 'not_issued'

    db.prepare(`UPDATE aed_custodian_alerts SET
      status = ?, responded_time_ms = ?, response_latency_ms = ?, sla_met = ?,
      unlock_action = ?, unlock_command_status = ?, unlock_token = ?, responder_user_id = ?,
      notes = COALESCE(?, notes), updated_at = ?
      WHERE id = ?`).run(
      newStatus, now, responseLatencyMs, slaMet ? 1 : 0,
      body.action, commandStatus, unlockToken, callerId,
      body.notes ?? null, now,
      alert.id
    )

    const responder = get<UserRow>('SELECT * FROM users WHERE id = ?', callerId)
    if (body.action === 'authorize') {
      logAudit(aedId, 'custodian_acknowledged', `责任人 ${responder?.name || callerId} 已确认授权（用时 ${responseLatencyMs}ms）`, callerId, responder?.name || '')
      logAudit(aedId, 'unlock_issued', '已签发授权令牌（交由后续 IoT 网关承接，本期不执行物理操作）', callerId, responder?.name || '')
    } else {
      logAudit(aedId, 'custodian_rejected', `责任人 ${responder?.name || callerId} 已拒绝`, callerId, responder?.name || '')
    }

    res.json(success({
      alertId: alert.id,
      status: newStatus,
      unlockAction: body.action,
      commandStatus,
      unlockToken: body.action === 'authorize' ? unlockToken : undefined,
      respondedTimeMs: now,
      responseLatencyMs,
      slaMet,
    }, body.action === 'authorize' ? '责任人已确认授权，请取用 AED' : '责任人已拒绝'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// GET /api/aed/custodian-alerts/pending — 责任人待处理求助（收件箱）
aedRouter.get('/custodian-alerts/pending', authMiddleware, (req, res) => {
  try {
    const callerId = callerOf(req)
    // 规格修正：primary + backup 均可在收件箱看到自己名下设备待处理的求助
    const rows = all<AedCustodianAlertRow>(`
      SELECT ca.* FROM aed_custodian_alerts ca
      JOIN aed_managers am ON am.aed_id = ca.aed_id
      WHERE am.user_id = ? AND ca.status IN ('pending','sent','unreachable')
      ORDER BY ca.notify_time_ms DESC
    `, callerId)
    const alerts = rows.map(r => rowToAlert(refreshExpiry(r)))
    res.json(success(alerts))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/**
 * GET /api/aed/:id/custodian-alerts/:alertId — 状态回读（惰性过期）。
 *
 * ★ 安全收敛（2026-12-01，第三层「已登录但可越权」审计）：此前**只校验登录**，
 * 不校验调用者与该告警的关系 ⇒ 任意登录用户只要猜到/遍历 `alertId` 即可读取**他人**
 * 的求助记录（含求助者姓名、责任人姓名、SLA、解锁状态）。实测攻击者 200。
 *
 * 现要求调用者是 **该告警的求助者本人 / 该 AED 的责任人 / 平台管理员**
 * （与 `revoke-consent` 已有的判据一致，但后者漏了平台管理员分支，此处一并补齐）。
 * 无权时返回 **404**（不返回 403 —— 避免把「该 alertId 存在」这一信息泄漏给枚举者）。
 */
aedRouter.get('/:id/custodian-alerts/:alertId', authMiddleware, (req, res) => {
  try {
    const callerId = callerOf(req)
    if (!callerId) return res.status(401).json(error('未登录'))
    const aedId = getParam(req, 'id')
    const row = get<AedCustodianAlertRow>(
      'SELECT * FROM aed_custodian_alerts WHERE id = ? AND aed_id = ?',
      getParam(req, 'alertId'), aedId
    )
    if (!row) return res.status(404).json(error('求助记录不存在', AlertCode.ALERT_NOT_FOUND))
    // 归属校验：求助者本人 ∨ 本 AED 责任人 ∨ 平台管理员。无权一律 404（不泄漏 alertId 是否存在）。
    const isRequester = row.requester_user_id === callerId
    const isCustodian = !!get<{ one: number }>(
      'SELECT 1 AS one FROM aed_managers WHERE aed_id = ? AND user_id = ? LIMIT 1',
      aedId, callerId
    )
    if (!isRequester && !isCustodian && !isPlatformAdminUser(callerId)) {
      return res.status(404).json(error('求助记录不存在', AlertCode.ALERT_NOT_FOUND))
    }
    res.json(success(rowToAlert(refreshExpiry(row))))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

// POST /api/aed/:id/custodian-alerts/:alertId/revoke-consent — 撤回信息共享（PIPL）
aedRouter.post('/:id/custodian-alerts/:alertId/revoke-consent', authMiddleware, validate(ConsentRevokeInput), (req, res) => {
  try {
    const callerId = callerOf(req)
    const aedId = getParam(req, 'id')
    const row = get<AedCustodianAlertRow>(
      'SELECT * FROM aed_custodian_alerts WHERE id = ? AND aed_id = ?',
      getParam(req, 'alertId'), aedId
    )
    if (!row) return res.status(404).json(error('求助记录不存在', AlertCode.ALERT_NOT_FOUND))

    // 仅「急救者本人」/「该设备责任人」/「平台管理员」可撤回（与 GET 的判据保持一致）
    const isRequester = row.requester_user_id === callerId
    const isCustodian = !!get<{ one: number }>(
      'SELECT 1 AS one FROM aed_managers WHERE aed_id = ? AND user_id = ? LIMIT 1',
      aedId, callerId
    )
    if (!isRequester && !isCustodian && !isPlatformAdminUser(callerId)) {
      return res.status(403).json(error('无权撤回该求助的信息共享', AlertCode.NOT_CUSTODIAN))
    }

    const now = Date.now()
    db.prepare(
      'UPDATE aed_custodian_alerts SET consent_granted = 0, consent_revoked_at_ms = ?, updated_at = ? WHERE id = ?'
    ).run(now, now, row.id)
    logAudit(aedId, 'custodian_consent_revoked', '急救者撤回信息共享同意', callerId, '')

    res.json(success({ alertId: row.id, consentGranted: false, revokedAtMs: now }, '已撤回信息共享'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})
