# UI/UX 重设计 · 实施记录（2026-12-02）

> 输入：`ui-ux-review-redesign-2026-12-02.md`（UI 专家评审）+ `rescue-redesign-poc.html`（可交互 POC）。
> 原则：**先复核证据、只实现成立项**；安全/清晰优先于视觉紧凑；不改任何既有 i18n key 的语义。
> 实施方式：共享基础设施由主理人统一落地，4 个子代理并行改互不重叠的文件；随后独立接线测试 + 突变验证。

---

## 0. 结论

| 项 | 状态 |
|---|---|
| P0-1 真实急救被误导成演习 | ✅ 已修（跨页上下文 + 横幅分流 + 草图精度声明） |
| P0-2 CPR 步骤卡无模式锚点 | ✅ 已修（每步卡常驻模式徽标，文字+形状+色） |
| P0-3 无完结/善后屏 | ✅ 已修（`stage='finish'` + 显式结束） |
| P0-4 「自动呼叫 120/调度」文案不实 | ✅ 已改为可证事实（**对外文案变更，见 §3**） |
| P0-5 暗底低 alpha 白字 | ✅ 已修（正文/次要/边框分层令牌） |
| P1-1 步骤胶囊英文溢出 | ✅ 已修（自适应两行标签） |
| P1-2 按压区英文挤出首屏 | ✅ 已修（短句常驻 + 长说明折叠） |
| P1-3 计时器无数字 | ✅ 已修（`rescue.timer.seconds`） |
| P1-4 触控目标 <44px | ✅ 主要急救/授权/地图入口已修 |
| P1-5 导航壳断层 | ✅ AED 地图 / 政府看板深色导航 |
| P1-6 硬编码中文 | ✅ 责任人页 / 登录 / 推送设置 / 引导 / 任务横幅 |
| P2-3 白字 on 琥珀/绿对比不足 | ✅ 已修（改深色字/加深底色） |
| P2-5 死代码 import + 首页急救 CTA | ✅ 已修 |
| P2-4 双 token 源统一 | ⏸ 有意保留（见 §4） |
| §5 完整 SkinProvider / 组件库 | ⏸ 有意保留（见 §4） |

---

## 1. 关键实现（P0-1 最危险的一条）

**根因**：`pages/aed/index` 是 tabBar 页，`uni.switchTab` **不支持 URL query**；急救页 `goAedFlow()` 只切页，AED 页无条件渲染「演习模式」横幅。

**修法**：
- 新增 `src/utils/aed-entry.ts`：**一次性模块级信箱**（`setAedEntryMode` / `consumeAedEntryMode`）。
  刻意不用 `uni.setStorageSync` —— 持久存储会让真实横幅在后续 tab 切换里**永久残留**（反向误导）。
- 急救页 `goAedFlow()` 写入 `real|drill` → AED 页 `onShow` 消费并清空。
- AED 页：`real` 渲染 `.aed-emergency-banner`（深红实底、🚨、白字）；`drill`/无上下文保持既有 `.aed-drill-banner`。
- 降级草图新增 `aed.sketchNotice`「示意位置，非精确坐标」，避免把模拟坐标当导航。

**接线守卫**（`src/__tests__/pages/aed-entry-wiring.test.ts`，6 例）从界面真实调用点验证两端：
点击 `.aed-action` ⇒ 信箱写入；AED 页挂载 ⇒ 横幅分流；消费一次后回默认。
**3 条突变全部精确 RED 并逐字节还原**：急救页不写上下文、AED 页不消费、真实横幅永不渲染。

---

## 2. 共享基础设施（避免子代理冲突，由主理人先落地）

| 文件 | 内容 |
|---|---|
| `src/utils/aed-entry.ts` | 跨页一次性上下文信箱（新增）+ 5 条单测 |
| `src/styles/variables.scss` | 新增 `--ds-*` 语义令牌（颜色对比度、间距、字号、圆角、阴影、触控），**旧变量全部保留** |
| `src/styles/animations.scss` | reduced-motion 补齐 `.decision-tag-dot` / `.sos-pulse*` / `.aed-pin-ring*` / `.mission-dot`；节拍数字/语音/振动**不**关闭 |
| `src/locales/{zh-CN,en-US}.ts` | additive key：`rescue.modeBadge/timer/finish/cpr.keyTextShort`、`aed.emergencyBanner/sketchNotice/custodianAlert.*`、`auth.login.*`、`pushSettings.*`、`onboarding.*`、`missionBanner.*`；`en ⊇ zh` 校验通过 |

---

## 3. ⚠️ P0-4 的文案变更（需产品确认）

评审指出「点击后 5 秒内系统自动：呼叫 120 / 召志愿者 / 派 AED」与实现不符：
- 120 是用户手动 `uni.makePhoneCall`；志愿者/AED 调度**没有对应逻辑**。
- 真实急救中这句话会让人误以为 120 已接通而停止自救。

已改为**可证事实 + 指令**：
- `rescue.decision.startSub.real`：`每一步都有指引 · 请同时拨打 120`
- `rescue.decision.autoLabel.real`：`启动后请立即：`
- `rescue.auto.call120/volunteers/aed`：`拨打 120` / `呼救附近志愿者` / `取用附近 AED`
- 英文同步。

**这是本批唯一的对外产品文案变更。** 若产品希望保留"系统自动"承诺，应先实现后端真实调度，而不是回退文案。

---

## 4. 有意保留 / 未实施

| 项 | 理由 |
|---|---|
| P2-4 双 token 源统一（`uni.scss` ↔ `variables.scss`） | 两套数值逐项重复，合并需构建期生成或一次性迁移；本轮用 `--ds-*` 覆盖新代码，旧解析不动，避免大范围回归。 |
| §5 完整 `SkinProvider` + 13 个组件重构 | 属组件库级重构；本轮按"先修安全/清晰"落地了令牌与关键样式，未做组件抽取。 |
| P2-1 全站"图标+文字+色"三通道 | 已落实在模式徽标、推送开关、AED 状态徽标；其余状态点未全面替换。 |
| P2-2 首屏动效收敛 | 全局 reduced-motion 已补齐；首页/任务卡脉冲未逐个降级。 |
| P3/其他页面 i18n | 仅评审点名的 5 个文件已抽 key；其余页面维持现状。 |
| 后端真实调度志愿者/AED | 不在本次范围（评审假设 5）。文案已改为不承诺该能力。 |

---

## 5. DO NOT CHANGE 复核（逐条确认未被改动）

以下均**未改**：`isDrill` 判定与 drill/real 语音首句、120 拨打行为（演习不拨、真实 `makePhoneCall`）、
启动前二次确认与 `if(!confirmed) return`、PIPL 同意/撤回、先取用后留痕、禁止"远程开锁"措辞（责任人页 hint 逐字保留）、
民法典 184 条、SOS 埋点不记录精确位置、`task/accept` 非幂等语义、政府看板空数据不显示 0、地图底图白名单/GCJ-02、
急救中不提供语言切换入口、审计 payload 恒 zh-CN、队长不自授/重置密码需登录。

---

## 6. 验证

| 项 | 结果 |
|---|---|
| 前端全量 | **66 files / 563 passed**（基线 64/552 + 2 个新测试文件） |
| 前端乱序 | seed 1337 / 42 一致 66/563 |
| 后端全量 | **67 files / 822 passed**（未改后端） |
| 后端乱序 | seed 1337 一致 67/822 |
| 类型检查 | 两端 `vue-tsc` / `tsc --noEmit` 均 0 error |
| P0-1 接线突变 | 3/3 精确 RED，逐字节还原 |
| 裸 CJK 源码守卫 | `rescue/index.vue`、`aed/index.vue` 通过 |

> 附注：一次全量后端运行出现 `anon-rate-limit` 404 单例失败；单跑与重跑均通过。
> 属本仓库已记录的 macOS 端口串扰 flake（该测试文件头注释即为此而写），与本批改动无关。
