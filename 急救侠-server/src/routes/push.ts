import { Router } from 'express'
import { success, error, PushRegisterInput } from '../types'
import { authMiddleware, AuthPayload } from '../middleware/auth'
import { validate } from '../middleware/validate'
import db, { get, all } from '../db'
import { getWechatAccessToken, WechatNotConfiguredError } from '../services/pushService'

export const pushRouter = Router()

/** 注册推送订阅（小程序 templateId / 订阅结果） */
pushRouter.post('/register', authMiddleware, validate(PushRegisterInput), (req, res) => {
  try {
    const auth = (req as any).auth as AuthPayload
    const { templateId, accepted } = req.body

    const userId = auth.userId || auth.openid
    const tid = templateId || ''
    const acc = accepted !== undefined ? (accepted ? 1 : 0) : 1

    // Upsert: update if same user + template already exists
    const existing = db
      .prepare('SELECT id FROM push_subscriptions WHERE user_id=? AND template_id=?')
      .get(userId, tid) as { id: string } | undefined

    if (existing) {
      db.prepare('UPDATE push_subscriptions SET accepted=? WHERE user_id=? AND template_id=?').run(acc, userId, tid)
    } else {
      const id = 'ps_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
      db.prepare('INSERT INTO push_subscriptions (id, user_id, template_id, accepted) VALUES (?,?,?,?)').run(id, userId, tid, acc)
    }

    console.log(`[Push] 用户订阅: userId=${userId}, templateId=${tid}, accepted=${acc}`)
    res.json(success(null, '推送注册成功'))
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})

/** 发送推送通知（管理员用）—— 向所有已订阅用户发送微信订阅消息 */
pushRouter.post('/send', authMiddleware, async (req, res) => {
  try {
    const auth = (req as any).auth as AuthPayload
    const userId = auth.userId || auth.openid

    // 验证管理员权限：依赖**平台管理员**（`is_platform_admin`，迁移 036 引入）。
    // 全量推送是平台级操作，队伍队长（队伍角色）无权发起 —— 拆分前此处判 `is_leader`。
    const user = db.prepare('SELECT is_platform_admin FROM users WHERE id = ?').get(userId) as { is_platform_admin: number } | undefined
    if (!user || !user.is_platform_admin) {
      return res.status(403).json(error('仅管理员可执行此操作'))
    }

    const subscriptions = db
      .prepare('SELECT * FROM push_subscriptions WHERE accepted=1')
      .all() as Array<{ id: string; user_id: string; template_id: string }>

    if (subscriptions.length === 0) {
      console.log('[Push] 无活跃订阅')
      return res.json(success({ sent: 0, total: 0 }, '无活跃订阅，无推送发送'))
    }

    // 生产未配置微信凭证 ⇒ 明确报「未配置」，不假报发送成功
    let accessToken: string
    try {
      accessToken = await getWechatAccessToken()
    } catch (e: unknown) {
      if (e instanceof WechatNotConfiguredError) {
        return res.status(503).json(error('推送未配置（缺少 WECHAT_APPID / WECHAT_SECRET）'))
      }
      throw e
    }
    let sentCount = 0

    for (const sub of subscriptions) {
      try {
        const body = {
          touser: sub.user_id,
          template_id: sub.template_id,
          page: 'pages/index/index',
          data: {
            thing1: { value: '急救侠提醒' },
            thing2: { value: '您有一条新的急救任务' },
          },
          miniprogram_state: 'formal',
        }

        // Dev mode: mock send
        if (accessToken.startsWith('dev_')) {
          console.log(`[Push] 开发模式：模拟发送至 ${sub.user_id}, template=${sub.template_id}`)
          sentCount++
          continue
        }

        const wechatRes = await fetch(
          `https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${accessToken}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        )
        const result: any = await wechatRes.json()
        if (result.errcode === 0) {
          sentCount++
        } else {
          console.error(`[Push] 发送失败: userId=${sub.user_id}, errcode=${result.errcode}, errmsg=${result.errmsg}`)
          // Deactivate subscription on rejections (user unsubscribed / invalid)
          if (result.errcode === 43101 || result.errcode === 40003) {
            db.prepare('UPDATE push_subscriptions SET accepted=0 WHERE id=?').run(sub.id)
          }
        }
      } catch (err: any) {
        console.error(`[Push] 发送异常: userId=${sub.user_id}, error=${err.message}`)
      }
    }

    res.json(
      success(
        { sent: sentCount, total: subscriptions.length },
        `推送已发送：${sentCount}/${subscriptions.length}`
      )
    )
  } catch (e: any) {
    res.status(500).json(error(e.message || '服务器错误'))
  }
})
