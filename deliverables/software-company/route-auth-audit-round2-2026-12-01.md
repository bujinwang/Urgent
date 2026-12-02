# 扇出审计 · 第二轮（2026-12-01）

> 方法：6 组并行只读审计员（按路由族分片）→ 17 条候选 → 每 4 条一批交对抗性复核员
> （默认立场「不成立」，必须亲自读代码才能确认）→ **12 条确认**、5 条驳回。
> 随后对 12 条逐一用**真实请求**复现，再修复并做突变验证。

---

## 0. 为什么这轮有意义

前两层审计（匿名可打 / 已登录但只看登录）都是**我自己**做的。这轮由独立 agent 复查，
抓到了 **我前几轮修复里的 4 个缺口**：

- `denyUnlessAedManager` 只校验了**路径里的 AED**，没校验**子行属于该 AED** → 跨 AED 操作儿童记录
- `publicDevice()` 只剔了 `custodian`，忘了 `checkIns` → 公开接口等于绕过了巡检记录的鉴权
- `POST /org` 的成员资格自助问题，使 `isPlatformOrOrgManager` 可自满足 → 自证证书 / 自批动员
- drill/trail 的「完成」只修了 join 的计数，没修 complete 的**重放**

---

## 1. 确认的 12 条

| # | 严重度 | 端点 | 缺陷 | 修法 |
|---|---|---|---|---|
| 0 | 中 | `DELETE /aed/:id/managers/:managerId` | 子行未按父行收口 ⇒ A 的责任人可删 B 的责任人 | `AND aed_id = ?` + 404 |
| 1 | 中 | `PUT /aed/:id/pickups/:pickupId` | 同上（可归还他人的取用记录） | 同上 |
| 2 | 中 | `DELETE /aed/:id/certifications/:certId` | 同上（可删他人的认证） | 同上 |
| 3 | 中 | `GET /aed/nearby` / `GET /aed/:id` | 公开视图仍带 `checkIns`（巡检人姓名/照片/备注）/`reportedBy`/`linkedUserId` | `publicDevice` 一并剔除 |
| 4 | 中 | `GET /org/:id/members` | 匿名可读整份成员名册 | 本机构 admin/manager |
| 5 | 中 | `GET /org/:id/certificates(/expiring)` | 匿名可读全部成员证书（含 fileUrl） | 同上 |
| 6 | 低 | `GET /org/:id/notifications` | 匿名可枚举机构内部通知 | 同上 |
| 7 | 低 | `DELETE /video/:id/comment/:cid` | 校验了归属却按**路径** video 减计数 ⇒ 可把别的视频计数减到 0 | 以评论真实 `video_id` 为准 + 路径不一致 404 |
| 8 | 中 | `GET /gov/dashboard` | 非全域账号**不传 district** 或传数组 ⇒ 跳过 scope 校验，返回全域汇总 | 非全域必须指定授权区县；`buildRescue` 补 district 过滤 |
| 9 | **高** | `PUT /drill/events/:id/complete` | 无「已完成」守卫 ⇒ 组织者可反复完结，每次刷 `points_reward` + 每人 +20 + 重复训练记录 | 已完成则不再发放 |
| 10 | 中 | `PUT /trail/events/:id/complete` | 同上（每次 +30 分） | 同上 |
| 11 | 低 | `POST /drill/events` | `organizerName` 取自 body ⇒ 可把演习署到他人名下 | 取自令牌用户 |

### 实测证据（修复前，真实请求）

| # | 结果 |
|---|---|
| 0 | `200`，`aed_B` 的责任人行被删除 |
| 1 | `200`，`aed_B` 的认证被删除 |
| 3 | 匿名 `/nearby` 响应体含巡检人姓名与 `userId` |
| 4 | 匿名 `200`，返回 1 条成员 |
| 7 | `videoB.comment_count` 由 5 → 4 |
| 8 | 非全域账号不带 district ⇒ `200` + 全域数据 |
| 9 | 同一演习调 3 次，积分 0 → **210** |
| 10 | 同一活动调 3 次，积分 0 → **90** |

---

## 2. 驳回的 5 条（记录以免下轮重复）

复核员判定不成立（多数是「已有 helper 守卫」或「产品的有意公开行为」）。
具体清单见 workflow 运行记录 `wf_be5b294a` 的 journal。

---

## 2.5 独立复核推翻了我自己的两处修法（重要）

修复完成后，另起一组 agent **独立复核**（4 组怀疑者找「修复没生效」+ 2 组回归猎手找「修复误伤」）。
它推翻了我两处修法，均已改正：

| 我的修法 | 复核结论 | 改正后 |
|---|---|---|
| `[8]` 非全域账号不传 district ⇒ **403** | **高危误伤**：前端首屏从不传 district ⇒ 真实政府账号登录即看板报错；且与设计文档「缺省按授权区县聚合」不符 | 改为**按授权区县并集过滤**：不传 ⇒ 用全部授权区县；空授权 ⇒ 零数据（`AND 1=0`，绝不退化为全域） |
| `[3]` 公开视图**整段删除** `checkIns` | **中危误伤**：`/nearby` 是前端唯一数据源 ⇒ 「我的打卡」「N 次打卡」「打卡时间线」全变空 | 改为**脱敏保留**：只留 `date`/`status`，剔除 `userId`/`userName`/`photo`/`comment`/`findingTip` |

复核还补充了 3 条我没抓到的点，均已修：

- `POST /aed/:id/notify-custodian` 的 `body.pickupId` 未按父行收口（可用他人 pickupId 影响 KPI 起点并造成跨设备脏关联）
- `buildAed` 的 `activePickups` 未按区县过滤（同函数的 `pickups` 却过滤了）
- `[9]` 幂等返回仍是 `code 0` ⇒ 前端二次点击提示「积分已发放」而实际未发（已加 `alreadyCompleted` 标志 + 独立文案）

**复核方法本身也值得记录**：这些是「修法正确性」问题，不是「漏洞是否存在」问题 ——
自己的测试只能证明「按我的理解它关了」，证明不了「我的理解对」。独立复核的价值在这里。

---

## 3. 有意保留 / 未修

| 项 | 为什么 |
|---|---|
| `POST /task/accept` 对**已登录**用户仍非幂等（±1） | §10-Q2 明文产品决定，`service-hours-qa.test.ts` QA-14 有锁定用例。本轮只关闭**匿名**自增路径（扇出 F6）。 |
| `buildPeople()` / `buildServiceHours()` / `rescue.cases` 不做 district 过滤 | 这三张表（证书/机构、服务台账、`rescue_cases`）**没有 district 列**，无法按区过滤。⇒ 收窄账号仍会看到全局口径的这几项。彻底修需先做区县数据建模；本轮已过滤所有**有 district 列**的部分（`aed_devices`/`tasks`/`rescue_records`/`aed_pickups`）。**这是本批唯一未闭合项，已明确记录。** |
| `learn/progress` 仍是全局共享行 | 见第一轮报告 §8，属数据模型问题。 |

---

## 4. 验证

- 新增守卫：`auth-hardening-fanout-f1-f6.test.ts`（13 例）、`auth-hardening-fanout-r2.test.ts`（14 例）
- 3 个既有测试文件按新契约更新（`service-hours-qa` 的 D-3 期望、`low-coverage` 的 org 读接口、`gov.test` 的夹具）
- **夹具默认值修正**：`seedGovViewer()` 默认 `scopeAll` 由 `false` 改为 `true`
  —— 原默认恰好依赖了 #8 的缺陷（不传 district 就跳过校验），修复后必须显式声明收窄。
- 突变验证（每条都精确 RED 并逐字节还原）：
  `[0]` 去父行收口、`[3]` 恢复泄漏、`[4]` 去 org 鉴权、`[7]` 改用路径 id、
  `[9]` 去完成守卫、`[11]` 改回 body、`F5` 放宽为 org manager、`F6` 把自增移回 `if` 外、
  `[8]` 还原旧 scope 判据（2 例 RED）。
  ⚠️ 其中一次 **M8 SURVIVED**：只删 `!district` 早返回时用例仍绿，因为第二道
  `!districts.includes(undefined)` 同样会 403 ⇒ 该早返回是**冗余的纵深防御**（只为更好的报错文案），
  真正承重的是第二道判据。按「SURVIVED 先问还有谁会咬住它」复核后确认。
- 门禁：后端 **64 files / 789 passed**、前端 **64 files / 552 passed**，两端乱序 2 种子一致。
