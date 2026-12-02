# 「创建类端点反复制」扫描（2026-12-01）

> 第四轮的延伸。上一轮看「**能不能刷分**」，这一轮看「**能不能灌对象**」——
> 端点不直接改分数，但单一账号可无限创建对象，导致：骚扰真人、污染应急地图、灌水列表、写满磁盘。

---

## 1. 扫描

按「已登录 / 匿名 的 POST × 含 `INSERT INTO`」筛出 40+ 个创建类端点，按风险分三档：

| 风险 | 端点 | 为什么 |
|---|---|---|
| ★★★ | `POST /community/contact-aed/:aedId` | 消息直接发给**真实 AED 责任人** |
| ★★★ | `POST /community/messages` | 可私信**任意用户** |
| ★★★ | `POST /aed` | 新增设备会**全量出现在公开应急地图**（`/nearby`） |
| ★★ | `POST /upload` | **直接写盘**（`public/uploads`） |
| ★★ | `POST /drill/events`、`POST /trail/events`、`POST /org`、`POST /video`、`POST /animals` | 列表灌水 |
| ★ | `POST /community/groups/:id/messages` | 群刷屏（需先入群） |
| — | `rescue/*`、`wildlife/*`、`push/register` | 已有角色/参与者守卫，或本就 upsert |

### 实测（修复前，真实请求）

| # | 请求 | 结果 |
|---|---|---|
| C1 | 单账号 `contact-aed` ×30 | 责任人收到 **30 条**私信 |
| C2 | 单账号 `community/messages` ×30 | 受害者收到 **30 条** |
| C3 | 单账号 `POST /aed` ×26 | 库里 **26 台假 AED**，且 `/nearby` **全部返回** |
| C4 | 单账号建演习/活动/机构各 ×15 | 各 15 条 |

> **C3 是这轮最危险的一条**：急救场景里，地图上多出的假 AED 会让人跑向并不存在的设备。

---

## 2. 修法（全部按「用户 × 对象」计数，不做全局桶）

| 端点 | 上限 |
|---|---|
| `POST /community/contact-aed/:aedId` | 同一发送者 → 同一 AED **每天 3 条** |
| `POST /community/messages` | → 同一收件人 **每分钟 10 / 每天 100**（保留正常聊天） |
| `POST /community/groups/:id/messages` | **每分钟 20**（防刷屏） |
| `POST /aed` | 每人 **每天 10 台** |
| `POST /drill/events` · `POST /trail/events` | 每人 **每天 5** |
| `POST /org` | 每人 **每天 2** |
| `POST /video` | 每人 **每天 10** |
| `POST /animals` | 每人 **每天 20** |
| `POST /upload` | 按 IP **60 / 小时**（限流器工厂，与既有写盘端点同范式） |

超限统一返回 **429** + 明确文案。所有上限都配了「他人仍可正常写」的反向用例，避免误伤。

---

## 3. 有意不改

| 项 | 理由 |
|---|---|
| `POST /rescue/certification` 可无限提交待审认证 | 认证要经核实才生效；且核实已限「平台管理员 / 同机构且非自证」 |
| `POST /wildlife/report` | 已有「兴趣方向」门槛；未加日上限（报告是业务主数据） |
| `POST /push/register` | 本就是 upsert（同 user+template 更新），不产生重复行 |
| `POST /task/accept` 已登录非幂等 | §10-Q2 明文决定 |
| **多账号**反复制 | 账号体系/sybil 问题，端点级无法根治 |

---

## 4. 验证

- 新增 `auth-hardening-create-flood.test.ts`（10 例，含「他人仍可写」反向断言）。
- **8 条突变全部精确 RED 并逐字节还原**：contact-aed 上限、AED 上限、私信频次、机构上限、
  视频上限、演习上限、动物上限、活动上限。
- 门禁：后端 **66 files / 816 passed**、前端 **64 files / 552 passed**，两端乱序 2 种子一致。
