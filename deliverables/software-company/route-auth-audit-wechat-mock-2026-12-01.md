# 第六层审计：**登录环节本身**能否被伪造（2026-12-01）

> 前五层审计的都是「**谁能打这个端点**」（匿名可打 / 已登录越权 / 自刷 / 灌水）。
> 这一层问一个更靠前的问题：**「登录」这个动作本身，能不能被伪造？**
>
> 判据与前面都不同：不看中间件链、不看 `identityOf`、不看归属判据 ——
> 而是看「**令牌是怎么签出来的**」：签发令牌的输入，是否来自**不可伪造的凭据**。

---

## 0. 结论

**生产形态（`NODE_ENV=production`，未配置 `WECHAT_APPID/SECRET`）下，登录环节零鉴权。**

```
POST /api/auth/wechat-login {"code":"attacker_chosen_code"}
→ 200  { openid: "dev_attacker", token: "<192 字节 JWT>" }
GET  /api/auth/me  (带该 token)
→ 200  { id: "dev_attacker" }
```

任何人输入**任意 `code`** 即可拿到业务令牌，且**身份自选**（`dev_<code 前 8 位>`）。
前面五轮的所有守卫（`authMiddleware`、`identityOf`、`denyUnless*`、归属校验、频次上限）
**全部被绕过** —— 因为攻击者已经是一个「合法登录用户」。

同一处 mock 还有第二个后果：`getWechatAccessToken()` 也返回 `dev_...` ⇒
推送发送分支**假报成功** ⇒ AED 求助的「推送失败 → 短信降级」**永不触发**，
责任人收不到任何通知，而系统显示 `delivery_state='delivered'`。

---

## 1. 根因

`src/middleware/auth.ts` 的 `exchangeWechatCode()`：

```ts
if (!WECHAT_APPID || !WECHAT_SECRET) {          // ← 只看凭证是否为空
  return { openid: 'dev_' + code.slice(0, 8), ... }   // ← 不看 NODE_ENV
}
```

判据是「**凭证是否配置**」，而**不是**「**当前是不是生产**」。

这在开发期是合理便利（无微信账号也能跑通小程序流程），但一旦部署时漏配凭证，
它就变成**登录环节的完全绕过**。而漏配是**默认路径**：

| 证据 | 位置 |
|---|---|
| `.env.example` 写着「留空则走后端开发模式（模拟微信登录）」 | 根 `.env.example`、`急救侠-server/.env.example` |
| `WECHAT_APPID` / `WECHAT_SECRET` **不在** DEPLOY.md 的生产必需变量清单里 | `docs/DEPLOY.md §11.2`（只列了 `ALIYUN_*`） |
| 生产 compose 的 `env_file` 指向根 `.env`，而根 `.env.example` 把这两项标为「可选」 | `docker-compose.prod.yml:45` |
| `NODE_ENV=production` 只被用于 `JWT_SECRET` fail-fast 与 CORS 告警 | `src/config.ts:11`、`src/app.ts:53` |

⇒ 「照文档部署 + 漏配微信」= **线上开放任意身份注册**，且无任何日志/报错提示。

---

## 2. 实测证据（修复前）

探针为临时测试文件，验证后删除，未入库。

| # | 形态 | 请求 | 结果 |
|---|---|---|---|
| W1 | `NODE_ENV=production`，无微信凭证 | `POST /api/auth/wechat-login {code:"attacker_chosen_code"}` | **200**，`openid=dev_attacker`，token 192 字节 |
| W2 | 同上 | `GET /api/auth/me`（带 W1 的 token） | **200**，`id=dev_attacker` ⇒ 令牌**真实可用** |
| W3 | 同上 | 同一 `code` 再登录 | 得到**同一身份**（`dev_attacker`）⇒ 身份可预测、可重放 |
| W4 | 同上 | 换一个 `code` | 得到**另一个身份**（`dev_another_`）⇒ 可无限造号 |
| W5 | 同上 | `getWechatAccessToken()` | 返回 `dev_access_t...` ⇒ 推送分支假报成功 |
| W6 | 同上 | `sendPushToUser(有订阅的用户)` | `{ ok: true }` —— **零网络请求**却报送达 |

> **W6 是比 W1 更危险的一条**：W1 是「坏人能进来」，W6 是「**好人以为已经通知到了**」。
> 急救场景下，前者是数据污染，后者是**救命链路静默失效**。

---

## 3. 修法

核心原则：**模拟分支只能存在于「明确不是生产」的环境**，且**缺失配置要显式失败**，不能静默降级为「成功」。

| 位置 | 改动 |
|---|---|
| `src/config.ts` | 新增 `IS_PRODUCTION`、`isWechatConfigured()`；生产缺凭证启动时**告警**（不 fail-fast —— H5 手机号登录不依赖微信，强行阻止启动会把可用部署一并挡掉） |
| `src/middleware/auth.ts` | `exchangeWechatCode()`：生产缺凭证 ⇒ 抛 `WechatNotConfiguredError`；新增该错误类 |
| `src/routes/auth.ts` | `wechat-login` 捕获该错误 ⇒ **503** +「请使用手机号登录」；**不签发令牌、不建用户** |
| `src/services/pushService.ts` | `getWechatAccessToken()` 生产缺凭证 ⇒ 抛错；`sendPushToUser` 捕获后返回 `{ ok:false, reason:'not_configured' }`（新增 reason 值） |
| `src/routes/push.ts` | 管理员群发：捕获该错误 ⇒ **503**「推送未配置」，不再假报「推送已发送：N/N」 |
| `.env.example`（两份） | 把「留空则走开发模式」改为「生产留空 ⇒ 503 / 推送报未配置」 |
| `docs/DEPLOY.md §11.2` | 把 `WECHAT_APPID / WECHAT_SECRET` 列入生产必需变量，并写明缺失后果 |

**为什么是「生产拒绝」而不是「生产 fail-fast」**：
`JWT_SECRET` 缺失会阻止启动，是因为**没有任何登录方式能工作**；
而微信凭证缺失时，手机号登录仍然可用（`/auth/login`、`/auth/register`）。
fail-fast 会把一个「微信登录不可用但业务可用」的部署变成「完全起不来」，属**过度收紧**。
⇒ 选择「该功能明确不可用 + 启动告警」，而非「整机拒绝启动」。

**为什么 push 侧要区分 `not_configured` 与 `send_failed`**：
两者都让 `ok=false`，但语义不同 —— 前者是**平台能力缺失**，后者是**这次没送到**。
运维看 `delivery_state` 时，前者应该直接指向配置问题，而不是被当成偶发失败反复排查。

---

## 4. 验证

新增 `auth-hardening-wechat-mock.test.ts`（6 例）：

| 用例 | 断言 |
|---|---|
| 生产缺凭证 + 任意 code | **503**、`body.data` 为 undefined、`users` 表行数**不变** |
| 生产缺凭证 + 推送 | `sendPushToUser` ⇒ `{ ok:false, reason:'not_configured' }` |
| 生产缺凭证 + 管理员群发 | **503**，message 含「推送未配置」 |
| 非生产（development）缺凭证 + 登录 | 仍 **200** + `dev_` 身份（既有开发体验不变） |
| 非生产 + 推送 | 仍 `ok:true`（既有测试契约不变） |
| 生产**已配置**凭证 | 走真实 `jscode2session`（`fetch` 被调用 1 次）、上游拒绝 ⇒ 500 且不签发令牌 |

**突变验证（4 条，全部精确 RED，逐字节还原）**：

| 突变 | 结果 |
|---|---|
| M1 `auth.ts`：生产不抛错（回落到模拟身份） | 1 failed / 5 passed |
| M2 `pushService.ts`：生产返回 mock token | 2 failed / 4 passed |
| M3 `auth.ts` 路由：503 → 500 | 1 failed / 5 passed |
| M4 `push.ts` 路由：503 → 假报成功 | 1 failed / 5 passed |

**门禁**：后端 **67 files / 822 passed**、前端 **64 files / 552 passed**；
两端乱序 seed 1337 / 42 一致；两端 type-check 0 error。

---

## 5. 有意不改 / 已知边界

| 项 | 为什么 |
|---|---|
| **非生产环境仍允许模拟登录** | 开发/测试必须有它（否则没有微信账号无法跑通小程序链路）。防线是「**生产拒绝**」，不是「删除 mock」。 |
| **生产已配置凭证但凭证错误** | 上游 `jscode2session` 返回错误 ⇒ 登录 500。这是**正确的失败**（不签发令牌），但用户看到的是「服务器错误」；若需更友好的文案，可后续把上游 `errcode` 映射为 401。 |
| **`session_key` 仍回传给前端** | 前端未使用（`api/auth.ts` 仅类型声明）。回传 `session_key` 属**不必要的信息暴露**，但当前无消费方、也不构成越权；记入待清理项。 |
| **令牌 30 天有效且无吊销机制** | `signToken` 无 `jti`/黑名单，登出只清本地存储。属**既有设计**（无状态 JWT），改造成本高；若上线后需要「强制下线」，需引入令牌版本号或黑名单。 |
| **手机号登录无验证码** | 注册不校验手机号真实性（任何人可用任意 11 位号码注册）。这是**产品口径**（当前无短信验证码通道），E1 报备通过后才具备条件；不是本轮引入的问题。 |

---

## 6. 与前五层的关系

| 层 | 问题 | 判据 |
|---|---|---|
| 1–3 | 匿名可打 / 已登录越权 | 「**有没有**鉴权」与「**有没有**归属判据」 |
| 4–5 | 自刷分 / 灌对象 | 「动作**能不能无限重复**」 |
| **6（本层）** | **登录本身可伪造** | 「**令牌是怎么签出来的**」 |

**方法论收获**：前五层都把「已登录」当成可信前提，因此**这一层是前五层共同的前提漏洞**。
任何「先登录、再鉴权」的系统，都应该单独问一次：**这个 token 是谁签的？签发依据可伪造吗？**

> 这类缺陷**不会**被路由审计发现 —— 它不在路由表里，在**依赖是否配置**的分支里。
> 与 `isTestMode()` 的测试豁免同源：**「开发便利分支」如果没有环境闸门，就会在生产打开一扇后门。**
