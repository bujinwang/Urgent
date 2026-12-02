import { Router } from 'express'
import db, { get, all } from '../db'
import { success, error, CourseItem } from '../types'
import type { CourseRow } from '../types/rows'
import { authMiddleware, identityOf } from '../middleware/auth'

export const learnRouter = Router()

learnRouter.get('/courses', (_req, res) => {
  try {
    const rows = all<CourseRow>('SELECT * FROM courses')
    const items: CourseItem[] = rows.map(row => ({
      id: row.id, title: row.title, category: row.category,
      duration: row.duration, completed: !!row.completed,
      progress: row.progress, icon: row.icon,
    }))
    res.json(success(items))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/**
 * `POST /learn/progress` —— 更新课程进度。
 *
 * ★ 安全收敛（2026-12-01）：此前**匿名可写**，且写的是 `courses` 表的**全局共享行**
 * （该表没有 user 维度 ⇒ 一个人的进度会改掉所有人的显示）。现要求登录。
 *
 * ⚠️ **已知限制（有意保留，未在本轮修）**：进度仍是**全局**的，不是按用户存储。
 * 正确做法是新增 `user_courses(user_id, course_id, progress)` 并把 `GET /courses` 改成
 * 「按调用者返回」。但那会改变 `GET /courses` 的返回语义与前端契约，属功能变更而非安全收敛，
 * 且当前**前端无生产调用方**（仅 `api/learn.ts` 的 `updateProgress` 与单测引用）
 * ⇒ 本轮只做鉴权，把数据模型问题记录在案。
 */
learnRouter.post('/progress', authMiddleware, (req, res) => {
  try {
    if (!identityOf(req)) return res.status(401).json(error('未登录'))
    const { courseId, progress } = req.body
    const p = Number(progress)
    if (!courseId || !Number.isFinite(p)) return res.json(error('参数不完整'))
    const clamped = Math.min(1, Math.max(0, p))
    const completed = clamped >= 1.0 ? 1 : 0
    db.prepare('UPDATE courses SET progress = ?, completed = ? WHERE id = ?').run(clamped, completed, courseId)
    res.json(success({ courseId, progress: clamped, completed: !!completed }, '进度已更新'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})
