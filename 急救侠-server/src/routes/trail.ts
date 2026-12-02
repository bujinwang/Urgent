import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error } from '../types'
import type { HikerRow, UserTrailRow, TrailEventRow, TrailEventOrganizerRow } from '../types/rows'
import { authMiddleware, identityOf } from '../middleware/auth'

export const trailRouter = Router()

trailRouter.get('/hikers', (_req, res) => {
  try {
    const rows = all<HikerRow>('SELECT ut.*, u.tier, u.avatar, u.city, u.rescue_count FROM user_trails ut JOIN users u ON u.id=ut.user_id ORDER BY ut.total_distance DESC')
    res.json(success(rows.map((r: HikerRow) => ({ userId: r.user_id, userName: r.user_name, avatar: r.avatar, tier: r.tier, city: r.city, totalDistance: r.total_distance, totalElevation: r.total_elevation, hikesCompleted: r.hikes_completed, longestHike: r.longest_hike, lastHikeDate: r.last_hike_date, badge: r.badge, rescueCount: r.rescue_count }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

trailRouter.get('/experience/:userId', (req, res) => {
  try {
    const row = get<UserTrailRow>('SELECT * FROM user_trails WHERE user_id=?', req.params.userId)
    if (!row) return res.json(success({ totalDistance: 0, totalElevation: 0, hikesCompleted: 0, longestHike: 0, badge: '' }))
    res.json(success({ userId: row.user_id, userName: row.user_name, totalDistance: row.total_distance, totalElevation: row.total_elevation, hikesCompleted: row.hikes_completed, longestHike: row.longest_hike, lastHikeDate: row.last_hike_date, badge: row.badge }))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：此前匿名 + body.userId ⇒ 可给任意用户伪造徒步里程（刷徽章）。
// 现要求登录，**身份取自令牌**；body 里的 userId/userName 一律忽略。
trailRouter.post('/experience', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    // ★ 自作用可刷（2026-12-01）：`distance`/`elevation` 由客户端自报且可无限累加
    // （实测 3×100km ⇒ 300km，直接刷徽章与里程榜）。徒步里程无法在服务端核验，
    // 且本端点**无任何前端调用方** ⇒ 收紧为平台管理员（数据补录/运维）专用。
    const admin = get<{ is_platform_admin: number }>('SELECT is_platform_admin FROM users WHERE id = ?', userId)
    if (!admin?.is_platform_admin) {
      return res.status(403).json(error('仅平台管理员可录入徒步里程'))
    }
    const callerName = (get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId))?.name || ''
    const { distance, elevation, date } = req.body
    const d = parseFloat(distance) || 0; const e = parseFloat(elevation) || 0
    const ex = get<UserTrailRow>('SELECT * FROM user_trails WHERE user_id=?', userId)
    let badge = ''; const td = (ex?.total_distance || 0) + d; const te = (ex?.total_elevation || 0) + e
    if (td >= 500) badge = '🏔️ 雪山行者'; else if (td >= 200) badge = '⛰️ 山野达人'; else if (td >= 50) badge = '🥾 徒步爱好者'
    if (ex) db.prepare('UPDATE user_trails SET total_distance=?,total_elevation=?,hikes_completed=hikes_completed+1,last_hike_date=?,longest_hike=MAX(longest_hike,?),badge=? WHERE user_id=?').run(td, te, date || '', d, badge, userId)
    else db.prepare('INSERT INTO user_trails (id,user_id,user_name,total_distance,total_elevation,hikes_completed,last_hike_date,longest_hike,badge) VALUES (?,?,?,?,?,?,?,?,?)').run('ut_' + userId, userId, callerName, d, e, 1, date || '', d, badge)
    res.json(success(null, '已保存'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

trailRouter.get('/events', (_req, res) => {
  try {
    const rows = all<TrailEventRow>('SELECT * FROM trail_events ORDER BY date ASC LIMIT 20')
    res.json(success(rows.map((r: TrailEventRow) => ({ id: r.id, title: r.title, description: r.description, route: r.route, distance: r.distance, elevation: r.elevation, difficulty: r.difficulty, date: r.date, meetingPoint: r.meeting_point, maxParticipants: r.max_participants, currentParticipants: r.current_participants, organizerId: r.organizer_id, organizerName: r.organizer_name, status: r.status }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：此前匿名 + body.organizerId ⇒ 可冒名建活动。现组织者取自令牌。
trailRouter.post('/events', authMiddleware, (req, res) => {
  try {
    const organizerId = identityOf(req)
    if (!organizerId) return res.status(401).json(error('未登录'))
    const organizerName = (get<{ name: string }>('SELECT name FROM users WHERE id = ?', organizerId))?.name || ''
    // ★ 对象灌水（2026-12-01）：限每人每天建 5 个活动。
    const todayEvents = (get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM trail_events WHERE organizer_id = ? AND date(created_at) = date('now')", organizerId
    )?.c) ?? 0
    if (todayEvents >= 5) return res.status(429).json(error('今日创建活动已达上限'))
    const { title, description, route, distance, elevation, difficulty, date, meetingPoint, lat, lng, maxParticipants } = req.body
    if (!title) return res.json(error('参数不完整'))
    const eid = 'te_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT INTO trail_events (id,title,description,route,distance,elevation,difficulty,date,meeting_point,lat,lng,max_participants,organizer_id,organizer_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(eid, title, description || '', route || '', distance || 0, elevation || 0, difficulty || 'moderate', date, meetingPoint || '', lat || 0, lng || 0, maxParticipants || 20, organizerId, organizerName)
    res.json(success({ id: eid }, '已创建'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：此前匿名 + body.userId ⇒ 可替任意用户报名。现报名人取自令牌。
trailRouter.post('/events/:id/join', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const userName = (get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId))?.name || ''
    // ★ 幂等（第三层审计）：去重插入成功才 +1（此前无条件 +1 ⇒ 重复报名把计数刷高）。
    const info = db.prepare('INSERT OR IGNORE INTO trail_event_participants (id,event_id,user_id,user_name) VALUES (?,?,?,?)').run('tp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), req.params.id, userId, userName)
    if (info.changes > 0) {
      db.prepare('UPDATE trail_events SET current_participants=current_participants+1 WHERE id=?').run(req.params.id)
    }
    res.json(success(null, '已报名'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛（**积分刷取**）：此前匿名即可完结任意活动 ⇒ 给组织者 +30 积分并置 is_organizer
// （实测 2340 → 2370）。现仅**该活动的组织者本人**可完结。
trailRouter.put('/events/:id/complete', authMiddleware, (req, res) => {
  try {
    const callerId = identityOf(req)
    if (!callerId) return res.status(401).json(error('未登录'))
    const ev = get<{ organizer_id: string; status: string }>('SELECT organizer_id, status FROM trail_events WHERE id=?', req.params.id)
    if (!ev) return res.json(error('活动不存在'))
    if (ev.organizer_id !== callerId) return res.status(403).json(error('仅活动组织者可完结该活动'))
    // ★ 扇出审计 [10]：此前无「是否已完成」守卫 ⇒ 组织者可反复调用刷 +30 积分
    // （实测同一活动调 3 次积分 0→90）。现只允许 first completion。
    if (ev.status === 'completed') {
      return res.json(success(null, '该活动已完成'))
    }
    db.prepare("UPDATE trail_events SET status='completed' WHERE id=?").run(req.params.id)
    db.prepare('UPDATE users SET is_organizer = 1 WHERE id = ?').run(ev.organizer_id)
    // ★ 自作用可刷（2026-12-01）：自建自结（0 参与者）也能 +30 ⇒ 建 N 个活动即可无限刷分
    // （实测 3 次 +90）。现要求**至少一名非组织者参与者**才发放积分。
    const others = get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM trail_event_participants WHERE event_id=? AND user_id<>?',
      req.params.id, ev.organizer_id
    )?.c ?? 0
    if (others === 0) {
      return res.json(success({ awarded: false }, '已完成（无其他参与者，不发放积分）'))
    }
    db.prepare('UPDATE users SET points = points + 30 WHERE id = ?').run(ev.organizer_id)
    res.json(success({ awarded: true }, '已完成，组织者已升级'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})
