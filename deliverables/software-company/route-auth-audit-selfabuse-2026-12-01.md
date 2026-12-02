# 「自作用但可刷」端点扫描（2026-12-01）

> 前三轮审计覆盖的是「**别人能不能打你**」。这一轮覆盖「**你自己能不能刷自己**」——
> 身份取自令牌（正确），但动作可**无限重复**或多由客户端自报，从而污染分数 / 里程 / 内容。
>
> 方法：反射路由栈筛出「已登录 写操作 × 含分数/里程/计数/内容写入」的 13 个候选，
> 逐条用**真实请求**复现，确认 5 条可滥用。

---

## 1. 扫描结果（13 个候选 → 5 条确认）

| 端点 | 判定 | 说明 |
|---|---|---|
| `POST /user/points` | ★ **确认** | `amount` 取自 body ⇒ **任意登录用户可自铸任意分** |
| `POST /trail/experience` | ★ **确认** | 里程客户端自报且无限累加 |
| `PUT /drill/events/:id/complete` | ★ **确认** | 自建自结（0 参与者）也发 50 分 |
| `PUT /trail/events/:id/complete` | ★ **确认** | 同上，+30/次 |
| `POST /aed/:id/checkins` · `POST /animals/:id/care|health` · `POST /video|replay/:id/comment` | ★ **确认** | 可无限写入（刷内容/刷存在感） |
| `POST /task/accept` | 已知 | 已登录用户仍非幂等 —— §10-Q2 明文决定，未动 |
| `POST /trail/events/:id/join` · `POST /drill/events/:id/join` · `POST /rescue/mobilizations/:id/respond` | 已修 | 计数幂等（第二轮已处理） |

### 实测证据（修复前，真实请求）

| # | 请求 | 结果 |
|---|---|---|
| S1 | 普通用户 `POST /api/user/points {amount: 999999}` | `200`，points `0 → 999999`，tier `bronze → diamond` |
| S2 | `POST /api/trail/experience {distance:100}` ×3 | `total_distance = 300` |
| S3a | 建 3 个演习并各自完结 | 积分 `0 → 150`（每次 +50） |
| S3b | 建 3 个活动并各自完结 | 积分 `0 → 90`（每次 +30） |
| S4 | 同一用户对同一对象写 20 次 | 评论 20 行 / 打卡 20 行 / 照护 20 行 |

---

## 2. 修法

| 端点 | 修法 | 理由 |
|---|---|---|
| `POST /user/points` | **平台管理员专用**（403） | 加分的正当来源是系统发放/机构操作，不是用户自报。且**无任何前端调用方**（`awardPointsApi` 本身无人调用） |
| `POST /trail/experience` | **平台管理员专用**（403） | 徒步里程无法在服务端核验；**无任何前端调用方** |
| `drill/trail complete` | 需 **≥1 名非组织者参与者** 才发分 | 阻断「自建自结」这条最低成本的刷分路径；返回 `awarded: false` 明确告知 |
| `POST /aed/:id/checkins` | 同人同 AED **每天一次**（幂等） | 「今天这台我已巡检」每天一次即足；重复调用返回既有记录 |
| `POST /animals/:id/care|health` | 同人同动物 **每天 ≤10** | 保留正常记录能力，阻断刷量 |
| `POST /video|replay/:id/comment` | 同人同内容 **每天 ≤20** | 同上 |

> **上限按「用户 × 对象」而非全局** —— 有专门用例证明：一个人刷满后，他人仍可正常写入。

---

## 3. 有意不改

- **多账号刷分（sybil）**：`drill/trail complete` 现在要求「有他人参与」，但攻击者可用第二个账号参与。
  这属于账号体系/实名问题，不是单个端点的鉴权问题；且本项目尚未上线、无账号风控体系 ⇒ 记录为已知边界。
- **`POST /task/accept` 对已登录用户非幂等**：§10-Q2 明文决定，`service-hours-qa.test.ts` QA-14 有锁定用例，未动。
- **`POST /drill/events` / `POST /trail/events` 建活动本身无上限**：建活动不再直接发分（已由「需他人参与」兜住），
  故不再单独限流；若日后发现活动列表被灌水，再单独加创建频率限制。

---

## 4. 验证

- 新增 `auth-hardening-self-abuse.test.ts`（11 例，含「他人仍可写」的反向断言）。
- 4 个既有测试文件按新契约更新（`user.test.ts` / `authz.test.ts` / `coverage-fill.test.ts` / `edge-cases.test.ts` 的 `/points`；
  `auth-hardening-fanout-r2.test.ts` 与 `auth-hardening-aed-org-trail-replay.test.ts` 的完成/里程）。
- **6 条突变全部精确 RED 并逐字节还原**：
  去掉 points 管理员校验、去掉 drill 参与者要求、去掉打卡当日去重、
  去掉动物照护上限、去掉视频评论上限、去掉 experience 管理员校验。
- 门禁：后端 **65 files / 806 passed**、前端 **64 files / 552 passed**，两端乱序 2 种子一致。
