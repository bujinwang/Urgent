# 第三层审计：已登录但可越权（2026-12-01）

> 前两层（`route-auth-audit-2026-12-01.md`）覆盖的是「**匿名**可打」。本层覆盖
> 「**已登录但只看登录、不看归属**」—— 这类问题**不会**表现为 401，只能逐端点核对
> 「调用者是否拥有该资源」。

---

## 0. 方法

反射 Express 运行时路由栈，导出全部 **103 条带鉴权中间件**的路由及其 handler 源码，
按三条判据分类：

1. **取身份**：handler 内出现 `identityOf` / `callerOf` / `req.auth`；
2. **有归属判据**：出现 `denyUnless*` / `isPlatformAdmin` / `isGroupMember` /
   `isMobilizationParticipant` / `isConservation` / `membership` 等；
3. **有资源参数**：路径含 `:id` / `:taskId` / `:certNo` / `:alertId` / `:commentId`。

三条同时成立却**无归属判据**的 ⇒ 逐条人工核对。机器初筛出 30 条，
人工核对后**真缺陷 4 条**（其余 26 条属「自作用」或已有 helper 守卫）。

---

## 1. 真缺陷（已修）

### 1.1 ★ IDOR：读取任意用户的求助告警

`GET /api/aed/:id/custodian-alerts/:alertId` —— **只校验登录**，不校验调用者与该告警的关系。

- **实测**：攻击者持合法 token 拿到 `200` 与完整记录，含
  `requesterUserName`（求助者姓名）、`custodianName`、`status`、`slaDeadlineMs`、
  `unlockAction` 等。
- **泄漏性质**：手机号被 `rowToAlert` 脱敏（未泄漏），但**求助者身份 + 求助事实 + SLA 状态**
  已构成隐私泄漏；且 `alertId` 可枚举。
- **修法**：判据改为「求助者本人 ∨ 该 AED 责任人 ∨ 平台管理员」；
  无权返回 **404**（刻意不用 403 —— 避免向枚举者确认「该 alertId 存在」）。
- **连带**：`POST .../revoke-consent` 原有判据漏了平台管理员分支，一并补齐。

### 1.2 报名计数虚增（3 处）

三处成员行都用 `INSERT OR IGNORE` 去重，但**计数是无条件 `+1`**：

| 端点 | 计数列 | 实测 |
|---|---|---|
| `POST /api/drill/events/:id/join` | `drill_events.current_participants` | 同一用户点 3 次 ⇒ **3** |
| `POST /api/trail/events/:id/join` | `trail_events.current_participants` | 同上 |
| `POST /api/rescue/mobilizations/:id/respond` | `emergency_mobilizations.volunteers_responded` | 同上 |

- **影响**：招募进度可被单人刷满（「还差 3 人」变「已满」），且影响排行榜/统计口径。
  与 `video_likes` 那类「计数虚增」同源。
- **修法**：只在 `info.changes > 0`（真插入）时才 +1。

---

## 2. 核对后判定「无缺陷」的 26 条（保留证据，避免重复劳动）

| 类别 | 端点 | 为什么安全 |
|---|---|---|
| 自作用（身份只写自己的行） | `aed/:id/checkins`(POST)、`aed/:id/pickups`(POST)、`animals/:id/care`、`animals/:id/health`、`video/:id/like`、`video/:id/view`、`video/:id/comment`、`replay/:id/like`、`replay/:id/comment`、`replay/:id/bookmark`、`community/groups`(POST)、`community/groups/:id/join`、`trail/events/:id/join`、`drill/events/:id/join` | 不读取/修改他人资源；`userId` 取自令牌。*（join 类另有 §1.2 的计数缺陷）* |
| 已有 helper 守卫 | `community/groups/:id/messages`(GET/POST)、`rescue/mobilizations/:id/volunteers`、`rescue/mobilizations/:taskId/media`(GET/POST)、`rescue/live/:taskId`、`rescue/live/:taskId/start` | `isGroupMember` / `isMobilizationParticipant` |
| 已有归属/角色守卫 | `rescue/mobilizations/:id/approve`、`rescue/mobilizations/:id/complete`、`rescue/live/end/:sessionId`、`video/:id/comment/:commentId`(DELETE)、`volunteer/service-certificates/:certNo/revoke`、`aed/:id/unlock` | `isPlatformOrOrgManager` / `isPlatformAdmin` / `owner===caller` / `revokeForUser` 的 `forbidden` 分支 / `isCustodian` |
| 已在本轮前两层修好 | `aed/:id/checkins`(GET)、`aed/:id/pickups`(GET)、`aed/:id/managers`、`aed/:id/maintenance`、`aed/:id/audit`、`aed/:id/certifications`、`aed/:id/lifecycle`、`aed/:id/pickups/:pickupId` | `denyUnlessAedManager` |
| 不涉及他人资源 | `volunteer/service-certificates`(POST)、`volunteer/service-certificates/me`、`community/contact-aed/:aedId` | 为自己签发/只读自己；消息发给责任人（正常业务） |

**两条「看起来可疑但实为安全」的判据**（值得记住，免得下轮重复排查）：
1. `POST /api/aed/:id/checkins` **故意不要求责任人** —— 志愿者巡检打卡是正常功能，
   要求的是「真实身份」而非「归属」。
2. `POST /api/animals/:id/care` 对不存在的动物会 **500 而非写孤儿行** ——
   `animal_care_records` 有 `FOREIGN KEY (animal_id) REFERENCES stray_animals(id)` 兜底。

---

## 3. 本层**未覆盖**、需下一轮关注的

| 项 | 为什么不在本层 |
|---|---|
| **资源存在性枚举** | 如 `POST /aed/:id/checkins` 对不存在的 AED 仍会写 checkin（外键存在但报 500）。属健壮性，不属越权。 |
| **越权修改他人内容**（如群消息删除、评论编辑） | 本仓库目前无这类端点；新增时必须按 `video/:id/comment/:commentId` 的 `owner===caller` 范式写。 |
| **速率/配额类滥用** | 已登录用户的刷量（如反复点赞不同内容）不在「归属」范畴，已有部分限流。 |
| **政府令牌与业务令牌的边界** | `isGovPayload` 已在 `authMiddleware` 里拦截，本层未发现混用。 |

---

## 4. 验证

- 新增守卫 `auth-hardening-custodian-alert-idor.test.ts`（6 例）、
  `auth-hardening-join-idempotent.test.ts`（4 例，含「不同用户各报一次 ⇒ 计数 = 2」的反向断言）。
- 突变验证：删 IDOR 判据 ⇒ §1 红；去掉 `info.changes > 0` ⇒ 三条计数用例全红（第 4 条多人用例保持绿）。
- 门禁：后端 **62 files / 761 passed**，前端 **64 files / 552 passed**，两端乱序 2 种子一致。
