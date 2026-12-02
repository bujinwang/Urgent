# 全站页面巡检（2026-12-02）

> 方法：真实后端(3001) + `npm run dev:h5`(5173) + 系统 Chrome（playwright-core，未下载浏览器），
> 390×844 移动视口，逐页打开 `src/pages.json` 的 **40 个页面 × 中英文**；
> 收集 pageerror / unhandledrejection / ≥400 响应 / 正文长度；
> 另做一次全仓「剥离注释后的裸 CJK 字面量」静态扫描。
> 本文件只记录**可复现的代码事实**；无法在匿名态判定的项标为「未覆盖」。

---

## 0. 结论

| # | 严重度 | 发现 | 状态 |
|---|---|---|---|
| 1 | **P0 安全** | `media-alert` 宣称「已送达 120 急救中心 / 120 调度员正在查看」，后端只存本地磁盘，**无任何 120 对接**；且与页首「演习模式 · 不会真实发送给 120」自相矛盾 | ✅ 已修 |
| 2 | P1 | 首页 41 处硬编码中文（英文模式首页大面积中文）；并宣称「附近出现求助时会自动推送」「系统正在呼叫三人小队」（均未实现） | ✅ 已修（全量 i18n + 文案收敛） |
| 3 | P1 | 英文模式下 tabBar 仍为中文：`onLaunch` 时路由尚未落到 tab 页 ⇒ `setTabBarItem` 异步失败且无人重试 | ✅ 已修 |
| 4 | P2 | `/aed/mine?userId=` 残留（后端已改令牌身份，参数被忽略） | ✅ 已修 |
| 5 | P2 | 每个非 tab 页控制台都有 `setTabBarItem:fail not TabBar page` 未处理 rejection | ✅ 已修（Promise catch + 启动后重试） |

---

## 1. P0：`media-alert` 的不实急救承诺

**事实**（`急救侠-server/src/routes/media-alert.ts`）：上传端点只做 multer 落盘到
`public/uploads/media`，返回固定文案，**没有任何 120 / 外部系统调用**。

**页面却在三个位置宣称已送达**：
- 发送按钮：「📤 发送给 120 急救中心」
- 上传中：「正在上传至 120 急救中心…」
- 成功页：「文件已送达 120 急救中心」「120 调度员正在查看您发送的现场信息」「急救人员将根据图片/视频提前做好准备」

而页首横幅同时写着「演习模式 · 不会真实发送给 120」——**同一页自相矛盾**。
真实急救中，用户极可能据此认为 120 已经收到现场信息，从而**停止拨打 120**。

**修法**：
- 后端 `message` → `现场图片/视频已上传至急救侠平台（未直接送达 120，请同时拨打 120）`，
  新增 `deliveredToEmergencyService: false`；测试改为断言「不得声称已送达 120」。
- 页面全量双语化（新增 `mediaAlert.*`），文案统一为「上传到平台」，成功页首条提示改为
  「请同时拨打 120：本功能只保存现场影像，不会通知 120」。
- 首页入口「报警 / Report」改为「影像 / Media」，模块名改为「现场影像 / Scene media」。

---

## 2. P1：首页双语化与不实承诺

静态扫描显示首页有 **41 行**裸中文（模板标签、模块名、场景名、语音、toast、modal）。
英文模式下首页大面积中文，与 `i18n` 承诺不符。

同时发现两处**未实现却声称自动完成**：
- 空任务卡：「附近出现求助时会自动推送」——后端只有 AED 责任人的定向推送，**任务推送未实现**。
- 任务语音：「系统正在呼叫三人小队」——`task/accept` 是用户手动操作，无自动调度。

**修法**：新增 `home.*`（含 `scene.*` / `module.*` / `tier.*`）addition key，模板与脚本全量改用
`$t` / `t()`；等级名不再复用 store 的中文-only `tierLabel`；两处不实文案改为
「有新的求助任务时会在这里显示」「有新任务，请点击查看」。

**验收**：英文模式首页正文 `CJK 采样 = []`（含 tabBar）；中文模式正常。

---

## 3. P1：tabBar 语言不同步

`App.vue` 在 `onLaunch` 调 `applyTabBarLocale`，但 H5 首帧路由尚未落到 tab 页，
`uni.setTabBarItem` 异步 reject（`not TabBar page`），try/catch 抓不到，也没有重试。
⇒ 英文用户启动后 tab 仍显示「首页 / AED / 学习 / 我的」。

**修法**：`applyTabBarLocale` 对返回的 Promise 显式 `.catch()`；`App.vue` 启动后再延迟 300ms
同步一次。实测英文 tab 变为 `Home / AED / Learn / Mine`。

---

## 4. 已知边界 / 未修（记录以免重复排查）

| 项 | 说明 |
|---|---|
| 其余页面仍有硬编码中文 | 静态扫描共 34 个文件命中；本轮只修首页与 media-alert。**下一批优先级建议**：mission/*、community、video、learn、news、records、volunteer/index、wildlife、animals、trail、coach、org/dashboard、gov/dashboard。 |
| 匿名访问需登录页面产生 401 | `aed/manage`、`cert/upload`、`push-settings`、`community`、`rescue/mobilize` 等页面在**未登录**时调用受保护接口。页面有兜底（空列表/提示），不是崩溃；但可考虑未登录时直接引导登录。 |
| `rescue/task-detail` 404 | 直接访问且未带 `taskId` 参数 ⇒ `GET /api/rescue/live/`、`/mobilizations//media`。属**缺参**，真实入口会带参数。 |
| `coach/detail`、`case-detail`、`mission/running` 正文极短 | 同样依赖 URL 参数；未带参时为空态。 |
| `outcomeIcon` 比较 `'成功'/'进行中'` | 比较的是后端数据值（中文），非 UI 文案；保留。 |

---

## 5. 验证

| 项 | 结果 |
|---|---|
| 前端全量 | **66 files / 563 passed**（乱序 1337 一致） |
| 后端全量 | **67 files / 822 passed** |
| 类型检查 | 两端 0 error |
| H5 构建 | `npm run build:h5` exit 0 |
| 真浏览器 | 40 页 × 2 语言巡检；英文首页 `CJK = []`；media-alert 中英文文案一致且无「已送达 120」 |
