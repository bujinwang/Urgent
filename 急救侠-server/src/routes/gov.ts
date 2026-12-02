/**
 * 政府数据监管看板路由（P2-8）
 *
 * 鉴权：/me 与 /dashboard 走 `govMiddleware`（独立 gov 令牌 + gov_viewers.active 回查）；
 *       /viewers* 管理端点走业务 `authMiddleware` + 内联 is_leader 校验。
 * 脱敏：**响应零 PII**（无姓名/手机/任何 *_user_id），仅输出计数/比率/分布/district/channel。
 * 口径：district 归一化 `COALESCE(NULLIF(district,''),'__UNASSIGNED__')`（未分区不排除）；
 *       冷启动无样本 → 指标返 `null`（禁止用 0 冒充）。
 */

import { Router, Request } from 'express'
import db, { get, all } from '../db'
import {
  success, error,
  GovLoginInput, GovViewerInput, GovViewerUpdateInput,
} from '../types'
import type {
  GovDashboard, GovMeta, GovResponseTime, GovAed, GovTasks,
  GovRescue, GovPeople, GovDistrictRow, GovTrendPoint, GovChannelRow,
  GovServiceHours, ServiceHoursBreakdownItem, ActivityType,
} from '../types'
import type { GovViewerRow, NamedCountRow } from '../types/rows'
import { validate } from '../middleware/validate'
import { authMiddleware } from '../middleware/auth'
import type { AuthPayload } from '../middleware/auth'
import { COUNTING_WHERE } from '../services/serviceLog'
import {
  govMiddleware, govContextOf, signGovToken, hashPassword, verifyPassword,
  parseDistricts,
} from '../middleware/govAuth'
import type { GovContext } from '../middleware/govAuth'

export const govRouter = Router()

/** 读取路由参数为字符串（`validate` 中间件会使 `req.params` 推导为 ParamsDictionary）。 */
function paramStr(req: Request, name: string): string {
  const v = (req.params as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(v) ? (v[0] || '') : (v || '')
}

const UNASSIGNED = '__UNASSIGNED__'
/** district 归一化表达式（唯一权威口径） */
const DISTRICT_EXPR = "COALESCE(NULLIF(district,''),'__UNASSIGNED__')"
const DAY_MS = 86400000

type Param = string | number

/**
 * 区县过滤范围：
 * - `undefined` ⇒ **不过滤**（全域，仅 `scopeAll` 账号可走到）
 * - `string`   ⇒ 单个区县
 * - `string[]` ⇒ **授权区县的并集**（收窄账号未指定区县时使用；空数组 ⇒ 无数据）
 *
 * ★ 扇出复核 [8]：早期实现只支持单个区县，导致「收窄账号不传 district」只能二选一：
 * 要么跳过校验泄漏全域数据（漏洞），要么 403（把真实政府账号挡在门外，且与
 * 设计文档「缺省时按授权区县聚合」不符）。引入并集后两者兼得。
 */
type DistrictScope = string | string[] | undefined

/** 按范围生成 district 直连过滤片段（aed_devices/tasks/rescue_records）。 */
function districtFilter(scope: DistrictScope): { sql: string; params: Param[] } {
  if (!scope) return { sql: '', params: [] }
  const list = Array.isArray(scope) ? scope : [scope]
  if (list.length === 0) return { sql: ' AND 1 = 0', params: [] } // 无授权区县 ⇒ 零数据，绝不退化为全域
  if (list.length === 1) {
    const d = list[0]
    if (d === UNASSIGNED) return { sql: " AND (district IS NULL OR district='')", params: [] }
    return { sql: ' AND district = ?', params: [d] }
  }
  const named = list.filter((d) => d !== UNASSIGNED)
  const clauses: string[] = []
  if (named.length > 0) clauses.push(`district IN (${named.map(() => '?').join(',')})`)
  if (named.length !== list.length) clauses.push("(district IS NULL OR district='')")
  return { sql: ` AND (${clauses.join(' OR ')})`, params: named }
}

/** 按范围生成“经 aed_devices 关联”的过滤片段（alerts/pickups）。 */
function aedDistrictFilter(scope: DistrictScope): { sql: string; params: Param[] } {
  if (!scope) return { sql: '', params: [] }
  const list = Array.isArray(scope) ? scope : [scope]
  if (list.length === 0) return { sql: ' AND 1 = 0', params: [] }
  const named = list.filter((d) => d !== UNASSIGNED)
  // 关联子查询里用同一套 districtFilter 语义
  const inner = districtFilter(Array.isArray(scope) && named.length !== list.length ? list : scope)
  return {
    sql: ` AND aed_id IN (SELECT id FROM aed_devices WHERE 1=1${inner.sql})`,
    params: inner.params,
  }
}

/** nearest-rank P95（无样本 → null） */
function p95(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.max(0, Math.ceil(0.95 * sorted.length) - 1)
  return sorted[idx]
}

const DATA_GAPS = [
  'coverage_denominator:人口/面积基线缺失，M2/M3 仅标注',
  'district_dimension:district 待录入/回填',
]

// ---------- 指标构建（纯计数/比率，无 PII） ----------

function buildResponseTime(fromMs: number, toMs: number, scope?: DistrictScope): GovResponseTime {
  const f = aedDistrictFilter(scope)

  const alertRow = get<{ total: number; expired: number | null }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status='expired' THEN 1 ELSE 0 END) AS expired
     FROM aed_custodian_alerts WHERE notify_time_ms BETWEEN ? AND ?${f.sql}`,
    fromMs, toMs, ...f.params
  )
  const alertTotal = alertRow?.total ?? 0
  const expired = alertRow?.expired ?? 0
  const hasData = alertTotal > 0
  const noResponseRate = alertTotal > 0 ? expired / alertTotal : null

  const latRows = all<{ v: number }>(
    `SELECT response_latency_ms AS v FROM aed_custodian_alerts
     WHERE status IN ('acknowledged','rejected') AND response_latency_ms IS NOT NULL
       AND notify_time_ms BETWEEN ? AND ?${f.sql}`,
    fromMs, toMs, ...f.params
  )
  const latencies = latRows.map((r) => r.v)

  const slaRow = get<{ n: number; ok: number | null }>(
    `SELECT COUNT(*) AS n, SUM(CASE WHEN sla_met=1 THEN 1 ELSE 0 END) AS ok
     FROM aed_custodian_alerts
     WHERE notify_time_ms BETWEEN ? AND ? AND responded_time_ms IS NOT NULL AND sla_met IS NOT NULL${f.sql}`,
    fromMs, toMs, ...f.params
  )
  const slaN = slaRow?.n ?? 0
  const slaOk = slaRow?.ok ?? 0

  const chRows = all<NamedCountRow>(
    `SELECT channel AS key, COUNT(*) AS cnt FROM aed_custodian_alerts
     WHERE notify_time_ms BETWEEN ? AND ?${f.sql} GROUP BY channel`,
    fromMs, toMs, ...f.params
  )
  const channelDistribution: GovChannelRow[] = chRows.map((r) => ({
    channel: r.key, count: r.cnt, ratio: alertTotal > 0 ? r.cnt / alertTotal : 0,
  }))

  const trendRows = all<{ d: string; v: number | null }>(
    `SELECT date(notify_time_ms/1000,'unixepoch') AS d, response_latency_ms AS v
     FROM aed_custodian_alerts WHERE notify_time_ms BETWEEN ? AND ?${f.sql} ORDER BY d ASC`,
    fromMs, toMs, ...f.params
  )
  const byDay = new Map<string, number[]>()
  for (const r of trendRows) {
    if (!r.d) continue
    const arr = byDay.get(r.d) || []
    if (r.v !== null) arr.push(r.v)
    byDay.set(r.d, arr)
  }
  const trend: GovTrendPoint[] = [...byDay.entries()].map(([date, vals]) => ({
    date, p95Ms: p95(vals), count: vals.length,
  }))

  return {
    hasData,
    sampleSize: latencies.length,
    p95Ms: p95(latencies),
    slaRate: slaN > 0 ? slaOk / slaN : null,
    noResponseRate,
    alertTotal,
    trend,
    channelDistribution,
  }
}

function buildAed(fromMs: number, toMs: number, scope?: DistrictScope): GovAed {
  const f = districtFilter(scope)
  const row = get<{ total: number; available: number | null }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status='available' THEN 1 ELSE 0 END) AS available
     FROM aed_devices WHERE 1=1${f.sql}`,
    ...f.params
  )
  const total = row?.total ?? 0
  const available = row?.available ?? 0

  const af = aedDistrictFilter(scope)
  const isoFrom = new Date(fromMs).toISOString()
  const isoTo = new Date(toMs).toISOString()
  const pickupsRow = get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM aed_pickups
     WHERE date(pickup_time) BETWEEN date(?) AND date(?)${af.sql}`,
    isoFrom, isoTo, ...af.params
  )
  // ★ 复核 [8]：此前 activePickups 未按区县过滤（同函数的 pickups 却过滤了）
  const activeRow = get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM aed_pickups WHERE return_time IS NULL${af.sql}`, ...af.params)

  return {
    total,
    available,
    availabilityRate: total > 0 ? available / total : null,
    pickups: pickupsRow?.cnt ?? 0,
    activePickups: activeRow?.cnt ?? 0,
    // 覆盖率：分母（人口/面积基线）缺失 → 恒 null + dataGap，不做除法、不显示 0
    coverage: { per10k: null, perKm2: null, dataGap: true },
  }
}

function buildTasks(fromMs: number, toMs: number, scope?: DistrictScope): GovTasks {
  const f = districtFilter(scope)
  const isoFrom = new Date(fromMs).toISOString()
  const isoTo = new Date(toMs).toISOString()

  const row = get<{ total: number; completed: number | null }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed
     FROM tasks WHERE date(created_at) BETWEEN date(?) AND date(?)${f.sql}`,
    isoFrom, isoTo, ...f.params
  )
  const total = row?.total ?? 0
  const completed = row?.completed ?? 0

  const types = all<NamedCountRow>(
    `SELECT type AS key, COUNT(*) AS cnt FROM tasks
     WHERE date(created_at) BETWEEN date(?) AND date(?)${f.sql} GROUP BY type`,
    isoFrom, isoTo, ...f.params
  )
  const hours = all<{ hour: number; cnt: number }>(
    `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour, COUNT(*) AS cnt FROM tasks
     WHERE date(created_at) BETWEEN date(?) AND date(?)${f.sql} GROUP BY hour ORDER BY hour`,
    isoFrom, isoTo, ...f.params
  )

  return {
    total,
    completed,
    completionRate: total > 0 ? completed / total : null,
    typeDistribution: types.map((t) => ({ type: t.key, count: t.cnt })),
    hourlyDistribution: hours.map((h) => ({ hour: h.hour, count: h.cnt })),
  }
}

function buildRescue(fromMs: number, toMs: number, scope?: DistrictScope): GovRescue {
  const isoFrom = new Date(fromMs).toISOString()
  const isoTo = new Date(toMs).toISOString()
  // ★ 扇出审计 [8]：此前**从不**按 district 过滤 ⇒ 区县账号也看到全域救援数。
  // `rescue_records.district` 由迁移 035 引入；`rescue_cases` 无该列，故只过滤前者。
  const f = districtFilter(scope)
  const rr = get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM rescue_records WHERE date(date) BETWEEN date(?) AND date(?)${f.sql}`,
    isoFrom, isoTo, ...f.params
  )
  const rc = get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM rescue_cases WHERE date(date) BETWEEN date(?) AND date(?)',
    isoFrom, isoTo
  )
  return { records: rr?.cnt ?? 0, cases: rc?.cnt ?? 0 }
}

function buildPeople(): GovPeople {
  const cert = get<{ cnt: number }>("SELECT COUNT(DISTINCT user_id) AS cnt FROM certificates WHERE status='active'")
  const orgs = get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM organizations')
  const orgMembers = get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM organization_members')

  // 在线：心跳优先，兜底 stats 快照
  let heartbeat = 0
  try {
    const row = get<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM volunteer_locations WHERE updated_at >= datetime('now','-10 minutes')"
    )
    heartbeat = row?.cnt ?? 0
  } catch {
    heartbeat = 0
  }
  const statsRow = get<{ online_volunteers: number }>('SELECT online_volunteers FROM stats WHERE id = 1')
  const onlineVolunteers = heartbeat > 0 ? heartbeat : (statsRow?.online_volunteers ?? 0)

  return {
    certifiedVolunteers: cert?.cnt ?? 0,
    onlineVolunteers,
    organizations: orgs?.cnt ?? 0,
    orgMembers: orgMembers?.cnt ?? 0,
  }
}

/**
 * 志愿服务聚合（★ T05 / §4.3 #7）—— **零 PII**、**冷启动 ⇒ `null`**。
 *
 * - 计入口径**复用** `serviceLog.COUNTING_WHERE`（已闭合 ∧ `is_drill=0` ∧ `confirmed`）。
 * - ⚠️ **不含任何身份字段**（`userId`/`name`/`phone`）—— 只有聚合。
 * - ⚠️ **无计数中的台账 ⇒ 返回 `null`**（绝不 0 兜底）—— 与 `people` 不同，后者是"结构性计数"，
 *   而服务时长"冷启动 = 无数据"须显式区分（`NEXT_STEPS.md:556` 取向）。
 * - ★ **T42（v1.6，§4.5-④）判据 = "有无台账行"**：**有行 ⇒ 返回对象**（`totalMinutes` **可为 0**），
 *   **无行 ⇒ `null`**。**0 分钟是一个事实、`null` 表示无数据** —— 二者不混（与 `/me` 口径统一）。
 * - ⚠️ **不做区县过滤**：`volunteer_service_logs` **没有 district 列**（表设计如此），
 *   故与 `people` 一样是**全局**聚合；若日后要按区县出服务时长，须先给台账加区域维度（独立设计）。
 */
function buildServiceHours(): GovServiceHours | null {
  const rows = all<{ activity_type: ActivityType; minutes: number; cnt: number }>(
    `SELECT activity_type, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(*) AS cnt
     FROM volunteer_service_logs WHERE ${COUNTING_WHERE}
     GROUP BY activity_type ORDER BY minutes DESC`
  )
  const byActivityType: ServiceHoursBreakdownItem[] = rows.map((r) => ({
    activityType: r.activity_type, minutes: r.minutes, count: r.cnt,
  }))
  const totalMinutes = byActivityType.reduce((s, b) => s + b.minutes, 0)

  // ★ T42（v1.6，§4.5-④）：`null` 判据 = **「有无计数中的台账行」**，**不是「分钟数是否为 0」**。
  //   理由：**0 分钟是一个事实（他确实参与过 —— 例如 `started_at_ms == ended_at_ms` 的已确认行）**，
  //   而 `null` 只表达「无数据」—— 两者不该混。本判据与 `/service-hours/me` **统一**
  //   （后者对同一条零时长行返回 `totalMinutes:0` 且 `breakdown` 有 1 项）。
  //   ⚠️ `rows` 是**按 `activity_type` 分组**后的结果；只要有一个分组 ⇒ 必有计数行
  //   （即使该分组合计为 0 分钟）⇒ `rows.length > 0`。
  //   ⚠️ 若把判据改回 `totalMinutes <= 0` ⇒ `service-hours-gov.test.ts` 的 T42 用例必红。
  if (rows.length === 0) return null // 冷启动（无计数中的台账）：绝不 0 兜底

  // ★ T41（v1.6，§4.5-③）：人次**去重** —— 一人多机构**不得**被数成多人。
  // ⚠️ 总时长（上方 `totalMinutes`）**直接对台账 `SUM`、只算一次**，**不经**「各机构汇总相加」
  //    （后者会因「一人多机构」而**翻倍**）—— 这也是本函数**不 JOIN `organization_members`** 的原因。
  const participantCount = get<{ c: number }>(
    `SELECT COUNT(DISTINCT user_id) AS c FROM volunteer_service_logs WHERE ${COUNTING_WHERE}`
  )?.c ?? 0

  return { totalMinutes, participantCount, byActivityType }
}

function buildDistricts(
  fromMs: number,
  toMs: number,
  scope: { scopeAll: boolean; districts: string[] }
): GovDistrictRow[] {
  const rows = all<{ d: string }>(`
    SELECT DISTINCT COALESCE(NULLIF(district,''),'__UNASSIGNED__') AS d FROM aed_devices
    UNION SELECT DISTINCT COALESCE(NULLIF(district,''),'__UNASSIGNED__') FROM tasks
  `)
  let keys = rows.map((r) => r.d)
  if (!scope.scopeAll) {
    const allowed = new Set(scope.districts)
    keys = keys.filter((d) => allowed.has(d))
  }
  keys.sort()

  const isoFrom = new Date(fromMs).toISOString()
  const isoTo = new Date(toMs).toISOString()

  return keys.map((d) => {
    const aedRow = get<{ total: number; available: number | null }>(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status='available' THEN 1 ELSE 0 END) AS available
       FROM aed_devices WHERE ${DISTRICT_EXPR} = ?`, d
    )
    const taskRow = get<{ total: number; completed: number | null }>(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed
       FROM tasks WHERE date(created_at) BETWEEN date(?) AND date(?) AND ${DISTRICT_EXPR} = ?`,
      isoFrom, isoTo, d
    )
    const alertRow = get<{ total: number }>(
      `SELECT COUNT(*) AS total FROM aed_custodian_alerts
       WHERE notify_time_ms BETWEEN ? AND ?
         AND aed_id IN (SELECT id FROM aed_devices WHERE ${DISTRICT_EXPR} = ?)`,
      fromMs, toMs, d
    )
    const latRows = all<{ v: number }>(
      `SELECT response_latency_ms AS v FROM aed_custodian_alerts
       WHERE status IN ('acknowledged','rejected') AND response_latency_ms IS NOT NULL
         AND notify_time_ms BETWEEN ? AND ?
         AND aed_id IN (SELECT id FROM aed_devices WHERE ${DISTRICT_EXPR} = ?)`,
      fromMs, toMs, d
    )
    const slaRow = get<{ n: number; ok: number | null }>(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN sla_met=1 THEN 1 ELSE 0 END) AS ok
       FROM aed_custodian_alerts
       WHERE notify_time_ms BETWEEN ? AND ? AND responded_time_ms IS NOT NULL AND sla_met IS NOT NULL
         AND aed_id IN (SELECT id FROM aed_devices WHERE ${DISTRICT_EXPR} = ?)`,
      fromMs, toMs, d
    )

    const aedTotal = aedRow?.total ?? 0
    const taskTotal = taskRow?.total ?? 0
    const taskCompleted = taskRow?.completed ?? 0
    const slaN = slaRow?.n ?? 0
    const slaOk = slaRow?.ok ?? 0

    return {
      district: d,
      aedCount: aedTotal,
      aedAvailableRate: aedTotal > 0 ? (aedRow?.available ?? 0) / aedTotal : null,
      responseP95Ms: p95(latRows.map((r) => r.v)),
      slaRate: slaN > 0 ? slaOk / slaN : null,
      alertTotal: alertRow?.total ?? 0,
      taskCount: taskTotal,
      taskCompletionRate: taskTotal > 0 ? taskCompleted / taskTotal : null,
      coveragePer10k: null,
    }
  })
}

// ---------- 公开：政府登录 ----------

govRouter.post('/login', validate(GovLoginInput), (req, res) => {
  try {
    const { username, password } = req.body as { username: string; password: string }
    const viewer = get<GovViewerRow>('SELECT * FROM gov_viewers WHERE username = ?', username)
    if (!viewer || !verifyPassword(password, viewer.password_hash)) {
      return res.status(401).json(error('用户名或密码错误'))
    }
    if (viewer.active !== 1) return res.status(403).json(error('账号已停用'))

    const token = signGovToken({ govViewerId: viewer.id, name: viewer.name })
    db.prepare('UPDATE gov_viewers SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .run(Date.now(), Date.now(), viewer.id)

    res.json(success({
      token,
      viewer: {
        id: viewer.id,
        name: viewer.name,
        orgName: viewer.org_name,
        scopeAll: viewer.scope_all === 1,
        districts: parseDistricts(viewer.scope_districts),
      },
    }, '登录成功'))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})

// ---------- 受保护：当前身份 / 看板聚合 ----------

govRouter.get('/me', govMiddleware, (req, res) => {
  const ctx = govContextOf(req)
  if (!ctx) return res.status(401).json(error('未登录'))
  res.json(success({
    viewerId: ctx.viewerId, name: ctx.name, orgName: ctx.orgName,
    scopeAll: ctx.scopeAll, districts: ctx.districts,
  }))
})

govRouter.get('/dashboard', govMiddleware, (req, res) => {
  try {
    const ctx = govContextOf(req)
    if (!ctx) return res.status(401).json(error('未登录'))

    const now = Date.now()
    const q = req.query
    const windowDays = q.window ? Number(q.window) : 30
    const from = q.window ? now - windowDays * DAY_MS : (q.from ? Number(q.from) : now - 30 * DAY_MS)
    const to = q.to ? Number(q.to) : now
    const district = typeof q.district === 'string' && q.district ? q.district : undefined

    // ★ 扇出审计 [8]：此前**不传 district**（或传 `?district=A&district=B` 使其变成数组 ⇒
    // `typeof !== 'string'` ⇒ undefined）时会**跳过**校验，直接返回**全域**汇总
    // ⇒ 区县受限账号可越权拿到全市数据。
    //
    // ★★ 复核修正（同一轮）：最初改成「不传 district 就 403」，但那会把**真实收窄账号的首屏
    // 直接挡在门外**（前端首次加载从不传 district），且与设计文档「缺省时按授权区县聚合」不符。
    // 现改为**按授权区县并集**过滤：指定区县 ⇒ 必须是授权区县；未指定 ⇒ 用全部授权区县；
    // 授权区县为空 ⇒ 零数据（`districtFilter([])` 产出 `AND 1=0`），绝不退化为全域。
    let scope: DistrictScope
    if (ctx.scopeAll) {
      scope = district // 全域账号：按请求区县过滤，未指定则全域
    } else {
      if (district && !ctx.districts.includes(district)) {
        return res.status(403).json(error('无权访问该区域'))
      }
      scope = district ?? ctx.districts
    }

    const meta: GovMeta = {
      from, to, windowDays, district: district ?? null, generatedAt: now, dataGaps: DATA_GAPS,
    }

    const dashboard: GovDashboard = {
      meta,
      responseTime: buildResponseTime(from, to, scope),
      aed: buildAed(from, to, scope),
      tasks: buildTasks(from, to, scope),
      rescue: buildRescue(from, to, scope),
      people: buildPeople(),
      districts: buildDistricts(from, to, { scopeAll: ctx.scopeAll, districts: ctx.districts }),
      serviceHours: buildServiceHours(),
    }

    res.json(success(dashboard))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})

// ---------- 管理：政府账号（业务 authMiddleware + 平台管理员） ----------

/**
 * 依赖**平台管理员**（`is_platform_admin`）：政府账号属平台级管理对象，
 * 队伍队长（队伍角色）无权管理 —— 拆分前此处判 `is_leader`。
 */
function leaderOnly(
  req: Parameters<typeof authMiddleware>[0],
  res: Parameters<typeof authMiddleware>[1],
  next: Parameters<typeof authMiddleware>[2]
) {
  const auth = (req as { auth?: AuthPayload }).auth
  if (!auth) return res.status(401).json(error('未登录'))
  const userId = auth.userId || auth.openid
  if (!userId) return res.status(401).json(error('未登录'))
  const user = get<{ is_platform_admin: number }>('SELECT is_platform_admin FROM users WHERE id = ?', userId)
  if (!user || !user.is_platform_admin) return res.status(403).json(error('仅管理员可执行此操作'))
  next()
}

govRouter.get('/viewers', authMiddleware, leaderOnly, (_req, res) => {
  try {
    const rows = all<GovViewerRow>('SELECT * FROM gov_viewers ORDER BY created_at DESC')
    // 绝不返回 password_hash
    res.json(success(rows.map((r) => ({
      id: r.id, username: r.username, name: r.name, orgName: r.org_name,
      scopeAll: r.scope_all === 1, districts: parseDistricts(r.scope_districts),
      active: r.active === 1, lastLoginAt: r.last_login_at,
    }))))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})

govRouter.post('/viewers', authMiddleware, leaderOnly, validate(GovViewerInput), (req, res) => {
  try {
    const body = req.body as {
      username: string; password: string; name?: string; orgName?: string
      scopeAll?: boolean; scopeDistricts?: string[]
    }
    const exists = get<{ id: string }>('SELECT id FROM gov_viewers WHERE username = ?', body.username)
    if (exists) return res.status(400).json(error('用户名已存在'))

    const now = Date.now()
    const id = 'gv_' + now
    db.prepare(`INSERT INTO gov_viewers
      (id, username, password_hash, name, org_name, scope_all, scope_districts, allowed_ips, active, last_login_at, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, body.username, hashPassword(body.password), body.name || '', body.orgName || '',
      body.scopeAll ? 1 : 0, JSON.stringify(body.scopeDistricts || []), '', 1, null, now, now
    )
    res.json(success({ id }, '已创建政府账号'))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})

govRouter.put('/viewers/:id', authMiddleware, leaderOnly, validate(GovViewerUpdateInput), (req, res) => {
  try {
    const id = paramStr(req, 'id')
    const viewer = get<GovViewerRow>('SELECT * FROM gov_viewers WHERE id = ?', id)
    if (!viewer) return res.status(404).json(error('政府账号不存在'))

    const b = req.body as {
      name?: string; orgName?: string; scopeAll?: boolean
      scopeDistricts?: string[]; active?: boolean; password?: string
    }
    const now = Date.now()
    db.prepare(`UPDATE gov_viewers SET
      name = ?, org_name = ?, scope_all = ?, scope_districts = ?, active = ?, password_hash = ?, updated_at = ?
      WHERE id = ?`).run(
      b.name ?? viewer.name,
      b.orgName ?? viewer.org_name,
      b.scopeAll === undefined ? viewer.scope_all : (b.scopeAll ? 1 : 0),
      b.scopeDistricts === undefined ? viewer.scope_districts : JSON.stringify(b.scopeDistricts),
      b.active === undefined ? viewer.active : (b.active ? 1 : 0),
      b.password ? hashPassword(b.password) : viewer.password_hash,
      now, id
    )
    res.json(success(null, '已更新'))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})

govRouter.delete('/viewers/:id', authMiddleware, leaderOnly, (req, res) => {
  try {
    const viewer = get<GovViewerRow>('SELECT * FROM gov_viewers WHERE id = ?', paramStr(req, 'id'))
    if (!viewer) return res.status(404).json(error('政府账号不存在'))
    db.prepare('UPDATE gov_viewers SET active = 0, updated_at = ? WHERE id = ?').run(Date.now(), paramStr(req, 'id'))
    res.json(success(null, '已停用'))
  } catch (e: unknown) {
    res.status(500).json(error(e instanceof Error ? e.message : '服务器错误'))
  }
})
