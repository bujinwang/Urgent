import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error } from '../types'
import type { StrayAnimalRow, AnimalCareRecordRow, AnimalHealthRecordRow } from '../types/rows'
import { authMiddleware, identityOf } from '../middleware/auth'

export const animalRouter = Router()

animalRouter.get('/', (_req, res) => {
  try {
    const rows = all<StrayAnimalRow>('SELECT * FROM stray_animals ORDER BY created_at DESC LIMIT 20')
    // ★ 安全收敛（扇出审计 F4）：不再返回 `createdBy` —— 手机号注册用户的 id 即 `u_<手机号>`。
    res.json(success(rows.map((r: StrayAnimalRow) => ({ id: r.id, name: r.name, species: r.species, color: r.color, size: r.size, features: r.features, photos: r.photos, location: r.location, lat: r.lat, lng: r.lng, status: r.status, createdAt: r.created_at }))))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

animalRouter.get('/:id', (req, res) => {
  try {
    const a = get<StrayAnimalRow>('SELECT * FROM stray_animals WHERE id=?', req.params.id)
    if (!a) return res.json(error('动物不存在'))
    const care = all<AnimalCareRecordRow>('SELECT * FROM animal_care_records WHERE animal_id=? ORDER BY created_at DESC', req.params.id)
    const health = all<AnimalHealthRecordRow>('SELECT * FROM animal_health_records WHERE animal_id=? ORDER BY created_at DESC', req.params.id)
    // ★ 安全收敛（扇出审计 F4）：不再返回 `createdBy` 与各记录的 `userId`
    // （手机号注册用户的 id 即 `u_<手机号>`，匿名详情页会批量泄漏手机号）。
    // 前端只渲染 `userName`（`pages/animals/index.vue`），不影响展示。
    res.json(success({ id: a.id, name: a.name, species: a.species, color: a.color, size: a.size, features: a.features, photos: a.photos, location: a.location, lat: a.lat, lng: a.lng, status: a.status, createdAt: a.created_at, careRecords: care.map((c: AnimalCareRecordRow) => ({ id: c.id, userName: c.user_name, careType: c.care_type, description: c.description, photos: c.photos, lat: c.lat, lng: c.lng, createdAt: c.created_at })), healthRecords: health.map((h: AnimalHealthRecordRow) => ({ id: h.id, userName: h.user_name, checkType: h.check_type, findings: h.findings, vetName: h.vet_name, photos: h.photos, createdAt: h.created_at })) }))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛（2026-12-01）：此前匿名 + body.createdBy ⇒ 可伪造他人建档。
// 现要求登录，建档人取自令牌。
animalRouter.post('/', authMiddleware, (req, res) => {
  try {
    const createdBy = identityOf(req)
    if (!createdBy) return res.status(401).json(error('未登录'))
    // ★ 对象灌水（2026-12-01）：限每人每天建 20 份流浪动物档案。
    const todayCount = (db.prepare(
      "SELECT COUNT(*) AS c FROM stray_animals WHERE created_by = ? AND date(created_at) = date('now')"
    ).get(createdBy) as { c: number }).c
    if (todayCount >= 20) return res.status(429).json(error('今日建档已达上限'))
    const { name, species, color, size, features, photos, location, lat, lng } = req.body
    if (!species) return res.json(error('物种不能为空'))
    const aid = 'sa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
    db.prepare('INSERT INTO stray_animals (id,name,species,color,size,features,photos,location,lat,lng,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(aid, name||'', species, color||'', size||'', features||'', photos||'', location||'', lat||0, lng||0, createdBy)
    res.json(success({ id: aid }, '已创建档案'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：此前匿名 + body.userId ⇒ 可冒充他人记录照护。现记录人取自令牌。
animalRouter.post('/:id/care', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const userName = (get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId))?.name || ''
    const { careType, description, photos, lat, lng } = req.body
    // ★ 自作用可刷（2026-12-01）：无上限追加（实测 20 次 20 行）⇒ 每人每动物每天 ≤ 10 条。
    const todayCount = (db.prepare(
      "SELECT COUNT(*) AS c FROM animal_care_records WHERE animal_id = ? AND user_id = ? AND date(created_at) = date('now')"
    ).get(req.params.id, userId) as { c: number }).c
    if (todayCount >= 10) return res.json(error('今日该动物的照护记录已达上限'))
    db.prepare('INSERT INTO animal_care_records (id,animal_id,user_id,user_name,care_type,description,photos,lat,lng) VALUES (?,?,?,?,?,?,?,?,?)').run('acr_'+Date.now() + '_' + Math.random().toString(36).slice(2, 6), req.params.id, userId, userName, careType||'feeding', description||'', photos||'', lat||0, lng||0)
    res.json(success(null, '已记录'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：同上，记录人取自令牌。
animalRouter.post('/:id/health', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const userName = (get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId))?.name || ''
    const { checkType, findings, vetName, photos } = req.body
    // ★ 同上：每人每动物每天 ≤ 10 条。
    const todayCount = (db.prepare(
      "SELECT COUNT(*) AS c FROM animal_health_records WHERE animal_id = ? AND user_id = ? AND date(created_at) = date('now')"
    ).get(req.params.id, userId) as { c: number }).c
    if (todayCount >= 10) return res.json(error('今日该动物的健康记录已达上限'))
    db.prepare('INSERT INTO animal_health_records (id,animal_id,user_id,user_name,check_type,findings,vet_name,photos) VALUES (?,?,?,?,?,?,?,?)').run('ahr_'+Date.now() + '_' + Math.random().toString(36).slice(2, 6), req.params.id, userId, userName, checkType||'general', findings||'', vetName||'', photos||'')
    res.json(success(null, '已记录'))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})
