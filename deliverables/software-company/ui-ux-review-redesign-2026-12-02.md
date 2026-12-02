# 急救侠 UI/UX 设计评审与重设计方案

日期 2026-12-02 · 评审范围：rescue / home / AED / gov / auth+cert / i18n · 交付形态：P0/P1/P2 清单 + CPR 重设计 + 设计令牌 + 可交互 POC + DO NOT CHANGE

---

## 0. 执行摘要

本次评审基于**真实代码**（41 个页面 .vue、11 个共享组件、双语文案、pages.json、SCSS/CSS 变量、设计文档交叉验证），由 UI 设计全栈专家团按「视觉方向 → 体验评审 → 前端落地」三阶段完成。

**五个必须优先处理的安全/清晰阻断项（P0）：**

1. **真实急救会被误导成演习**——CPR 流程跳 AED 地图时不传 mode，而 AED 地图无条件渲染"演习模式"横幅（`rescue/index.vue:420` + `aed/index.vue:4-13`）。真人可能误判为演练而延误取用。
2. **CPR 步骤卡内没有模式锚点**——决策页有真实/演习标识（`:26-30`），但进入步骤后 `:91-196` 完全看不到，仅靠顶部一行细横幅（`:75-78`）。
3. **流程没有"完结/善后"屏**——`nextRound()` 永远回到按压第 4 步（`:423-424`），120 到达后无收尾操作，用户只能点返回键静默 abort（`:381-386`）。
4. **"自动呼叫 120 / 已调度 AED 小队"文案与实现不符**——文案写"点击后 5 秒内系统自动"（`zh-CN.ts:100-101,146-152`），代码里 120 是手动 `uni.makePhoneCall`（`rescue/index.vue:388-394`），调度志愿者/AED 无对应逻辑。真实急救中用户可能误以为 120 已接通而停止自救。
5. **暗底低透明度白字承载关键指令**——按压要点、AED 指令大量用 `rgba(255,255,255,.2~.4)`（`rescue/index.vue:468,488,497,517,519,529,536,542,566,619,625`），对比度 2.6~3.7:1，户外强光与低视力下不可读。

**一句话方向**：急救类产品的"安全与清晰"优先于装饰与信息密度。宁可多一次确认、多一行文字、牺牲视觉紧凑，也不接受"看起来更干净但可能被误读"的方案。

---

## 1. 评审方法与假设

- **证据基线**：代码事实优先，设计文档只做交叉验证。`docs/screenshots/local-e2e-home.png` 实际是**新手引导遮罩第 1 页**（`OnboardingOverlay/index.vue:46-67`，`z-index:9999`），不是无遮挡首页；首页以 `home/index.vue` 为准。
- **门禁提醒**：`NEXT_STEPS.md` §一–§七是历史快照，**不是待办**；✅/🚧 段才准。旧"类型错误"条目未列入本方案。
- **假设**（详见 §8）：H5 为主交付，WCAG AA（正文 4.5:1 / 图形 3:1）与 44px 触控以 H5 为基准；Phase 1 对比度数值经引用未逐像素重算；后端真实调度能力不在本次范围，故 P0-4 只给"文案收敛"方向；用户"不删不改现有 key"是严格约束，所有新增文案均为 additive key。

---

## 2. 严重度排序问题清单

### P0 — 安全 / 清晰阻断

| # | 问题 | 证据 | 后果 | 建议方向 |
|---|---|---|---|---|
| P0-1 | 真实急救跳入无条件"演习"横幅的 AED 页 | `rescue:420`、`aed/index:4-13`、`zh-CN:394` | 真人误判为演练，延误取用 | mode 跨页传递；横幅按态切换；真实态强提示 |
| P0-2 | CPR 步骤卡内无模式标识 | `rescue:26-30` vs `:91-196`，仅 `:75-78` | 进入步骤后失去真实/演习锚点 | 每步卡嵌"文字+形状+色"模式徽标 |
| P0-3 | 流程无完结/善后屏 | `rescue:423-424,369-377` | 120 到达后无收尾，静默退出 | 新增 finish 屏，显式结束动作 |
| P0-4 | "自动呼叫/已调度"承诺与实现不符 | `zh-CN:100-101,146-152` vs `rescue:388-394,376` | 用户以为 120 已接通，停止自救 | 文案收敛到可证事实，待后端调度确认 |
| P0-5 | 暗底低 alpha 白字承载关键指令 | `rescue:468,488,497,517,519,529,536,542,566,619,625` | 强光/低视力不可读按压与 AED 指令 | 正文 alpha ≥0.87、次要 ≥0.6、边框 ≥0.35 |

### P1 — 重大 UX

| # | 问题 | 证据 | 后果 | 建议方向 |
|---|---|---|---|---|
| P1-1 | 步骤胶囊英文溢出/碰撞 | `rescue:506-511`（72rpx 固定宽 + nowrap + 18rpx 字）、`en-US:82` | "Compress"/"Ventilate" 标签重叠 | 取消 nowrap、自适应两行/省略，或新增短标签 key |
| P1-2 | 按压区英文挤出首屏 | `rescue:145-164`、`en-US:146-147`、`Metronome:40-47`（480rpx 高） | 最关键按压要点位于折叠线以下 | 节拍器+计数常驻，动作要点短句固定、长说明折叠 |
| P1-3 | 计时器无数字 | `rescue:121,131,140,172,186,194`、`StepTimer:18` | "判断 5 秒/默数 7 秒"无法精确执行 | 新增 `rescue.timer.seconds`，数字+语音双通道 |
| P1-4 | 触控目标普遍 <44px | `rescue:473,477,569`（22px 勾选框）、`aed/index:269-278`（19px）、`custodian-alert:182-186`（32px）、`home:758`（15px）、`gov:193-207`（23px） | 急救/确认类误触或找不到 | 视觉图标可小，热区靠 padding 撑到 ≥44px |
| P1-5 | 导航壳断层 | `pages.json:256-259`（浅色导航）vs `aed/index:252`（深绿）、`gov/dashboard:190`（深蓝） | 页面切换突兀、方向感丢失 | 为深底页在 pages.json 配深色导航栏 + 白字 |
| P1-6 | 大量硬编码中文，尤其责任人页 | `custodian-alert:5-142`、`auth/login:3-26`、`cert/*`、`OnboardingOverlay:29-65`、`MissionBanner:8-14`、`Metronome:22-23` | 英文界面出现中文，责任人授权看不懂 | 逐字抽 key（不改语义），双语齐备 |

### P2 — 打磨

| # | 问题 | 证据 | 建议方向 |
|---|---|---|---|
| P2-1 | AED 三态/ CPR 完成态/通知开关纯颜色表意 | `aed/index:601-611`、`detail:486-492`、`manage:21`（完全靠 statusColor 圆点）、`push-settings:95-99` | "图标+文字+色"三通道编码 |
| P2-2 | 动效叠加 + reduced-motion 覆盖不全 | `SosButton:105`、`MissionBanner:72,107,146`、`home:442`、`global.scss:79` vs `animations.scss:68-76` | 首屏最多一个脉冲；全局 reduced-motion 兜底（局部 blink 漏网：`rescue:578`、`aed/index:725`） |
| P2-3 | 白字 on 琥珀/绿对比不足 | `aed/index:662`（2.15:1）、`:703-704`（1.98:1）、`home:565`（4.33:1） | 深色字或加深底色 |
| P2-4 | 双 token 源 + v-html 写死颜色 | `uni.scss:9-47` vs `variables.scss:6-47` 逐项重复；`zh-CN:156,157,195,210,229` / `en-US:116,117,147,160,177` 的 `<strong style="color:#FF8B5B;">` | 单一数据源；强调色改样式类但保持整句一个 key |
| P2-5 | 死代码 import | `home:170-171`（SosButton/MissionBanner 导入未用） | 清理；同时把"急救"恢复为单一高优先级主 CTA（当前是 24rpx 紧凑块 `home:59-62,427`） |

---

## 3. 逐屏问题要点（完整版见 §2 表 + POC）

> 各屏均按「信息架构 / 视觉层级 / 交互状态 / 无障碍 / H5 / 双语」六维评审，完整逐条证据在专家团三阶段产出中。本节只列每屏最关键的补充发现。

### 3.1 rescue（核心安全流程）

- **决策页**：真实/演习有文字 + 圆点双重标识（`rescue:6-12,26-30`），是好的；但圆点只靠颜色 + 闪烁区分（`:480-485`），局部 `blink 1s` 未被 reduced-motion 覆盖（`:578`）。确认闸门 `if(!confirmed) return`（`:369-370`）不可绕过——**必须保留**。确认勾选框仅 22px，英文长句拼法条后缀（`en-US:191,193`）在 `max-height:85vh`（`BottomSheet:52`）里把 CTA 推到滚动区外。
- **CPR 步骤页**：5 步胶囊固定宽 + nowrap 必溢出；`StepTimer` 六处调用全未传 label，界面只有进度条无秒数；AED 阶段 phase2 仅 2.5s（`rescue:356`），英文 `aed.label2`（`en-US:156`）读不完；`aed.cancel`="取消 · 继续按压"（`zh-CN:211`）语义模糊，误点可能中断流程。
- **无障碍**：暗底白字 alpha 低是系统性问题；`step-task-sub` 0.45、`detail-card-label` 0.35、`detail-timeline-date` 0.2 全部不达标。
- **SOS 防误触**：现有 BottomSheet 二次确认 + 勾选是刻意设计（见 §7），保留；只需扩大热区、sticky CTA、disabled 态文字可读。
- **跨页模式**：AED 地图无条件显示演习横幅（`aed/index:4-13`），从真实流程进入（`rescue:420`）即出现"真实急救页里写着演习"——P0-1。

### 3.2 home

- 结构是横滑功能 + 推荐流（`home:4-158`）；最危险的"急救"入口被压成 24rpx 紧凑块（`:59-62,427`），与"报警/统计"同排，而 `SosButton`/`MissionBanner` 仅 import 未使用（`:170-171`）。
- 任务卡每 3 秒自动轮播（`:198-204`）+ 语音告警（`:252-260`）分散注意力；"点击响应 →"（`:49`）无二次确认提示，若 `task/accept` 非幂等（见 §7-10），误触会污染计数。
- 推荐流统计按钮热区约 15px 且三个紧挨（`:758`），用 `<view>` 无 button 语义；摘要 `--ink-mute #8E8E8E` 仅 3.13:1。

### 3.3 AED + 责任人

- 地图降级**设计良好**：Web SDK 失败回落草图（`aed/index:44-48,177`），不白屏不阻塞（PRD D3）；但草图 pin 是模拟坐标（`:214-228`），真实急救按草图导航会误导——真实态须显著标注"示意，非精确位置"，并用已有雷达列表（`:87-111`）承担列表导航。
- `detail` 有 loading/notFound/正常三态（`:3-17,20`），打卡 photo_done/idle 切换（`:54-99`），责任人联动兜底（`:157-160`）——状态机较完整。但 `ca.unreachable` 英文（`en-US:379`）在单行 26rpx（`:680`）会溢出无 tooltip。
- **责任人页 `custodian-alert.vue` 全页硬编码中文**（`:5-39,45-142`），无任何 i18n，而这是影响真人授权决策的关键页。"确认授权"hint"不会远程改变设备状态"（`:39`）是**安全承诺载体，抽 key 时逐字搬运，不改语义**。
- `detail` 定义了 `.drill-banner` 样式（`:455-466`）但模板未使用——详情/责任人页模式上下文完全丢失。

### 3.4 gov/dashboard

- 深蓝底（`:190`）+ 原生浅色导航栏（`pages.json:71-76`）断层；筛选/导出按钮约 23px（`:198-207`），active 态仅背景色。
- **状态处理是正面案例**：loading / error / "数据积累中" null（`:25-29,43-45,97`）齐全，"不显示 0"是刻意设计（`gov-dashboard-design.md:271-272,426`），不可改（见 §7-11）。
- 打印样式已完整（`:228-282`），保留。

### 3.5 auth + cert

- 登录页几乎全内联样式 + 硬编码中文（`auth/login:3-26`），`#8E8E8E` 次要字 3.13:1（`:11,25,52`）；输入框 44px 是唯一达标项。
- `cert/push-settings` 开关只有红/灰 + 滑块位置（`:95-99`），无文字状态、无 `aria-checked`，高度约 26px；推送订阅是 PIPL 相关入口，抽 key 需双语齐备。

### 3.6 i18n / 设计系统

- **基础设施质量高**：键名语义化、`en ⊇ zh` 由 `i18n.test.ts` 静态扫描守护、`t()` 只在 computed/函数内调用避免语言冻结（`rescue:300-302`、`aed/index:188-190`）。
- **两套 token 源漂移**：`uni.scss:9-47` SCSS 变量与 `styles/variables.scss:6-47` CSS 变量数值逐项重复，`App.vue:60-64` 同时注入，改色要改两处。硬编码 HEX：home 29 处、rescue 19 处、aed/index 16 处、detail 17 处、login 10 处。
- **坏令牌**：`cert/interests.vue:28` 用 `var(--ink-primary)`，但仓库只定义 `--ink`（`variables.scss:14`），实际回落继承值。
- **中英长度风险**（典型）：`rescue.steps.labels`（zh 2-5 字 vs en 4-9 字符，`zh-CN:119`/`en-US:82`）、`rescue.cpr.keyText`（英文约 3 倍，`en-US:146`）、`rescue.confirm.check.real+lawSuffix`（`en-US:191,193`）、`aed.detail.ca.unreachable`（`en-US:379`）。

---

## 4. CPR 流程重设计方向

### 4.1 逐屏流程与组件层级

**屏 A｜决策页**（目标：0 秒内判断模式 + 呼叫）
层级：① 模式徽标（文字+形状+色，常驻）→ ② 120 按钮 ≥44px → ③ hero SOS CTA（56px，唯一强红）→ ④ 二次确认 BottomSheet（勾选前 disabled，CTA sticky）→ ⑤ 系统操作说明（**改为可证事实文案**）→ ⑥ 其他急症入口（次级）→ ⑦ 法条。
变更：取消圆点闪烁依赖；确认闸门不可绕过；模式徽标每屏延续。

**屏 B｜CPR 按压步骤页**（目标：手跟着指令走，眼不离患者）
层级：① 当前动作短指令（大字）+ 节拍器/计数数字（唯一一级动态元素）+ 语音 → ② 5 步进度胶囊（自适应标签，不溢出）→ ③ 动作要点（底部短句常驻 + 长说明折叠）→ ④ 3 项统计移出首屏 → ⑤ 辅助操作（叫人/AED/120/媒体，热区 ≥44px）。每步卡顶部嵌模式徽标。

**屏 C｜AED 介入**（目标：2.5 秒内给唯一正确动作）
层级：短主指令（"离开患者/按电击键/立即按压"）+ 倒计时数字 + 语音；长句进语音与可展开说明；真实态显示 `aed.emergencyBanner`，草图降级时标注"示意非精确"。

**屏 D｜完结/善后（新增）**
"120 已接手 / 继续按压直到接过双手" + 显式"结束本次指引" + 善后确认（复用现有法律语义，不新增医疗主张）。

### 4.2 精确中英文案

**复用现有 key（建议只调整调用方式，不改 value 以免破坏测试）：**

| key | zh-CN | en-US | 用法 |
|---|---|---|---|
| `rescue.banner.compact` | 演习 · 不会拨打 120 | Drill · 120 will not be called | 步骤卡内 drill 模式徽标副行 |
| `rescue.decision.tag.real` | EMERGENCY · 黄金 4 分钟 | EMERGENCY · The golden 4 minutes | 步骤卡 real 主标识 |
| `rescue.aed.quote2` | "立即按压！" | "Start compressions now!" | AED phase2 短主指令 |
| `rescue.cpr.pressNumIdle` | 准备 | Ready | 节拍器 idle（显式传入，避免组件硬编码默认值） |
| `rescue.cpr.pressLabel.*` | 点圆圈可重置/跟屏幕数字按压/已重置 | Tap the circle to reset / Press along with the number / Reset | 节拍器副标签 |

**新增 key（additive，双 value，不改任何现有 key；需同步写入 `zh-CN.ts` / `en-US.ts`）：**

| 新 key | zh-CN | en-US |
|---|---|---|
| `rescue.modeBadge.real` | 真实急救 | LIVE EMERGENCY |
| `rescue.modeBadge.drill` | 演习演练 | DRILL |
| `rescue.timer.seconds` | {n} 秒 | {n}s |
| `rescue.cpr.keyTextShort` | 胸骨中下段 · 下压 5-6cm | Lower sternum · press 5–6cm |
| `rescue.finish.title` | 120 急救员已接手 | 120 paramedics have taken over |
| `rescue.finish.sub` | 继续按压，直到急救员接过双手 | Keep compressing until they take over |
| `rescue.finish.end` | 结束本次指引 | End guidance |
| `rescue.finish.support` | 你的协助已记录 · 善意救助受《民法典》184 条保护 | Your help is recorded · protected under Civil Code, Art. 184 |
| `aed.emergencyBanner` | 真实急救 · 取用 AED 后尽快返回按压 | LIVE emergency · Return to compressions after retrieving the AED |

> 演练态确认必须复述"不会真实拨打 120 / 120 will not be called"（保留现有 `rescue.confirm.check.drill` / `body.drill` 语义）。`en ⊇ zh` 完整性由 `i18n.test.ts` 守护。

### 4.3 真实 vs 演练两态逐屏差异（不只靠颜色）

| 屏 | 真实态 | 演练态 | 冗余编码 |
|---|---|---|---|
| 决策 | tag 文字 + `modeBadge.real`，banner 隐藏 | banner + tag DRILL + `modeBadge.drill` + "不拨打120" | 文字 + 图形 + 边框样式 |
| CPR 步骤 | 每步卡 `modeBadge.real` | 每步卡 `modeBadge.drill` + 顶部 compact | 徽标形状 + 文字，每步可见 |
| AED 内联 | 阶段指令加 `modeBadge.real` | 同上 drill | 文字徽标 |
| AED 地图 | `aed.emergencyBanner` + 草图"示意非精确" | `aed.drillBanner` 原样 | 横幅文案 + 图标 |
| 完结 | `rescue.finish.*` | 演练结算标题改"演习完成"（需新增 `rescue.finish.drillTitle`） | 标题文字区分 |

纪律：**演练态每屏一眼识别"不会真拨 120/不会真调度"；真实态每屏有"这是真实急救"的锚点**。语音首句已按态区分（`rescue:433`、`zh-CN:270-271`/`en-US:210-211`），视觉必须同步。

---

## 5. 轻量设计令牌 / 组件系统建议

适配 uni-app Vue3 + i18n，**原生 CSS 变量 + 少量 SCSS 生成**，不引入任何 UI 库。

### 5.1 令牌分层原则

- 原语层放 `uni.scss`（构建期），语义层由 `variables.scss` 输出 CSS 变量（运行期），由同一份源生成，避免手写两份。
- 组件只认 `var(--ds-*)`；页面根 `<view class="skin-*">` 声明皮肤（light / operational / map / launch / gov）；旧变量保留为 alias 一版后退役。
- 对比度写进令牌：正文 ≥4.5:1，大字/图形/控件边界 ≥3:1；禁止用不可控 alpha 表达正文。
- 触控目标 ≥44px，急救主按钮 56px；破坏性操作与主操作物理间隔 ≥24px；SOS 必须二次确认。

### 5.2 色彩（具体 HEX + 对比度）

**原语（节选）**：红 `#C0392B`/深红 `#8B2A1F`/亮红 `#FF6B5B`；琥珀 `#F59E0B`/`#92400E`；绿 `#176B47`/`#34D277`；蓝 `#1D4ED8`/`#60A5FA`；灰 `#1A1A1A`/`#4A4A4A`/`#6B7280`/`#D1D5DB`/`#E8E4DD`/`#F4F1EA`；纸 `#FAFAF7`；白 `#FFFFFF`。

**亮色内容皮肤（home / cert / login / aed-manage / 推送 / 上传 / 兴趣）**：
- `--ds-bg:#FAFAF7`（正文 `#1A1A1A` on `#FAFAF7` = 16.64:1）
- `--ds-text-sub:#4A4A4A`（8.48:1）、`--ds-text-muted:#6B7280`（4.62:1，**替换 `#8E8E8E` 的 3.13:1**）
- `--ds-action-bg:#C0392B`（白字 5.44:1）、`--ds-action-bg-pressed:#8B2A1F`（白字 8.58:1）
- `--ds-success:#176B47`（6.50:1，**替换 `#1F8A5B` 的 4.33:1**）、`--ds-warning:#92400E`（7.09:1；`#F59E0B` on white 仅 2.15:1，禁止做正文）、`--ds-info:#1D4ED8`（6.70:1）

**暗色任务皮肤（CPR）**：`--ds-bg:#1A0907`、`--ds-bg-raised:#2A0F0C`、`--ds-surface:#241210`；`--ds-text:#F5F5F4`（17.72:1）、`--ds-text-sub:#B8BCC4`（10.15:1）、`--ds-text-muted:#9AA0A6`（7.32:1，**替换 `rgba(255,255,255,.3)` 的 2.62:1**）；`--ds-border:rgba(255,255,255,.35)`（3.14:1，满足图形 3:1；原 `.06/.1` 仅 1.4~1.8:1）；`--ds-emergency-accent:#FF6B5B`（on `#2A0F0C` = 6.40:1）。

**地图皮肤（AED）**：`--ds-bg:#0D2818`、`--ds-surface:#12281F`；`--ds-success:#34D277`（7.97:1）、`--ds-warning:#F59E0B`、`--ds-danger:#FF6B5B`（5.63:1）。

**引导皮肤**：仅全屏引导层用渐变 `#2C3E50→#1A2530`，`--ds-text-sub:#C9D1D9`（7.12:1；`#8E9BAE` 仅 3.90:1 不可做正文）。

**政务看板**：深蓝 `#0B1220` 皮肤，打印时切 `.skin-print` 亮色变量。

> 暗亮共存规则：引导层是一次性覆盖层（`z-index:9999`），关闭后首页回 `.skin-light`；CPR 进入切 `.skin-operational`，返回随页面卸载恢复；原生导航栏/tabBar 需按 skin 同步（`pages.json:256-265` 目前固定浅色）；`#F59E0B`/`#34D277` 在亮色只做 surface/border，文字必须用深色档。

### 5.3 间距 / 字号 / 圆角 / 阴影

- **间距（4/8px 基线）**：`--ds-space-1:2px` 至 `-12:80px` 共 13 档（2/4/8/12/16/20/24/32/40/48/64/80）；组件内 4px 步进，区块间 8px 步进；页面 gutter 16px（对应当前 32rpx）。
- **字号（px，锁行高）**：`xs 12/1.5`（仅非急救元信息）、`sm 13/1.5`、`body 14/1.6`（**急救正文硬下限**）、`md 16/1.5`、`lg 18/1.4`（步骤标题）、`xl 22/1.3`（阶段主指令）、`2xl 28/1.2`（决策标题）、`3xl 36/1.15`；数字 `48-56px` + `font-variant-numeric:tabular-nums`。当前 `18rpx`/`16rpx`（`rescue:511`、`home:435`）在急救与任务屏禁用。
- **圆角**：`xs4 / sm8 / md12 / lg16 / xl24 / pill999 / circle50%`。替换当前 6/10/16px 与 20~56rpx 混用。
- **阴影**：`elev-0:none`、`-1:0 1px 2px rgba(16,24,40,.06)`、`-2:0 4px 12px rgba(16,24,40,.10)`、`-3:0 8px 24px rgba(16,24,40,.18)`、`elev-emergency:0 8px 24px rgba(192,57,43,.28)`（只给 SOS）。暗色皮肤必须同时给 1px border，不靠阴影分层；MP-WEIXIN 上 `backdrop-filter` 不可承载信息。

### 5.4 按钮六态 / 表单五态

**ActionButton 六态**（`--ds-control-min-h:48px`，hero 56px）：
- default：`bg --ds-action-bg` + 白字 + radius md；hover（H5 `@media (hover:hover)`）：`#A83225`，不位移；active：`#8B2A1F` + `scale(.99)`；focus：`outline:2px solid --ds-focus-ring` + `offset:2px`（**禁止 `outline:none`**）；disabled：亮色 `#E5E7EB`+`#4B5563` / 暗色 `rgba(255,255,255,.08)`+muted，**文案保持可读**，pointer-events none；loading：文字换 spinner + 同尺寸占位防跳动，`aria-busy`，不发射第二次 click。
- 状态一律"图标 + 文字 + 色"三通道；120 用描边 + 📞 + 文字，不与主操作同色实心。

**FormField 五态**：default（`bg --ds-surface` + border `--ds-border-strong` + placeholder `--ds-placeholder` 替换 `#C0C0C0`）；focus（border 2px `--ds-action-bg` + `0 0 0 3px rgba(192,57,43,.18)`，min-height 44px）；error（border 2px `--ds-danger` + ⚠ 图标 + 文案前缀 + `aria-invalid`，不只变红）；disabled（sunken bg + muted fg，无 focus ring）；readonly（虚线下划 + 文字"只读"，无 focus ring）。
- 计数器与字符上限用 `--ds-font-xs` 但颜色至少 `--ds-text-muted`。

### 5.5 动效与无障碍约束

- 时长：`fast 120ms / base 200ms / slow 320ms`；节拍 `0.545s`（≈1.83Hz，**低于 3Hz 光敏阈值**），亮度变化 ≤10%，闪烁面积 ≤视口 25%，禁止红绿交替。
- CPR 阶段**只保留节拍器一个动态元素**，暂停 SOS pulse / 任务 pulse / CTA pulse / 红点 blink；首页 `missionPulse scale(2)`（`home:443`）改 `scale(1.04)` 与全局一致。
- `prefers-reduced-motion:reduce` 关闭所有装饰动画（含局部 `rescue:578`、`aed/index:725`、`home:442`、`MissionBanner:101`），**节拍器数字递增与语音/振动保留**——这是安全功能不可一并关闭。
- 底部操作区 `padding-bottom: calc(16px + env(safe-area-inset-bottom))`（`safe-bottom` 已定义未复用，`global.scss:87-90`）；地图 pin 用 `::after` 外扩 44px 命中区，相邻 ≥8px。

### 5.6 组件系统清单

| 组件 | props / 状态 | 替换现有段 |
|---|---|---|
| `SkinProvider` | `skin: light\|operational\|map\|launch\|gov` | 新增，只在根声明 `--ds-*` 作用域 |
| `ActionButton` | `variant, size, state(六态), icon, fullWidth` | `rescue:530-549` 等按钮块 |
| `StatusBadge` | `tone, label, icon, pattern, unknown` | AED 三态（`aed/index:601-611`）、`manage:21` |
| `ModeBanner` | `mode: real\|drill, compact` | `rescue:5-12,25-30` + 每步卡 |
| `StepProgress` | `steps, current, interactive` | `rescue:86-88,506-512` |
| `MetricStrip` | `items, emphasis`（tabular nums，null 不显示 0） | `rescue:534-537`、`GovStat` |
| `MetronomeDial` | `count, total, bpm, running, label, reducedMotion` | `Metronome/index.vue:1-86` |
| `StepTimerBar` | `duration, elapsed, state, label` | `StepTimer/index.vue:2-7` |
| `SosCta` | `mode, subtitle, state, confirmRequired` | `SosButton/index.vue` |
| `BottomSheetSurface` | `visible, title, skin, dismissible, footer slot` | `BottomSheet/index.vue:1-116` |
| `FormField` / `ToggleSwitch` | 五态 / `checked, aria-checked, label` | `auth/login`、`cert/push-settings:95-99` |
| `EmptyState` | `icon, title, description, actionText` | `home:52-55`、`detail:622-625`、`gov:25` |
| `OnboardingLayer` | `slides(文案 key), step, onSkip/onNext` | `OnboardingOverlay/index.vue:29-65` |

---

## 6. Proof of Concept（可交互 HTML）

**文件**：`deliverables/software-company/rescue-redesign-poc.html`（自包含，73,636 B / gzip 17,094 B，零外部请求，`file://` 直接打开）。生产代码与 i18n 文件**零改动**（`git status` 仅此一个新文件）。

- **三个可切换屏**：A 决策页（SOS + 二次确认闸门 + sticky CTA）、B CPR 按压页（模式徽标每步卡 + 自适应步骤胶囊 + 52px tabular 节拍计数 + 短句常驻/长说明折叠 + ≥44px 辅助操作）、C AED + 完结屏（短主指令 + 倒计时 + 语音冗余 + finish）。
- **顶部演示控制条**：模式（演练/真实）、语言（中/EN）、屏 A/B/C 跳转；**默认 = 演练 + 中文 + 屏 A**（安全默认）。控制条标注"仅演示、真实 App 不在急救中切语言"。
- **合规语义演示**：演练 120 只弹 toast、真实态 `tel:120`；PIPL 同意弹层 + 撤回 + "不分享，继续按压"；无"远程开锁"措辞；《民法典》184 条保留；SOS 埋点"不记录精确位置"沿用现有文案；task/accept 无自动调用。
- **验证**：headless Chrome 逐屏视觉检查 + 16 条交互断言全 PASS（闸门、tel 链接、模式横幅、同意撤回、完结显式结束、双语切换、倒计时递减）。

**Vue 落地片段**（ModeBanner / StepProgress / MetronomeDial / ActionButton / BottomSheetSurface 的 template + scoped CSS）见专家团 Phase 3 产出；全部使用 `var(--ds-*)`，新增文案用 `$t('新key')`，现有 key 名零改动。落地顺序建议：先加 `--ds-*` 语义层与 skin 根类（旧变量 alias）→ 抽 5 个 CPR 组件 → 再抽 StatusBadge/EmptyState 覆盖 AED。

---

## 7. DO NOT CHANGE 清单（已核实代码/文档）

以下行为是安全/合规/产品决策的刻意设计，**不得误删**：

| # | 行为 | 证据 | 为什么不能改 |
|---|---|---|---|
| 1 | drill/real 区分与 `isDrill` 判定 | `rescue:236`；`sos-telemetry-design.md:99,158` | `!!` 会把真实标成演习→真实 SOS 从反滥用计数静默消失；`startCpr()` 是"用户确认真实意图"的唯一且恰好一次上报点 |
| 2 | 真实/演练语音首句不同 | `rescue:433`；`zh-CN:270-271`/`en-US:210-211` | 演习必须明确"不真实调度"，否则练习时误导用户以为真有人赶来 |
| 3 | 120 拨打行为：演习不拨、真实 `makePhoneCall('120')` | `rescue:388-394`；`zh-CN:100,108` | 中国境内急救号固定 120（非 911）；演习绝不可真拨 |
| 4 | 启动 CPR 前二次确认 + `if(!confirmed) return` | `rescue:200-218,360,369-370` | 真实触发不可逆（呼叫/通知/留痕），必须显式确认闸门 |
| 5 | PIPL：分享姓名/位置前弹同意、可撤回 | `detail:383-395,398-405,440-445`；`aed-linkage-design.md:505-518`；`zh-CN:500-504` | 个人信息处理合规硬要求；去掉同意=违法处理个人信息 |
| 6 | "先取用后留痕"兜底、不阻断急救 | `detail:424-438`；`aed-linkage-design.md:16,589-591` | 责任人无响应/不可达时不得阻断取 AED，生命优先于资产流程 |
| 7 | 禁止"远程开锁/已开锁"，统一"确认授权" | `aed-linkage-design.md:20,690`；`aed-linkage-prd.md:146,162`；`custodian-alert:39` | 无硬件对接，出现"开锁"是不实承诺，具法律与信任风险 |
| 8 | 法律免责文案 + 民法典 184 条 | `rescue:68-70,214`；`zh-CN:104,244,247`；`en-US:69,191,193` | 善意救助免责的产品承诺，措辞经确认，不可删改语义 |
| 9 | SOS 埋点不记录精确位置 | `zh-CN:240`/`en-US:187`；`sos-telemetry-design.md:13,181,248` | 隐私承诺（DDL 物理无经纬度列，测试断言） |
| 10 | `task/accept` 非幂等语义 | `zh-CN:48-58`；`volunteer-service-hours-design.md:847`；`route-auth-audit-round2:85` | §10-Q2 明文产品决定且有锁定测试；前端只能显式点击触发，不得自动调用 |
| 11 | 政府看板"无数据不显示 0 / null 占位" | `gov:29,43-45,97,124-126`；`gov-dashboard-design.md:271-272,426` | 0 会被误读为"响应 0 秒/覆盖 0%"，分母基线未接入 |
| 12 | 地图底图白名单 + 仓库零 Key + GCJ-02 零转换 | `utils/map/adapter.ts`；`aed-map-prd.md:71,110` | 国内测绘资质合规；引入 WGS84/海外底图即违规 |
| 13 | 语言切换入口不进 SOS 主流程 | `zh-CN:618`；`i18n-emergency-flow-design.md:312,327,919` | 急救时切语言增加认知负荷；硬契约 |
| 14 | 写后端审计 payload 恒 zh-CN | `detail:369-370,430-432`；`constants/audit-notes` | 审计数据需稳定，不随界面语言变化 |
| 15 | 队长身份不随注册自授、重置密码需登录 | `auth/login:68-78,87,99-126` | 防越权获取管理权限/匿名账号接管（安全收敛成果） |

---

## 8. 权衡与假设

1. H5 为主交付、微信小程序为辅；44px / WCAG AA 以 H5 为基准，微信端折算 rpx。
2. 对比度数值由 Phase 1 视觉架构师计算，Phase 2/3 引用未逐个重算 RGB。
3. `mode=drill` 是真实/演练唯一来源（`rescue:236`），首页 CPR 入口（`home:391`）为真实态。
4. "不删不改现有 key"是严格约束；所有新文案 additive；P0-4 文案收敛需产品确认后再动。
5. 后端真实调度志愿者/AED 的能力不在本次范围，P0-4 只给"文案收敛"方向，不假设其存在。
6. 完结/善后屏属流程收口而非新增医疗指导，只复用现有法律/免责语义。
7. POC 的 `tel:120`、Web Speech 语音、10s 倒计时均为演示值；生产仍走 `uni.makePhoneCall`、AED 阶段协议时长。
8. 演示控制条与产品 UI 物理隔离，生产移植时整块删除；真实 App 不在急救中切语言。

**主要权衡**：① 多一次确认/多一行文字 vs 紧凑美观——选安全；② 新增 9 个 key vs 复用长 key 硬塞——选 additive（测试守护 en⊇zh，风险低）；③ 令牌用 px 而非 rpx——保证 H5 与小程序热区/对比度一致，牺牲一点宽屏自适应；④ 保 `src/pages.json` 页级导航栏配置而非 CSS 变量注入——pages.json 无法注入 CSS 变量，页级配置是最轻改动。
