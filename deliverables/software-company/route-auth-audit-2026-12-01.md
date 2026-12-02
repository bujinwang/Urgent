# 全仓残余裸路由审计（2026-12-01）

> **方法**：反射 Express 运行时路由栈（`app._router.stack`），取出每条路由的**中间件链 + handler 源码**逐条定性；
> 关键结论全部用**真实 HTTP 请求打到真实 app** 验证（探针见 §6，验证后即删，未入库）。
> **为什么不用 grep**：本机 `grep` 是 ugrep 包装且带 `--ignore-files`，会静默返回空；静态搜索也看不到
> `router.use(authMiddleware)` 这类级联鉴权，更分不清注释与代码。

---

## 0. 结论速览（数字均为运行时实测，可复算）

| 分类 | 条数 |
|---|---:|
| 运行时路由定义总数 | **158** |
| 有鉴权中间件（`authMiddleware` / `adminMiddleware` / `govMiddleware`） | 67 |
| `optionalAuth`（有意：匿名可读、登录则个性化） | 6 |
| **无任何鉴权中间件** | **85** |

85 条无鉴权的再分类：

| 子类 | 条数 | 说明 |
|---|---:|---|
| 登录 / 注册入口 | 4 | `auth/login`、`auth/register`、`auth/wechat-login`、`gov/login` —— **必须**公开 |
| 匿名但自带防护 | 3 | `public/aliyun-sms-report`（常量时间密钥）、`media-alert/upload`（IP 限流）、`public/inquire`（IP 限流） |
| handler 内自判身份 | 2 | `wildlife/rescue`（校验调用者是保护机构成员） |
| **匿名写端点，无任何身份判定** | **28** | **★ 本轮核心问题，见 §1–§3** |
| 匿名读端点 | 48 | 37 条属公开内容（§4），11 条暴露运营数据（§1.2） |

> 4 + 3 + 2 + 28 + 48 = 85 ✅ ／ 67 + 6 + 85 = 158 ✅

---

## 1. 最严重：`/api/aed` —— 21 条端点中 19 条零鉴权

`src/routes/aed.ts` **已 import `authMiddleware` 与 `callerOf()`**，但只用在 2 条端点
（`notify-custodian`、`unlock`）。**基础设施齐备，只是没挂**。

### 1.1 匿名可执行的写操作（11 条）

| 端点 | 匿名可做什么 |
|---|---|
| `POST /api/aed` | 任意新增 AED（含伪造责任人姓名/手机） |
| `PUT /api/aed/:id` | 改写任意 AED 全部字段（地址/坐标/状态/责任人手机） |
| `DELETE /api/aed/:id` | **删除任意 AED** —— §6 P4 实测 |
| `POST /api/aed/:id/managers` | **把自己指派成任意 AED 责任人** —— §6 P3 实测 |
| `DELETE /api/aed/:id/managers/:managerId` | 移除任意责任人 |
| `POST /api/aed/:id/pickups` / `PUT .../pickups/:pickupId` | 伪造「取用/归还」，篡改设备状态 |
| `POST /api/aed/:id/maintenance` | 伪造维保记录 |
| `POST /api/aed/:id/certifications` / `DELETE .../:certId` | 伪造/删除设备认证 |
| `POST /api/aed/:id/checkins` | 以任意 `userId` 打卡（伪造他人巡检） |

### 1.2 匿名可读的运营数据（8 条，含 PII）

| 端点 | 暴露什么 |
|---|---|
| `GET /api/aed/nearby` | **全部 AED 的 `custodian.phone`（责任人手机号）** —— §6 P1 实测 |
| `GET /api/aed/:id` | 同上，单条（`rowToDevice` 恒带 `custodian.phone`） |
| `GET /api/aed/mine?userId=` | **枚举任意用户**名下的 AED —— §6 P8 实测 |
| `GET /:id/checkins` `/:id/managers` `/:id/pickups` `/:id/maintenance` `/:id/certifications` `/:id/audit` `/:id/lifecycle` | 责任人姓名、巡检记录、审计日志 |

> **风险定性**：AED 是真实救命设备。匿名 `DELETE`/`PUT`/责任人指派可把它改到错误地址、删除、
> 或让攻击者成为责任人（进而接收取用告警、拿到短信通道）。`/nearby` 的手机号是**直接 PII 泄漏**。

---

## 2. 次严重：`/api/org` —— 机构数据可被匿名篡改（5 条写）

| 端点 | 匿名可做什么 |
|---|---|
| `POST /api/org` | **任意建机构并把自己设为 admin** —— §6 P7 实测 |
| `POST /api/org/:id/members` | 把任何人拉进任意机构（可自封 manager） |
| `DELETE /api/org/:id/members/:userId` | 把任何人踢出任意机构 |
| `DELETE /api/org/:id/certificates/:certId` | **删除任意证书** —— §6 P5 实测 |
| `PUT /api/org/:id/notifications/:nid/read` | 把任意通知标记已读 |

> 同文件 `GET /:id/service-hours` 与 `POST /:id/certificates` **已**用 `authMiddleware` + 内联 admin 校验。
> `org.ts:56` 的注释「本文件唯一带鉴权的端点」**已过时**（实际两条）—— 说明加固做了一半就停了。
> 另：`GET /api/org/:id/members` 匿名返回成员姓名/等级/救援次数。

---

## 3. 其余匿名写端点（12 条）

> ✅ **已全部修复**：§3.1 与 §3.2 分别由 `c0c6082`、`56a3a8b` 收口（详见 §8）。

### 3.1 积分 / 荣誉可被刷
| 端点 | 匿名可做什么 |
|---|---|
| `PUT /api/trail/events/:id/complete` | **给组织者加 30 积分 + 置 `is_organizer=1`** —— §6 P6 实测 |
| `POST /api/trail/experience` | 以任意 `userId` 伪造徒步里程 ⇒ 刷徽章 |
| `POST /api/trail/events` / `events/:id/join` | 以任意身份建活动 / 报名 |
| `POST /api/replay/:id/like` `/:id/bookmark` | 无限刷点赞/收藏（无幂等、无身份） |
| `POST /api/replay/:id/comment` | 以任意 `userId`/`userName` 冒充他人发评论 |

### 3.2 内容可被匿名写入
| 端点 | 匿名可做什么 |
|---|---|
| `POST /api/animals` | 匿名建流浪动物档案（`createdBy` 任意） |
| `POST /api/animals/:id/care` `/:id/health` | 以任意 `userId` 伪造照护/健康记录 |
| `POST /api/wildlife/report` | 以任意 `userId` 上报；志愿类型校验**只在 `category=wildlife` 分支**，可绕 |
| `POST /api/learn/progress` | 改 `courses` 表的**全局共享行**（该表无 user 维度） |

### 3.3 已有的正确做法（修复范本）
- `POST /api/wildlife/rescue`：无中间件，但 handler 内**校验调用者确为保护机构成员**（`isConservation`）。
- `POST /api/public/aliyun-sms-report`：匿名但**常量时间密钥比对**（`smsReportSecretMatches`）。

---

## 4. 有意公开的只读端点（37 条，建议保持）

`news` / `cases` / `records` / `atlas` / `learn/courses` / `volunteer` 榜单与教练 / `video` 列表 /
`replay` 列表 / `drill` 活动 / `wildlife` 列表 / `animals` 列表 / `user/stats` / `health`，
以及 `public/verify/:publicId`（**已校验 `is_public`**，未公开则拒绝）。

⚠️ 两点值得产品复核（不是缺陷）：
1. `GET /api/task/list`、`GET /api/task/active` 匿名返回全部任务，含 `address` 与精确 `lat/lng`。
2. `GET /api/trail/experience/:userId` 与 `/api/trail/hikers` 匿名暴露用户里程与城市。

---

## 5. 建议修复顺序

| # | 范围 | 建议 |
|---|---|---|
| **1** | `/api/aed` 19 条 | 写操作一律 `authMiddleware` + 责任人/平台管理员校验；`/nearby`、`GET /:id` 从响应**剔除 `custodian.phone`**（或仅登录且为责任人时返回） |
| **2** | `/api/org` 5 条写 | `authMiddleware` + 机构 admin/manager 校验（照 `POST /:id/certificates` 范式） |
| **3** | 积分/荣誉（trail complete/experience、replay 三写） | `authMiddleware` + 令牌身份；点赞/收藏加幂等键 |
| **4** | 内容（animals/*、wildlife/report、learn/progress） | `authMiddleware`；`wildlife/report` 的校验改用令牌身份 |
| **5** | 产品决策 | `task/list` 位置精度、`learn/progress` 全局行、`trail/experience/:userId` |

---

## 6. 实测证据（探针已删除，工作区干净）

对真实 app 发起**不带任何 token** 的请求：

| # | 请求 | 结果 |
|---|---|---|
| P1 | `GET /api/aed/nearby` | `200`，响应体**含 `13800001111`**（责任人手机） |
| P2 | `POST /api/aed` | `200`，`aed_devices` 行数 `1 → 2` |
| P3 | `POST /api/aed/aed_001/managers` | `200`，`aed_managers` 新增攻击者行 |
| P4 | `DELETE /api/aed/aed_001` | `200`，该 AED **已不存在** |
| P5 | `DELETE /api/org/org_001/certificates/cert_x` | `200`，证书**已不存在** |
| P6 | `PUT /api/trail/events/te_x/complete` | `200`，组织者积分 `2340 → 2370` |
| P7 | `POST /api/org` | `200`，攻击者在 `organization_members` 中 `role=admin` |
| P8 | `GET /api/aed/mine?userId=victim` | `200`，返回受害者名下 AED |

> 探针为临时文件（`zz-probe.test.ts`），验证后立即删除；`git status` 干净，未提交任何内容。

---

## 7. 与既有结论的关系

- 本轮**不**推翻 P0-1/P0-2 的成果：那些批次加固的是 `rescue` / `community` / `video` / `org` 的**部分**端点
  （见 `auth-hardening-p01/p02-*.test.ts`）。本审计发现的是**同批遗漏的其余 router**。
- `aed.ts` 已有 `callerOf()` 与 `authMiddleware` 的 import ⇒ 修复不需新造轮子。

---

## 8. 修复进度

| 批次 | commit | 范围 |
|---|---|---|
| 1 | `07b98ce` | `/api/user` 4 条（`org-roles` / `training-records` / `interests` / `privacy`） |
| 2 | `c0c6082` | `/api/aed` 19 条 + `/api/org` 5 条 + `trail`/`replay` 7 条 |
| 3 | `56a3a8b` | `/api/animals` 3 条 + `/api/wildlife/report` + `/api/learn/progress` |

**本报告列出的 28 条匿名写端点已全部收口。**

### 修复后仍存在的「已知限制」（有意保留，非缺陷）

1. **`POST /api/learn/progress` 的进度仍是全局的**：`courses` 表无 user 维度，
   一个人的进度会改掉所有人的显示。正确做法是新增 `user_courses(user_id, course_id, progress)`
   并把 `GET /courses` 改为按调用者返回 —— 属**功能变更**（会改前端契约），
   且当前**无生产调用方**，故本轮只做鉴权。
2. **`/api/wildlife/rescue` 仍无 `authMiddleware`**：它用「是否保护机构成员」作为授权判据
   （见 §3.3），属正确的业务鉴权；但 `leaderId` 取自 body，若将来引入更细的权限模型需重新审视。
3. **`GET /api/task/list` / `/api/task/active` 匿名返回任务精确坐标**（§4）——
   属产品决策，未动。

### 建议的上线前残余审计

本报告覆盖的是「匿名可打」这一类。**下一层**应审计「已登录但可越权」：
即所有带 `authMiddleware` 的端点里，是否存在「只看登录、不看归属」的。
这类问题不会表现为 401，只能靠逐个端点核对「调用者是否拥有该资源」。

- 本轮**不**推翻 P0-1/P0-2 的成果：那些批次加固的是 `rescue` / `community` / `video` / `org` 的**部分**端点
  （见 `auth-hardening-p01/p02-*.test.ts`）。本审计发现的是**同批遗漏的其余 router**。
- `aed.ts` 已有 `callerOf()` 与 `authMiddleware` 的 import ⇒ 修复不需新造轮子。
