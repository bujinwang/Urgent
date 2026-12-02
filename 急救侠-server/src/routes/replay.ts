import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error } from '../types'
import type { RescueReplayRow, TaskMediaRow, ReplayCommentRow } from '../types/rows'
import { authMiddleware, identityOf } from '../middleware/auth'

export const replayRouter = Router()

replayRouter.get('/', (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10
    const rows = all<RescueReplayRow>('SELECT * FROM rescue_replays ORDER BY created_at DESC LIMIT ?', limit)
    res.json(success(rows.map(formatReplay)))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

replayRouter.get('/:id', (req, res) => {
  try {
    const rp = get<RescueReplayRow>('SELECT * FROM rescue_replays WHERE id=?', req.params.id)
    if (!rp) return res.json(error('回放不存在'))
    const media = all<TaskMediaRow>('SELECT * FROM task_media WHERE task_id=? ORDER BY created_at ASC', rp.task_id)
    const comments = all<ReplayCommentRow>('SELECT * FROM replay_comments WHERE replay_id=? ORDER BY created_at DESC LIMIT 30', req.params.id)
    res.json(success({
      ...formatReplay(rp),
      timeline: media.map((m: TaskMediaRow) => ({ id:m.id,userId:m.user_id,userName:m.user_name,userAvatar:m.user_avatar,type:m.type,content:m.content,mediaUrl:m.media_url,createdAt:m.created_at })),
      comments: comments.map((c: ReplayCommentRow) => ({ id:c.id,userId:c.user_id,userName:c.user_name,userAvatar:c.user_avatar,content:c.content,createdAt:c.created_at })),
    }))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛 + 幂等：此前匿名即可无限刷 `like_count`。
// 现要求登录，并按 `video_likes` 的同款范式去重（同一用户对同一回放只计一次）。
replayRouter.post('/:id/like', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const info = db.prepare('INSERT OR IGNORE INTO replay_likes (user_id, replay_id) VALUES (?,?)').run(userId, req.params.id)
    if (info.changes > 0) db.prepare('UPDATE rescue_replays SET like_count=like_count+1 WHERE id=?').run(req.params.id)
    res.json(success(null))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛：此前匿名 + body.userId ⇒ 可冒充他人发评论。现评论人取自令牌。
replayRouter.post('/:id/comment', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const { content } = req.body
    if (!content) return res.json(error('参数不完整'))
    // ★ 自作用可刷（2026-12-01）：每人每回放每天 ≤ 20 条。
    const todayCount = (db.prepare(
      "SELECT COUNT(*) AS c FROM replay_comments WHERE replay_id = ? AND user_id = ? AND date(created_at) = date('now')"
    ).get(req.params.id, userId) as { c: number }).c
    if (todayCount >= 20) return res.json(error('今日该回放的评论已达上限'))
    const u = get<{ name: string; avatar: string }>('SELECT name, avatar FROM users WHERE id = ?', userId)
    db.prepare('INSERT INTO replay_comments (id,replay_id,user_id,user_name,user_avatar,content) VALUES (?,?,?,?,?,?)').run('rc_'+Date.now() + '_' + Math.random().toString(36).slice(2, 6), req.params.id, userId, u?.name || '', u?.avatar || '', content)
    db.prepare('UPDATE rescue_replays SET comment_count=comment_count+1 WHERE id=?').run(req.params.id)
    res.json(success(null))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

// ★ 安全收敛 + 幂等：同 `/:id/like`。
replayRouter.post('/:id/bookmark', authMiddleware, (req, res) => {
  try {
    const userId = identityOf(req)
    if (!userId) return res.status(401).json(error('未登录'))
    const info = db.prepare('INSERT OR IGNORE INTO replay_bookmarks (user_id, replay_id) VALUES (?,?)').run(userId, req.params.id)
    if (info.changes > 0) db.prepare('UPDATE rescue_replays SET bookmark_count=bookmark_count+1 WHERE id=?').run(req.params.id)
    res.json(success(null))
  } catch (e: any) { res.status(500).json(error(e.message)) }
})

function formatReplay(r: RescueReplayRow) {
  return { id:r.id,taskId:r.task_id,title:r.title,description:r.description,address:r.address,sceneType:r.scene_type,patientAge:r.patient_age,patientGender:r.patient_gender,volunteersCount:r.volunteers_count,duration:r.duration,outcome:r.outcome,likeCount:r.like_count,commentCount:r.comment_count,bookmarkCount:r.bookmark_count,createdAt:r.created_at }
}
