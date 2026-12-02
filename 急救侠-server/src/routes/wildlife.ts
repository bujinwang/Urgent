import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error } from '../types'
import type { WildlifeReportRow, WildlifeRescueTaskRow, WildlifeOrgRow } from '../types/rows'
import { authMiddleware, identityOf } from '../middleware/auth'

export const wildlifeRouter = Router()

/** 允许的上报分类（白名单 ⇒ 未知分类不能用来跳过下面的兴趣校验）。 */
const REPORT_CATEGORIES: readonly string[] = ['pet', 'wildlife']

/**
 * ★ 安全收敛（2026-12-01）：
 * ① 此前匿名 + `body.userId` ⇒ 可冒充他人上报；
 * ② 志愿类型校验只在 `category==='wildlife'` 分支做，而 `cat` 取自 body
 *    ⇒ 传 `category='pet'`（或任意未识别值）即可**绕过**校验后写入同一张表。
 * 现改为：登录 + 身份取自令牌 + **按白名单分类**校验**令牌用户本人**的兴趣方向。
 * （分类语义保持不变：wildlife 需 wildlife 兴趣；pet 需 pet 或 wildlife 兴趣。）
 */
wildlifeRouter.post('/report', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { category, species, description, lat, lng, location, photos } = req.body
    if (!species) return res.json(error('参数不完整'))
    const cat = category || 'wildlife'
    if (!REPORT_CATEGORIES.includes(cat)) return res.json(error('不支持的上报分类'))

    // 以**令牌身份**（而非 body.userId）校验兴趣方向
    const user = get<{ volunteer_type: string; name: string }>(
      'SELECT volunteer_type, name FROM users WHERE id=?',
      userId
    )
    if (!user) return res.status(401).json(error('用户不存在'))
    const vt = user.volunteer_type || ''
    const allowed = cat === 'wildlife' ? vt.includes('wildlife') : (vt.includes('pet') || vt.includes('wildlife'))
    if (!allowed) return res.json(error('仅选择对应救援方向的用户可上报'))

    db.prepare('INSERT INTO wildlife_reports (id,user_id,user_name,category,species,description,lat,lng,location,photos) VALUES (?,?,?,?,?,?,?,?,?,?)').run('wr_'+Date.now() + '_' + Math.random().toString(36).slice(2, 6), userId, user.name || '', cat, species, description||'', lat||0, lng||0, location||'', photos||'')
    res.json(success(null, '已上报'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

wildlifeRouter.get('/reports', (req, res) => {
  try {
    const cat = req.query.category as string
    let sql = 'SELECT * FROM wildlife_reports'
    const params: string[] = []
    if (cat) { sql += ' WHERE category=?'; params.push(cat) }
    sql += ' ORDER BY created_at DESC LIMIT 30'
    const rows = all<WildlifeReportRow>(sql, ...params)
    // ★ 安全收敛（扇出审计 F3）：此前匿名返回 `userId` / `assignedTo`，而手机号注册用户的
    // `users.id` 就是 `'u_' + 手机号` ⇒ 匿名可批量还原上报者手机号。
    // 前端只渲染 `userName`（`pages/wildlife/index.vue:19`），故直接不返回 id 字段。
    res.json(success(rows.map((r: WildlifeReportRow) => ({ id: r.id, userName: r.user_name, category: r.category, species: r.species, description: r.description, lat: r.lat, lng: r.lng, location: r.location, photos: r.photos, status: r.status, createdAt: r.created_at }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

/**
 * ★ 安全收敛（2026-12-01，扇出审计 F1）：
 * 此前**匿名**且发起人取自 `body.leaderId` ⇒「必须是保护机构成员」这道校验形同虚设：
 * 攻击者匿名读 `GET /conservation-orgs` 拿到某管理员的 userId，再把它塞进 leaderId，
 * 校验就通过了，从而以**受害者名义**发起救援、并把任意报告置为已指派。
 * 现改为：登录 + 发起人取自令牌；leaderName 也从库里取，不信 body。
 */
wildlifeRouter.post('/rescue', authMiddleware, (req, res) => {
  try {
    const leaderId = identityOf(req)
    if (!leaderId) return res.status(401).json(error('未登录'))
    const { title, species, description, address, lat, lng, volunteersNeeded, reportId } = req.body
    if (!title) return res.json(error('参数不完整'))
    // Only conservation org members can initiate wildlife rescue（判据作用于**调用者本人**）
    const isConservation = db.prepare(
      "SELECT 1 FROM organization_members om JOIN organizations o ON o.id=om.org_id WHERE om.user_id=? AND o.type='conservation'"
    ).get(leaderId)
    if (!isConservation) return res.json(error('仅保护机构成员可发起野生动物救援。请报告给当地林业部门'))
    const leaderName = (get<{ name: string }>('SELECT name FROM users WHERE id=?', leaderId))?.name || ''
    const tid = 'wl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT INTO wildlife_rescue_tasks (id,report_id,title,species,description,address,lat,lng,volunteers_needed,leader_id,leader_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(tid, reportId||'', title, species||'', description||'', address||'', lat||0, lng||0, volunteersNeeded||3, leaderId, leaderName)
    if (reportId) db.prepare("UPDATE wildlife_reports SET status='assigned', assigned_to=? WHERE id=?").run(leaderId, reportId)
    res.json(success({ id: tid }, '救援已发起'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// GET /api/wildlife/conservation-orgs
wildlifeRouter.get('/conservation-orgs', (_req, res) => {
  try {
    const rows = all<WildlifeOrgRow>("SELECT * FROM organizations WHERE type='conservation'")
    // ★ 扇出审计 F1：此前匿名返回 `adminUserId` —— 这正是「冒名发起救援」的原材料。
    // 该端点前端无调用方，公开 id/name 足够展示，不再外泄账号标识。
    res.json(success(rows.map((r: WildlifeOrgRow) => ({ id: r.id, name: r.name }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

wildlifeRouter.get('/rescue', (_req, res) => {
  try {
    const rows = all<WildlifeRescueTaskRow>('SELECT * FROM wildlife_rescue_tasks ORDER BY created_at DESC LIMIT 20')
    res.json(success(rows.map((r: WildlifeRescueTaskRow) => ({ id: r.id, reportId: r.report_id, title: r.title, species: r.species, description: r.description, address: r.address, volunteersNeeded: r.volunteers_needed, volunteersResponded: r.volunteers_responded, leaderId: r.leader_id, leaderName: r.leader_name, status: r.status, createdAt: r.created_at }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})
