/**
 * 第三层审计 · 报名类端点的**计数幂等**（2026-12-01）。
 *
 * 缺陷：`drill/join`、`trail/join`、`rescue/respond` 三处的成员行都用
 * `INSERT OR IGNORE` 去重，但**计数更新是无条件的 `+1`** ⇒ 同一用户重复调用会把
 * `current_participants` / `volunteers_responded` 刷高（实测 1 → 3）。
 *
 * 修法：只在 `info.changes > 0`（即真的插入了新成员）时才 +1。
 * ⚠️ 突变：把 `if (info.changes > 0)` 去掉 ⇒ 本文件三条全红。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { server, seedTestData, userToken, db } from './setup'

const A = 'u_a'
const tk = () => `Bearer ${userToken(A)}`
const num = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { v: number }).v

beforeEach(() => {
  seedTestData()
  db.prepare('INSERT INTO users (id,name) VALUES (?,?)').run(A, 'A')
  db.prepare("INSERT INTO drill_events (id,title,date,organizer_id,current_participants) VALUES ('de_1','T','2026-01-01','user_001',0)").run()
  db.prepare("INSERT INTO emergency_mobilizations (id,title,leader_id,volunteers_responded,created_at) VALUES ('mob_1','M','user_001',0,datetime('now'))").run()
  db.prepare("INSERT INTO trail_events (id,title,date,organizer_id,current_participants) VALUES ('te_1','T','2026-01-01','user_001',0)").run()
})

describe('报名计数幂等', () => {
  it('drill join ×3 ⇒ current_participants = 1', async () => {
    for (let i = 0; i < 3; i++) {
      await request(server).post('/api/drill/events/de_1/join').set('Authorization', tk()).send({})
    }
    expect(num("SELECT current_participants v FROM drill_events WHERE id='de_1'")).toBe(1)
  })

  it('rescue respond ×3 ⇒ volunteers_responded = 1', async () => {
    for (let i = 0; i < 3; i++) {
      await request(server).post('/api/rescue/mobilizations/mob_1/respond').set('Authorization', tk()).send({})
    }
    expect(num("SELECT volunteers_responded v FROM emergency_mobilizations WHERE id='mob_1'")).toBe(1)
  })

  it('trail join ×3 ⇒ current_participants = 1', async () => {
    for (let i = 0; i < 3; i++) {
      await request(server).post('/api/trail/events/te_1/join').set('Authorization', tk()).send({})
    }
    expect(num("SELECT current_participants v FROM trail_events WHERE id='te_1'")).toBe(1)
  })

  it('不同用户各报一次 ⇒ 计数 = 2（幂等不能误伤多人）', async () => {
    db.prepare('INSERT INTO users (id,name) VALUES (?,?)').run('u_b', 'B')
    await request(server).post('/api/drill/events/de_1/join').set('Authorization', tk()).send({})
    await request(server).post('/api/drill/events/de_1/join').set('Authorization', `Bearer ${userToken('u_b')}`).send({})
    expect(num("SELECT current_participants v FROM drill_events WHERE id='de_1'")).toBe(2)
  })
})
