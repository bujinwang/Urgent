/**
 * 基准语言（`zh-CN`）—— **所有其它语言必须 ⊇ 本文件的键集**。
 *
 * 纪律（改动前必读 `deliverables/software-company/i18n-emergency-flow-design.md` §3.3）：
 * 1. **键名只描述语义，不含语言**：✅ `rescue.confirm.body` ❌ `rescue.confirm.body.zh`
 * 2. **同义复用优先**：`common.*` 里有就不新造（KPI 是覆盖率，不是键数）
 * 3. **插值用具名占位**：`{n}` / `{seconds}`，不用位置参数
 * 4. **不允许把整句话拼起来**（`t('a') + name + t('b')`）—— 语序因语言而异，必须整句 + 插值
 *
 * ⚠️ 本文件是**基准**：漏了键不会"回落"，而是**两侧都缺 ⇒ 直接渲染裸 key**。
 * 防它的不是 `fallbackLocale`（那只管 en 缺、zh 有），而是
 * `src/__tests__/i18n.test.ts` 里的**静态扫描**（扫描代码里用到的每个键）。
 */
export default {
  common: {
    confirm: '确认',
    cancel: '取消',
    ok: '好的',
    retry: '重试',
    loading: '加载中…',
    networkError: '网络异常，请稍后重试',
    /** P0-1 收尾：写操作被服务端拒绝（403）时的可见反馈（此前静默/假成功）。 */
    noPermission: '无权执行此操作',
    /** P0-1 收尾：写操作失败但非权限问题的通用可见反馈。 */
    actionFailed: '操作失败，请稍后重试',
    /** 语言名（用于切换入口；**各语言下都写自己的名字**，便于用户辨认）。 */
    languageZh: '简体中文',
    languageEn: 'English',
  },

  /**
   * P0-2：救援任务「**仅参与者可见**」类端点被 403 时的**权限说明**。
   *
   * ⚠️ 403 在这些端点上是**正常的权限状态，不是故障**：非该任务参与者调用
   * `media` / `live` 会被服务端**按设计**拒绝。因此文案必须说清"**谁能做**"，
   * 不能笼统说"操作失败"（否则用户会反复重试一个注定被拒的操作）。
   * 对应调用点：`pages/rescue/task-detail.vue`。
   */
  permission: {
    taskParticipant: {
      /** 读现场动态（`GET .../media`）被 403 ⇒ 空态文案。 */
      readMedia: '仅参与该任务的志愿者可查看现场更新',
      /** 发现场更新（`POST .../media`）被 403 ⇒ toast 文案。 */
      writeMedia: '仅参与该任务的志愿者可发布现场更新',
      /** 开/关直播（`POST /live/:taskId/start`、`POST /live/end/:id`）被 403 ⇒ toast 文案。 */
      live: '仅参与该任务的志愿者可开启或结束直播',
      /**
       * P0-2 追加（经确认后新增的产品入口）：非参与者在详情页的「**接受任务**」入口。
       *
       * ⚠️ 只能由**显式点击**触发 —— 后端 `/task/accept` **非幂等**（每调用一次
       * `volunteers_responded + 1`），自动调用会静默污染计数。
       */
      accept: {
        hint: '你尚未参与该任务 —— 接受后即可查看并发布现场更新',
        cta: '接受任务',
        ok: '已接受任务',
        failed: '接单失败，请重试',
      },
    },
  },

  /**
   * 语音文本与计数词。
   *
   * `cprNumbers` 是**数组**：`wordForCpr(n)` 按索引取词，`n > 10` 时回落 `String(n)`。
   * ⚠️ 之所以把计数词放进 i18n（而不是在 `rescue/index.vue` 里写死两份数组）：
   * 这样"漏译"会被 key 完整性测试**自动覆盖**，不必为语音单独维护一套覆盖率检查。
   */
  voice: {
    cprNumbers: ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'],
    /**
     * 人工呼吸计数的**起手念法**（逐位念"一零零一"）。
     * `startBreathCount()` 第一声用它，随后 `String(1000 + n)` 直接交给 TTS 念数字。
     */
    breathStart: '一零零一',
  },

  /**
   * `pages/rescue/index.vue`（SOS 急救主链路，F2 最高优先落点）。
   *
   * ⚠️ 本域内**含 HTML** 的值（`step1.detail.*` / `cpr.keyDetail` / `aed.detail2` /
   * `loop.detail`）是给 `v-html` 用的：`<strong>` 的强调落到句中不同位置，
   * 因此**必须整句一个 key**（若拆成前后缀拼装，英文语序会被破坏，违反 §3.3 第 4 条）。
   */
  rescue: {
    title: '紧急救护',
    banner: {
      title: '演习模式',
      sub: '本次为流程演练，不会真实拨打 120',
      /** CPR 阶段顶部的紧凑横幅。 */
      compact: '演习 · 不会拨打 120',
    },

    /** 真实/演习模式徽标（P0-2：每步卡常驻，文字 + 形状 + 色三通道，不只靠颜色）。 */
    modeBadge: {
      real: '真实急救',
      drill: '演习演练',
    },

    /** 步骤计时器数字（P1-3：进度条之外的秒数）。`{n}` 由组件插值。 */
    timer: {
      seconds: '{n} 秒',
    },

    /** 流程收尾屏（P0-3：120 接手后的显式结束，不再只能按返回键静默退出）。 */
    finish: {
      /** CPR 阶段常驻入口：急救员已到场接手。 */
      takeover: '120 已接手',
      title: '120 急救员已接手',
      sub: '请将现场交给急救员，并听从其指示',
      end: '结束本次指引',
      support: '你的协助已记录 · 善意救助受《民法典》184 条保护',
      drillTitle: '演习完成',
    },

    /** === 阶段1：决策 === */
    decision: {
      tag: { drill: '演习 · 熟悉 CPR 流程', real: 'EMERGENCY · 黄金 4 分钟' },
      main: '患者倒地无反应？',
      sub: '深呼吸 · 您不会孤军奋战',
      start: { drill: '开始 CPR 演习', real: '立即启动 CPR' },
      // ⚠️ P0-4（2026-12-02）：原「全自动呼叫 120 + 调度 AED 小队」「点击后 5 秒内系统自动」
      //    与实现不符（120 需用户手动拨打，未实现自动调度）。真实急救中这句会让人
      //    误以为 120 已接通而停止自救 ⇒ 改为**可证事实 + 指令**。
      startSub: { drill: '熟悉全流程 · 模拟调度 AED 小队', real: '每一步都有指引 · 请同时拨打 120' },
      autoLabel: { drill: '演习模式 · 以下操作仅为模拟：', real: '启动后请立即：' },
      other: '其他紧急情况',
      legalSave: '🛡 善意救助免责',
      legalLaw: '《民法典》184 条',
    },

    /** 决策页"启动后请立即"三格（P0-4：真实态改为**指令**，不再声称系统自动执行）。 */
    auto: {
      call120: '拨打 120',
      call120Drill: '模拟呼叫 120',
      volunteers: '呼救附近志愿者',
      volunteersDrill: '模拟召志愿者',
      aed: '取用附近 AED',
      aedDrill: '模拟派 AED',
    },

    /** 顶部 5 个步骤胶囊下的标签（顺序 = 步骤 1..5）。 */
    steps: {
      labels: ['呼救', '判断', '呼吸', '按压', '人工呼吸'],
    },

    /** 决策页"其他紧急情况"入口（`type` 与路由参数一致）。 */
    guides: {
      heimlich: { title: '异物窒息', desc: '海姆立克法' },
      bleeding: { title: '大出血', desc: '压迫止血包扎' },
      fracture: { title: '骨折外伤', desc: '原位固定防二次损伤' },
      transport: { title: '伤员搬运', desc: '脊柱损伤搬运技巧' },
      psychological: { title: '紧急心理干预', desc: '安抚情绪转移注意力' },
    },

    /** CPR 阶段顶栏标题。 */
    stepTitle: {
      s1: '第 1 步 · 呼救',
      s2: '第 2 步 · 判断意识',
      s3: '第 3 步 · 判断呼吸',
      s4: '第 4 步 · 胸外按压',
      s5: '第 5 步 · 人工呼吸',
      aed: 'AED 介入',
      loop: '循环 · 持续救护',
      ongoing: 'CPR 进行中',
    },

    step1: {
      // ⚠️ P0-4 延伸（2026-12-02 视觉验证）：真实态步骤 1 原把「120 已自动呼叫 / 位置已发送 /
      //    8 名志愿者已通知 / 小队已分工响应」渲染成绿色 done —— 实现里既不会自动拨号、
      //    也不会发送位置（SOS 埋点物理无经纬度），更没有调度。真实急救中会让人停止自救。
      //    ⇒ 真实态改为**指令**，且模板不再打勾（见 rescue/index.vue 的 done 条件）。
      action: { drill: '演习 · 系统模拟调度中', real: '请立即拨打 120 · 准备按压' },
      quote: '"现场清空，准备按压！"',
      taskCall: { drill: '【演习】模拟拨打 120', real: '立即拨打 120' },
      taskCallSubDrill: '（本次不会真实呼叫）',
      taskCallSubReal: '本应用不会自动拨号，也不会发送位置',
      taskVolunteers: { drill: '【演习】模拟通知 5km 内志愿者', real: '呼救周围人群协助' },
      taskVolunteersSub: '请让旁人接力按压、帮忙取 AED',
      taskTeam: { drill: '【演习】3 名志愿者角色已模拟分配', real: '现场分工：按压 / 取 AED / 记录' },
      taskTeamSub: '主动指派周围人，不要等待自动调度',
      taskHelper: '点这里 · 让现场路人扫码协助',
      /** `v-html`：整句含 `<strong>`，不可拆分拼装。 */
      detail: {
        drill: '<strong style="color:#FF8B5B;">本次为演习，不会真实调度资源</strong>——请跟着语音指令熟悉完整 CPR 流程。<br>放下手机，跟着语音指引准备开始按压。',
        real: '<strong style="color:#FF8B5B;">本应用不会自动调度</strong>——若附近有 AED，请叫旁人取来；您保持按压，跟着语音指引。',
      },
      start: '已喊人 · 立即开始',
    },

    step2: {
      action: '判断意识 · 5 秒',
      quote: '"喂！你怎么啦？"',
      detail: '拍打患者两侧肩膀，在耳边大声呼喊。观察是否有反应。',
      pause: '有反应 · 暂停',
    },

    step3: {
      action: '判断呼吸 · 默数 7 秒',
      detail: '把脸贴近患者口鼻，同时看胸口起伏、听呼吸。',
      pause: '有正常呼吸 · 暂停',
    },

    /** 步骤4：胸外按压。 */
    cpr: {
      totalLabel: '总坚持',
      roundLabel: '本组',
      roundsLabel: '完成组数',
      /** 节拍器主数字：**未开始**时显示的字样（开始后显示 `0`..`30` 数字，不翻译）。 */
      pressNumIdle: '准备',
      /**
       * 节拍器副标签的三档状态（`pressLabelState` 驱动）。
       * ⚠️ 代码里是**动态拼 key**（`rescue.cpr.pressLabel.${state}`），静态扫描器抓不到
       * ⇒ `rescue-i18n.test.ts` 里**显式枚举**这三个 key 断言可解析。
       */
      pressLabel: {
        idle: '点圆圈可重置',
        hint: '跟屏幕数字按压',
        reset: '已重置',
      },
      keyNum: '按压要点',
      keyText: '双掌交叠 · 胸骨中下段 · 下压 5-6cm',
      /** 短句常驻（P1-2：英文长句会把按压区挤出首屏，首屏只放短句）。 */
      keyTextShort: '胸骨中下段 · 下压 5-6cm',
      /** `v-html`：整句含 `<strong>`。 */
      keyDetail: '手臂保持<strong style="color:#FF8B5B;">伸直</strong>，借上半身重量。',
      callHelper: '叫人协助',
      aedReady: 'AED 连好了',
      media: '拍照/录像 · 发送现场情况给 120',
    },

    /** AED 阶段三档（0 分析 / 1 建议电击 / 2 电击完成）。 */
    aed: {
      label0: 'AED 分析中 · 停止按压',
      label1: 'AED 建议电击 · 再次离开',
      label2: '电击完成 · 立即恢复按压',
      quote0: '所有人离开患者！',
      quote1: '"离开！按下电击键！"',
      quote2: '"立即按压！"',
      /** `v-html`：含 `<strong>`。仅 phase 2 有内容，其余为空串（由代码控制，非翻译）。 */
      detail2: '电击已完成。<strong style="color:#FF8B5B;">不要等待心跳</strong>，立即从 1 开始重新按压 30 次。',
      cancel: '取消 · 继续按压',
    },

    /** 步骤5：人工呼吸。 */
    vent: {
      actionLabel: '人工呼吸 · {round} / 2',
      round1: '第 1 次',
      round2: '第 2 次',
      s1: { title: '仰头抬下巴', sub: '让气道打开' },
      s2: { title: '检查口腔', sub: '清除可见异物' },
      s3: { title: '捏住鼻子', sub: '嘴包嘴密封' },
      s4: { title: '吹一口气', sub: '看到胸部鼓起即可' },
    },

    loop: {
      actionLabel: '完成 {rounds} 个 CPR 循环',
      quote: '继续 30 按压 + 2 人工呼吸',
      /** `v-html`：含 `<strong>`。 */
      detail: '持续循环到 120 急救员到达。<strong style="color:#FF8B5B;">不要停下！</strong>',
      start: '立即开始下一组',
    },

    /** 确认弹层（BottomSheet）。 */
    confirm: {
      title: { drill: '⚠️ 演习模式 · 免责确认', real: '⚠️ 责任与义务确认' },
      drillTitle: '本次为演习，不会真实拨打 120',
      drillDesc: '请放心按照语音指引完成全流程练习',
      body: {
        drill: '您即将进入 CPR 心肺复苏流程演习。系统将模拟呼叫 120、通知附近志愿者等操作，帮助您熟悉真实急救场景下的每一步。',
        real: '您即将启动真实紧急救援流程。请确认已拨打或正在拨打 120。本应用不会自动拨号、不会自动调度志愿者，也不会上传精确位置；仅记录本次触发的时间与账号用于反滥用。',
      },
      check: {
        drill: '我已理解这是演习模式，不会真实拨打 120',
        real: '我已阅读并理解《善意救助免责声明》',
      },
      /** 勾选项文案的**固定后缀**（与两种 check 文案拼接，故独立成 key）。 */
      lawSuffix: '（《民法典》第 184 条）',
      start: { drill: '开始 CPR 演习', real: '确认启动 CPR' },
    },

    /** `uni.showToast` 文案（含 `abort()` 的中断提示）。 */
    toast: {
      drillCall: '演习模式 · 不会真实呼叫 120',
      calling: '正在呼叫 120...',
      drillPaused: '演习暂停',
      paused: '已暂停',
      /** `{state}` = 暂停档，`{reason}` = 中断原因；**整句一个 key**（分隔符随语言变化）。 */
      abortedWithReason: '{state}：{reason}',
      reason: {
        responded: '有反应',
        breathing: '有正常呼吸',
      },
    },

    /**
     * 语音**整句**（设计 §10.2 收口：P0-2 只本地化了计数词，整句仍是中文）。
     * ⚠️ 这是**朗读文本**：标点习惯与屏幕文案不同 —— zh 用「。」断句，en 用自然停顿。
     */
    voice: {
      step1Drill: '演习模式。系统已模拟调度。现场清空，准备按压。',
      step1: '请立即拨打 120。现场清空，准备按压。',
      step2: '拍打患者两侧肩膀，在耳边大声呼喊。观察是否有反应。',
      aed0: '所有人离开患者。AED 正在分析心率。',
      aed1: '离开。按下电击键。',
      step5: '仰头抬下巴，让气道打开。检查口腔，清除可见异物。捏住鼻子，嘴包嘴密封，吹一口气。',
      loop: '继续三十次按压，加两次人工呼吸。不要停下。',
    },
  },

  /**
   * `pages/guide/index.vue` —— 急救知识**分步指引详情页**（独立页面）。
   *
   * ⚠️ 与 `rescue.guides.*` 的区别（勿混用）：
   * `rescue.guides` 是决策页上跳转过来的**入口卡片**（只有 `title` / `desc`）；
   * 本域是**指引页自身**的完整内容（标题 + 逐步 `title`/`detail` + 注意事项），
   * 且多一个 `seizure`（癫痫急救）。二者语义相近但**职责不同**，故各自独立成域。
   *
   * ⚠️ `guides.<type>.steps` 是**索引键对象**（`s1`..`sN`），**不是"对象数组"**：
   * §3.3 不变量要求叶值 = 非空字符串 / 非空字符串数组。写成对象数组会**同时丢掉两层守卫**：
   * ① 类型层（`en-US: MessageSchema`）看不到数组**长度** ⇒ en 少一项不报错；
   * ② `i18n.test.ts` 的 `en ⊇ zh` 键完整性把整个数组当**一个叶** ⇒ 看不到内部逐项。
   * 页面侧用 `computed` 把 `s1`..`sN` **组装成有序数组**再渲染（照 P0-3 `ventSteps` 模式）。
   */
  guide: {
    /** 步骤徽标：`第 {n} 步`。 */
    stepTag: '第 {n} 步',
    navPrev: '← 上一步',
    navNext: '下一步 →',
    navDone: '✓ 完成',
    /** 注意事项折叠开关。 */
    warnToggle: '⚠️ 注意事项',
    call: '呼叫 120',
    legal: '🛡 善意救助免责 · 《民法典》184 条',
    /** `uni.showToast`：演示模式呼叫提示。 */
    toastCalling: '演示模式：正在呼叫 120...',
    /**
     * 语音**整句**：当前步骤的 `title` + `detail` 合成一句朗读。
     * ⚠️ 必须**整句一个 key + 具名插值**（§3.3 第 4 条）：连接符随语言变化
     * （zh 用「，」，en 用 `, `），**禁止**在代码里 `title + '，' + detail` 拼装。
     */
    voice: {
      step: '{title}，{detail}',
    },
    /** 6 类急救场景的完整指引（`type` 与路由参数一致）。 */
    guides: {
      bleeding: {
        title: '大出血',
        steps: {
          s1: { title: '直接压迫止血', detail: '用干净纱布或毛巾用力按压伤口' },
          s2: { title: '抬高受伤部位', detail: '将出血部位抬高至心脏水平以上' },
          s3: { title: '加压包扎固定', detail: '用绷带紧紧缠绕，但不要过紧' },
          s4: { title: '勿移除浸透敷料', detail: '在上面叠加新的，不要揭开旧的' },
          s5: { title: '止血带（最后手段）', detail: '扎在伤口近心端 5-7cm 处，记录时间' },
        },
        warnings: ['戴手套或塑料袋隔离，勿直接接触血液', '异物刺入体内不要拔除，周围垫高固定', '密切观察面色呼吸，休克迹象告知 120'],
      },
      heimlich: {
        title: '异物窒息',
        steps: {
          s1: { title: '确认窒息', detail: '患者无法说话、双手抓喉、面色发紫' },
          s2: { title: '站到背后环抱', detail: '一只手握拳，置于肚脐上方两指处' },
          s3: { title: '向上冲击腹部', detail: '另一只手抓拳，快速向内向上冲击 ×5 次' },
          s4: { title: '检查口腔', detail: '每次冲击后查看口腔，有异物则取出' },
          s5: { title: '交替循环', detail: '5 次冲击 + 检查口腔，重复至异物排出' },
          s6: { title: '失去意识 → CPR', detail: '平放患者，立即胸外按压并呼叫 120' },
        },
        warnings: ['孕妇/肥胖者改为胸部冲击（握拳置胸骨中段）', '婴儿：5 次拍背 + 5 次压胸交替', '能咳嗽的患者鼓励继续咳，不要干预'],
      },
      fracture: {
        title: '骨折外伤',
        steps: {
          s1: { title: '不要移动患者', detail: '除非现场有立即危险，保持原位不动' },
          s2: { title: '夹板固定', detail: '用木板/杂志固定骨折处上下两个关节' },
          s3: { title: '垫软物缓冲', detail: '夹板与身体间用衣物垫好，避免压迫' },
          s4: { title: '悬吊固定上肢', detail: '手臂骨折用三角巾做悬吊，保持水平' },
          s5: { title: '冷敷消肿', detail: '冰袋敷伤处周围，每次 15-20 分钟' },
        },
        warnings: ['疑似脊柱损伤：严禁移动！保持头颈躯干直线', '开放性骨折：不要试图推回骨头', '不要给患者进食饮水（可能需急诊手术）'],
      },
      transport: {
        title: '伤员搬运',
        steps: {
          s1: { title: '评估现场安全', detail: '确保自身安全后再接近，仅必要时移动' },
          s2: { title: '固定头颈', detail: '一人双手夹住耳朵，保持头颈躯干直线' },
          s3: { title: '多人同步翻身', detail: '一人喊口令，所有人整体轴向翻动' },
          s4: { title: '硬板转移', detail: '用门板/桌面贴紧一侧，轴向滚到板上' },
          s5: { title: '全身固定', detail: '绷带固定额头→胸部→骨盆→大腿→小腿' },
        },
        warnings: ['脊柱损伤绝对禁止：扶起、抱起、抬头抬脚', '搬运途中保持平稳避免颠簸', '密切观察呼吸意识，随时准备 CPR'],
      },
      psychological: {
        title: '紧急心理干预',
        steps: {
          s1: { title: '确保安全', detail: '带离危险环境，保障基本需求（水、保暖）' },
          s2: { title: '温柔接触', detail: '平静语调，自报身份，蹲下同高度' },
          s3: { title: '倾听不打断', detail: '允许所有情绪，不说"别哭""坚强点"' },
          s4: { title: '提供确定信息', detail: '告知现状/谁在帮忙/接下来如何' },
          s5: { title: '转移注意力', detail: '深呼吸 → 握拳放松 → 说出 3 样看到的东西' },
        },
        warnings: ['不要强迫回忆创伤细节', '不做无法兑现的承诺', '出现严重精神症状时保护自身安全并求助'],
      },
      seizure: {
        title: '癫痫急救',
        steps: {
          s1: { title: '保持冷静计时', detail: '记录发作开始时间。超过 5 分钟呼叫 120' },
          s2: { title: '清除危险物', detail: '移开尖锐硬物，头部下方垫软物' },
          s3: { title: '不要按住患者', detail: '不压四肢不阻止抽搐，不往嘴里塞东西' },
          s4: { title: '侧卧位恢复', detail: '抽搐停止后转侧卧位，便于排出分泌物' },
          s5: { title: '守在旁边', detail: '发作后可能意识模糊，温和安抚告知' },
        },
        warnings: ['绝对不要往嘴里塞任何东西', '不要强行喂水喂药', '超过 5 分钟/连续发作/水中/孕妇/首次 → 120'],
      },
    },
  },

  /**
   * `pages/aed/index.vue` —— **独立 AED 探索地图页**（演习横幅 / 探索进度 / 附近雷达 / 快速预览）。
   *
   * ⚠️ 与 `rescue.aed.*` 的区别（勿混用）：`rescue.aed` 是 SOS 流程内**内联的 AED 阶段**
   * （分析 / 建议电击 / 电击完成三档提示）；本域是**独立的 AED 地图页**，二者无关。
   */
  aed: {
    /** 顶部演习横幅。 */
    drillBanner: '演习模式 · 探索 AED 随时可取',
    /** 从**真实急救**进入地图时的横幅（P0-1：绝不能显示"演习"）。 */
    emergencyBanner: '真实急救 · 取用 AED 后尽快返回按压',
    /** 降级草图的位置精度声明（P0-1 连带：草图坐标是模拟值，不能让人当精确导航）。 */
    sketchNotice: '示意位置，非精确坐标',
    home: '首页',
    /** 探索者身份行 `{tier} 探索者` 的固定后缀。 */
    explorerTier: '探索者',
    /**
     * 等级名（与 `user.profile.tier` 取值一致）。
     * ⚠️ 本页自渲染等级，**不复用** `userStore.tierLabel`（后者只返回中文，会让英文界面出现中文）；
     * 未在表内的 tier 渲染空串（与原 `tierLabel` 的 `|| ''` 行为一致）。
     */
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
    /** 探索进度：`{discovered} / {total} 台已发现`（整句一个 key，禁止拼装）。 */
    progress: '{discovered} / {total} 台已发现',
    /** 地图浮标：`{count} 台 AED 在附近`。 */
    nearby: '{count} 台 AED 在附近',
    radarTitle: '🔭 附近雷达',
    /** 真地图加载占位（无 Key / SDK 失败时不显示，直接回落草图，PRD D3）。 */
    mapLoading: '地图加载中…',
    /** AED 状态标签（status：available / in_use / maintenance —— 三值必须有确定输出，见 `utils/map/status.ts`）。 */
    status: { available: '可用', inUse: '使用中', maintenance: '维护中' },
    viewDetail: '查看详情',
    checkIn: '📸 打卡',
    /** 地点标签：`indoor` 为 false 时显示。 */
    outdoor: '户外',

    /**
     * `pages/aed/detail.vue` —— AED **设备详情页**（与地图页 `pages/aed/index.vue` 同域不同页）。
     *
     * ⚠️ 后端返回的**展示数据**（`aed.name` / `address` / `model` / `findingInstructions` /
     * 打卡记录 `ci.userName` / `ci.comment` / 责任人 `custodian.*`）**不在本期范围**，
     * 见设计 §13 D6 / §13.1。本域只覆盖**前端静态文案**。
     * ⚠️ 写进后端的**审计 payload**（取用 `notes` / 打卡 `comment`）刻意**不在**本域，
     * 见 `src/constants/audit-notes.ts`（设计 §13 D3）。
     */
    detail: {
      /** `indoor` 为 false 时的地点标签。 */
      outdoor: '户外',
      nav: '导航前往',
      checkin: '打卡验证',
      retake: '重拍',
      checkinFormTitle: '📋 填写打卡信息',
      checkinPhotoTitle: '📸 正在拍照…',
      statusOk: '✅ 设备完好',
      statusIssue: '⚠️ 有问题',
      tipLabel: '💡 找设备提示（帮助其他人快速定位）',
      tipPlaceholder: '例如：从南门进，保安亭左侧绿色箱子…',
      submit: '提交打卡',
      howToFind: '🔍 如何找到',
      deviceInfo: '🔬 设备信息',
      /** 设备信息网格的字段名。 */
      label: {
        model: '型号',
        serial: '编号',
        batteryExpiry: '电池有效期',
        electrodeExpiry: '电极片有效期',
        lastMaintenance: '最近维护',
        lastCheck: '最近打卡',
      },
      /** 责任人卡片（含前端自写兜底文案，见设计 §13 D4）。 */
      custodian: {
        title: '👤 设备责任人',
        /** 头像占位字符（无 custodian 快照时）。 */
        avatarFallback: '侠',
        nameFallback: '平台登记责任人',
        roleFallback: '联系方式经确认授权后可见',
        notify: '📞 通知责任人',
      },
      /** 责任人联动状态卡。 */
      link: {
        title: '📣 责任人联动',
        pickup: '登记取用（先取用后留痕）',
        statusLabel: '状态',
        countdownLabel: '倒计时',
        confirmPickup: '确认取用',
        withdraw: '撤回信息共享',
        note: '「确认授权」仅表示责任人已知晓并同意取用，不会远程改变设备状态。',
        noCustodian: '该设备暂无责任人，可直接取用并留痕。',
      },
      /** 打卡时间线（`{n}` = 记录条数）。 */
      timeline: {
        title: '📋 打卡记录（{n}）',
        ok: '✅ 完好',
        issue: '⚠️ 有问题',
        emptyTitle: '📋 打卡记录',
      },
      empty: {
        title: '尚无打卡记录',
        sub: '成为第一个打卡验证的急救侠！',
      },
      /** 顶部状态徽标（`statusLabel`）。 */
      status: {
        maintenance: '🔧 维护中',
        verified: '✅ 已验证',
        discovered: '📍 已发现',
        available: '⚡ 可用',
      },
      /** 责任人联动**状态文本**（`caStatusText`，与 store `status` 取值对应）。 */
      ca: {
        sent: '已通知责任人，等待确认授权',
        pending: '正在通知责任人…',
        unreachable: '未能触达责任人（待其主动确认）',
        acknowledged: '责任人已确认授权，请取用 AED',
        rejected: '责任人已拒绝，可直接取用并留痕',
        expired: '责任人未在时限内响应，可直接取用并留痕',
        timeout: '已超时',
      },
      /** PIPL 信息共享同意弹窗（`uni.showModal` 的 title/content/confirmText）。 */
      consent: {
        title: '信息共享同意',
        content: '为帮助现场急救联络，将把你的姓名与位置共享给该 AED 责任人。你可随时在求助详情中撤回。是否同意？',
        confirm: '同意',
      },
      /** 设备未找到页。 */
      notFound: {
        title: '设备未找到',
        sub: '该 AED 设备可能已被移除或链接无效',
        back: '返回 AED 地图',
      },
      /** `uni.showToast` 文案。 */
      toast: {
        cameraDenied: '相机权限未开启',
        checkinOk: '✅ 打卡成功 +30⭐',
        checkinIssue: '⚠️ 已上报问题 +15⭐',
        consentCancelled: '已取消，可直接取用 AED',
        notified: '已通知责任人',
        consentRequired: '需先同意信息共享',
        /**
         * D1（设计 §13）：**后端** `res.message` 为空或非 zh-CN 时的本地化通用兜底。
         * ⚠️ 后端 message 恒为中文（`未登录` / `请求过于频繁`…），en-US 下必须走本文案。
         */
        notifyFailed: '通知失败',
        pickupOk: '已登记取用，请尽快取用设备',
        pickupFailed: '取用登记失败，请直接取用设备',
        withdrawOk: '已撤回信息共享',
        withdrawFailed: '撤回失败',
      },
    },

    /**
     * `pages/aed/custodian-alert.vue` —— 责任人收到求助后的授权页（P1-6：原全页硬编码中文）。
     *
     * ⚠️ `hint` 是**安全承诺载体**（"不会远程改变设备状态"）：抽 key 时逐字搬运，**不得改语义**。
     */
    custodianAlert: {
      title: 'AED 求助',
      loading: '加载中…',
      requester: '求助人',
      requesterFallback: '急救者',
      device: '设备',
      status: '状态',
      remaining: '剩余',
      deny: '拒绝',
      authorize: '确认授权',
      hint: '「确认授权」表示你已知晓并同意对方取用该 AED，便于现场联络，不会远程改变设备状态。',
      inboxTitle: '我的待处理求助',
      inboxEmpty: '暂无待处理求助',
      loadFailed: '加载失败或无权查看该求助',
      timeout: '已超时',
      resultAcknowledged: '已确认授权，请对方取用 AED',
      resultRejected: '你已拒绝本次求助，建议对方现场取用并留痕',
      resultExpired: '已超时，建议对方现场取用并留痕',
      statusAcknowledged: '已确认授权',
      statusRejected: '已拒绝',
      statusExpired: '已超时',
      statusSent: '已通知',
      statusUnreachable: '待确认',
      statusPending: '待处理',
      toastAuthorized: '已确认授权',
      toastDenied: '已拒绝',
      toastAlreadyResponded: '该求助已被他人确认',
      toastForbidden: '无权限操作该求助',
      toastFailed: '操作失败',
    },
  },

  /**
   * `pages/drill/index.vue` —— 急救演习列表页（即将开始 / 已完成 / 训练记录）。
   *
   * ⚠️ 后端 / 用户数据（演习 `title` / `description` / `location` / `organizerName`、
   * 训练记录 `notes`、组织者名）**不在本期范围**，见设计 §13 D6 / §13.1。
   * 本域只覆盖前端静态文案 + 前端自写的表单默认值（D5）。
   */
  drill: {
    title: '急救演习',
    /** 顶部分类页签。 */
    tab: { upcoming: '即将开始', completed: '已完成', records: '训练记录' },
    join: '🤝 报名',
    complete: '✅ 完成演习',
    /** 演习状态标签（`statusLabel`，与 `d.status` 取值对应）。 */
    status: { upcoming: '即将开始', completed: '已完成' },
    /** 场景标签（`scenarioLabel`，与 `d.scenario` 取值对应）。 */
    scenario: {
      cpr: 'CPR 心肺复苏',
      aed: 'AED 使用',
      trauma: '创伤急救',
      choking: '异物窒息',
      mass: '群体伤',
    },
    /** 人数：`{current}/{max} 人`（整句一个 key，禁止拼装）。 */
    participants: '{current}/{max} 人',
    /** 积分奖励：`🎁 +{points} 分`。 */
    pointsReward: '🎁 +{points} 分',
    /** 训练记录卡片的状态标签。 */
    recordTrained: '已训练',
    /** 训练记录组织者行：`组织者: {name}`（`{name}` 为后端数据）。 */
    organizerLine: '组织者: {name}',
    /** 空列表文案。 */
    empty: { completed: '暂无已完成演习', upcoming: '暂无演习', records: '暂无训练记录' },
    /** 发起演习弹窗（D5：`defaultLocation` 是前端默认输入值，为过裸 CJK 守卫而抽 key）。 */
    form: {
      title: '发起演习',
      label: {
        title: '标题',
        description: '描述',
        scenario: '场景',
        date: '日期',
        location: '地点',
        maxParticipants: '人数上限',
      },
      defaultLocation: '深圳湾公园',
      submit: '发起',
    },
    /** `uni.showToast` 文案。 */
    toast: { joined: '已报名', pointsAwarded: '积分已发放', alreadyCompleted: '该演习已完成', created: '已创建' },
  },

  /**
   * tabBar 4 个 tab 的文字（`uni.setTabBarItem`）。
   *
   * ⚠️ **值必须与 `pages.json` 的 `tabBar.list[].text` 逐字一致**（zh 侧）：
   * `pages.json` 是静态声明、**不在 Vue 响应式树内** ⇒ 语言切换时它**不会**自动更新，
   * 必须由 `src/utils/tabbar-locale.ts` 显式调 `uni.setTabBarItem` 同步。
   * 键名固定 4 个（顺序 / pagePath 见 `TABBAR_ITEMS`），与 `tabBar.list` 一一对应。
   */
  tabbar: {
    home: '首页',
    /** 专有名词，两种语言都不翻译。 */
    aed: 'AED',
    learn: '学习',
    mine: '我的',
  },

  /**
   * 原生导航栏标题（`uni.setNavigationBarTitle`）—— 只收录**文案已本地化**的页面。
   *
   * ⚠️ 值必须与 `pages.json` 里对应页的 `style.navigationBarTitleText` **逐字一致**，
   * 否则切回中文时标题会"变样"（该对齐关系由 `src/__tests__/nav-title-locale.test.ts` 守护）。
   * ⚠️ `rescue` / `guide` / `aed/detail` 是 `navigationStyle: 'custom'`（自绘导航栏、
   * 无原生标题栏）⇒ **不在此组**。
   */
  nav: {
    aedIndex: '附近 AED',
    drill: '急救演习',
    mine: '我的徽章',
    hours: '我的服务时长',
    serviceCert: '我的服务证明',
    video: '视频号',
    animals: '动物档案',
    wildlife: '动物救援',
    mobilize: '救援动员',
    community: '社区',
    records: '救援记录',
    volunteer: '排行榜',
    coachIndex: '急救教练',
    coachDetail: '教练详情',
    newsIndex: '救援动态',
    orgDashboard: '机构管理',
    govLogin: '政府登录',
    govDashboard: '政府数据监管看板',
    changePwd: '修改密码',
    learn: '学习训练',
    taskDetail: '任务详情',
    aedManage: '我的 AED',
    interests: '兴趣方向',
    atlas: '急救图谱',
    caseDetail: '案例详情',
    certUpload: '登记证书',
    trail: '徒友社区',
  },

  /**
   * `pages/cert/index.vue` —— 「我的」页（tabBar 第 4 项）。
   *
   * ⚠️ 语言切换入口放在本域（PRD §8 / 设计 §3.2 第 3 条）：**不得进 SOS 主流程**。
   * ⚠️ `tierLabel` 现由本域 `mine.tier.*` 驱动且**必须在 `computed` 内调 `t()`** ——
   * 模块级字面量映射只求值一次 ⇒ 语言冻结（设计 §11.1）。
   */
  mine: {
    /** 顶部资料统计三格（`label` 为固定后缀）。 */
    statRescues: '参与救援',
    statPoints: '积分',
    statCerts: '认证',
    /** 证书卡：`{tier} 急救侠`（整句 + 具名插值，禁止代码拼接）。 */
    certTier: '{tier} 急救侠',
    certFallbackName: '急救认证',
    issuer: '急救侠平台认证',
    certsHeld: '持有证书',
    /**
     * 计数单位：`{n} 项`（证书数，两处复用）/ `{n} 次`（救援数、打卡数）。
     * 抽成整体而非「数字 + 单位」拼接（§3.3 第 4 条）。
     */
    certCountValue: '{n} 项',
    countTimes: '{n} 次',
    level: '等级',
    /** 无认证时的证书卡。 */
    newcomer: '新人',
    noCert: '暂无认证',
    noCertHint: '完成培训即可获得认证',
    /** 电子证书 QR 卡。 */
    qrTitle: '电子证书验证',
    qrDesc: '扫码可在线验证证书真伪及志愿者资质',
    /** 功能入口网格（`actions.*` = 标题，`*Sub` = 副标题）。 */
    actions: {
      certs: '认证记录',
      rescueStats: '救援统计',
      leaderboard: '排行榜',
      manual: '急救手册',
      interests: '兴趣方向',
      uploadCert: '登记证书',
      pushSettings: '通知设置',
      org: '机构管理',
    },
    manualSub: '6 种急症',
    interestsSub: '选择你的模块',
    uploadCertSub: '上传已有认证',
    pushSettingsSub: '推送订阅管理',
    /** 底部按钮 / 弹层 / toast。 */
    logout: '退出登录',
    changePwd: '修改密码',
    /** `uni.showModal` 认证记录弹层的固定说明（标题复用 `actions.certs`）。 */
    certsModalBody: '所有认证均在有效期内。',
    gotIt: '知道了',
    toastLoggedOut: '已退出登录',
    /** AED 打卡区块。 */
    checkinTitle: '我的 AED 打卡',
    checkinEmpty: '还没有 AED 打卡记录',
    checkinExplore: '去探索 AED →',
    /** 未登录（游客）引导。 */
    guestTitle: '登录后解锁全部功能',
    guestDesc: '管理证书 · 参与救援 · 加入社区',
    guestBtn: '立即登录',
    /**
     * 等级名（与 `user.profile.tier` 取值一致）。
     * 未收录的 tier **回落原始值**（保持原 `|| tier` 行为）；键必须与 `tier` 取值对齐。
     */
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
    /** 语言切换入口。**各语言下都写语言自己的名字**（自名，便于用户辨认，故 en 下也会出现中文）。 */
    lang: {
      title: '语言',
      zh: '简体中文',
      en: 'English',
      switched: '已切换为{lang}',
    },
  },
  /**
   * F4 P0-3：「我的服务时长」。
   * ⚠️ 措辞（用户已拍板）：**不得**出现「符合国家标准 / 国标 / 官方」；证明一律表述为「平台出具、非实名认证」。
   */
  hours: {
    title: '我的服务时长',
    total: '累计服务时长',
    minutes: '{n} 分钟',
    breakdownTitle: '分项',
    detailTitle: '服务明细',
    empty: '暂无服务记录',
    loadFailed: '加载服务时长失败',
    generate: '生成证明',
    exportCsv: '导出 CSV',
    retry: '重试',
    prev: '上一页',
    next: '下一页',
    page: '第 {page} 页',
    /** 分项来源（与后端 `activity_type` 取值一致）。P0 实际只有 `rescue_task`，布局须数据驱动。 */
    activity: {
      rescue_task: '救援任务',
      drill: '演练',
      training: '培训',
      aed_checkin: 'AED 巡检',
      manual: '人工登记',
    },
  },
  /** F4 P0-4：证明生成 / 列表 / 打印 / 编号验真 / 自撤。 */
  serviceCert: {
    title: '我的服务证明',
    docTitle: '志愿服务记录证明（急救侠平台出具）',
    disclaimer: '本证明由平台出具，非实名认证',
    empty: '暂无证明',
    generate: '生成证明',
    generating: '生成中…',
    createFailed: '生成证明失败',
    period: '{from} 至 {to}',
    totalMinutes: '共 {n} 分钟',
    print: '打印 / 导出 PDF',
    revoke: '撤销',
    revokeConfirm: '确定撤销该证明？撤销后本证明不再生效。',
    revoked: '该证明已撤销',
    revokeFailed: '撤销证明失败',
    verifyTitle: '证明编号验真',
    verifyPlaceholder: '输入证明编号',
    verify: '验真',
    verifyValid: '证明有效',
    verifyRevoked: '该证明已作废',
    verifyNotFound: '未找到该编号对应的证明',
    verifyFailed: '验真失败，请稍后重试',
    rangeFrom: '起始日期',
    rangeTo: '结束日期',
    rangeHint: '格式 YYYY-MM-DD',
    invalidRange: '日期格式或区间不正确',
    listTitle: '我的证明',
    verifyInputLabel: '证明编号',
    printHint: '请在浏览器中打印',
    loadFailed: '加载服务证明失败',
  },

  /**
   * 2026-12-02 UI/UX 评审 P1-6：登录页 / 推送设置 / 新手引导 / 任务横幅的硬编码中文抽 key。
   * 均为**新增**命名空间，不影响既有 key。
   */
  auth: {
    login: {
      appName: '急救侠',
      tabLogin: '登录',
      tabRegister: '注册',
      phone: '手机号',
      nameOptional: '姓名（选填）',
      interestsHint: '选择兴趣方向（可多选）',
      blueSky: '我是蓝天救援队队员',
      leader: '我是队长',
      password: '密码',
      submitLogin: '登录',
      submitRegister: '注册并登录',
      forgot: '忘记密码？',
      demo: '🔑 Demo 体验登录',
      toasts: {
        phoneInvalid: '请输入11位手机号',
        passwordEmpty: '请输入密码',
        loginSuccess: '登录成功',
        registerSuccess: '注册成功',
        failed: '操作失败，请用 Demo 登录',
        leaderNeedsGrant: '队长身份需管理端授予，注册后默认为队员',
        forgotNeedLogin: '为账号安全，重置密码需先登录（或用微信登录）',
        resetTitle: '重置密码',
        resetPrompt: '为 {phone} 设置新密码？',
        resetPlaceholder: '新密码（至少2位）',
        resetSuccess: '密码已重置，请登录',
        resetFailed: '重置失败：仅可重置本人密码',
        demoSuccess: 'Demo 登录成功',
      },
      interest: {
        medical: '🩺 CPR/急救',
        pet: '🐱 流浪猫狗',
        wildlife: '🦅 野生动物',
        disaster: '🚨 规模救援',
        trail: '🥾 徒步',
      },
    },
  },

  /**
   * `pages/media-alert/index.vue` —— 现场影像上传。
   *
   * ⚠️ 安全文案（2026-12-02 全站巡检）：后端只把文件存到平台磁盘，**没有任何 120 对接**。
   * 原页面却写「发送给 120 急救中心 / 文件已送达 120 / 120 调度员正在查看」，
   * 与页首「演习模式 · 不会真实发送给 120」自相矛盾，且会让人误以为 120 已收到。
   * 现统一为「仅上传至平台，不会发送给 120」并显式提示拨打 120。
   */
  /** 收尾批：修改密码 / 学习训练 / 任务详情 / 我的 AED / 兴趣 / 图谱 / 案例详情。 */
  changePwd: {
    title: '修改密码',
    old: '旧密码',
    new: '新密码',
    confirm: '确认新密码',
    save: '保存',
    toastAll: '请填写所有字段',
    toastMismatch: '两次新密码不一致',
    toastNoAccount: '无法识别当前账号，请重新登录',
    toastFailed: '修改失败',
    toastOk: '密码已修改',
  },
  learn: {
    tabKnowledge: '急救知识',
    tabTraining: '实操训练',
    bannerTag: '推荐课程',
    noFeatured: '暂无推荐课程',
    bannerMeta: '{duration} · {n} 人已学',
    loading: '数据加载中…',
    start: '开始训练 →',
    students: '{n}人',
    trainingTitle: '演习模式',
    trainingSub: '以下训练仅为流程演习，不会真实拨打 120 或调度志愿者',
    drill: '演习',
  },
  taskDetail: {
    live: '🔴 {n}人直播中',
    age: '{n}岁',
    responded: '{a}/{b} 已响应 · {c} 在路上',
    scene: { outdoor: '户外', office: '办公', road: '道路' },
    liveUpdates: '📡 现场动态',
    empty: '暂无现场更新',
    inputPlaceholder: '输入现场更新...',
    send: '发送',
    endLive: '⏹ 结束',
    startLive: '🔴 直播',
  },
  aedManage: {
    loading: '加载中...',
    title: '我的 AED',
    sub: '管理 {n} 台设备',
    attention: '{n} 台设备需要关注',
    battery: '电池到期 {date}',
    electrode: '电极到期 {date}',
    pickingUp: '{n} 人取用中',
    empty: '你还没有管理的 AED 设备',
    status: { available: '可用', in_use: '使用中', maintenance: '维护中' },
  },
  interests: {
    title: '选择兴趣方向',
    sub: '首页会展示对应功能模块',
    save: '保存',
    saved: '已保存',
    options: { medical: 'CPR/急救', pet: '流浪猫狗', wildlife: '野生动物', disaster: '规模救援', trail: '徒步' },
  },
  atlas: {
    patrolTitle: 'AED 设备巡检',
    patrolSub: '每月 15 日是 AED 巡检日 · 前往打卡验证',
  },
  caseDetail: {
    story: '事件经过',
    volunteers: '参与志愿者',
  },

  /** `pages/gov/*` —— 政府数据监管看板（UI 英文；CSV/PDF 导出内容仍为中文，见实施记录）。 */
  govDash: {
    region: '区域：{label}',
    days: '{n} 天',
    exportCsv: '导出 CSV',
    exportPdf: '导出 PDF',
    loading: '加载中…',
    stat: {
      p95: '响应 P95', sla: 'SLA 达标率', noResponse: '责任人无响应率',
      online: '在线志愿者', certified: '持证志愿者', aedTotal: 'AED 总数',
    },
    unit: { seconds: '秒', percent: '%', people: '人', devices: '台' },
    trendTitle: '响应趋势（按日样本数）',
    trendEmpty: '数据积累中：窗口内尚无责任人响应样本，P95 / SLA 暂不展示（不显示 0）',
    aedTitle: 'AED 概览',
    total: '总数',
    available: '可用',
    availability: '可用率',
    pickups: '取用次数',
    activePickups: '未归还',
    perCapita: '每万人覆盖率',
    perArea: '每平方公里覆盖率',
    pendingPop: '待接入人口数据 ⚠️',
    pendingArea: '待接入面积数据 ⚠️',
    tasksTitle: '任务与救援',
    tasksTotal: '任务总数',
    tasksCompleted: '已完成',
    completion: '完成率',
    rescueRecords: '救援记录',
    rescueCases: '救援案例',
    peopleTitle: '人员与机构',
    orgs: '机构数',
    orgMembers: '机构成员',
    districtTitle: '区域明细（区级聚合）',
    col: { district: '区域', aed: 'AED', coverage: '覆盖', p95: 'P95', tasks: '任务', completion: '完成率' },
    unassigned: '未分区',
    allDistricts: '全部区域',
    note: '覆盖率列为占位（人口/面积基线待接入，不显示 0）',
    footer: '生成时间：{time} · 数据仅至区级聚合，不含任何个人信息',
    toastNoData: '暂无数据可导出',
    dataPending: '数据积累中',
    noData: '暂无数据',
  },

  /** `pages/gov/login.vue` —— 政府账号登录。 */
  govLogin: {
    title: '政府数据监管看板',
    sub: '仅授权政府账号可访问 · 数据仅至区级聚合',
    username: '用户名',
    password: '密码',
    submit: '登 录',
    submitting: '登录中…',
    missing: '请输入用户名与密码',
    failed: '登录失败',
  },

  /** `pages/org/dashboard.vue` —— 机构管理看板。 */
  org: {
    loading: '加载中...',
    typeSchool: '学校',
    typeCompany: '企业',
    statMembers: '员工人数',
    statActive: '有效证书',
    statExpiring: '即将到期',
    statExpired: '已过期',
    expiringAlert: '{n} 张证书即将到期',
    tabAll: '全部证书',
    tabExpiring: '即将到期',
    tabMembers: '员工列表',
    expired: '已过期',
    expiringInDays: '{n}天后到期',
    memberCerts: '{active} 有效 · {expiring} 即将到期',
    rescues: '{n}次救援',
    noCerts: '暂无证书记录',
    loadFailed: '机构信息加载失败',
    role: { admin: '管理员', manager: '安全主管', member: '员工' },
    certType: { cpr: 'CPR 心肺复苏', aed: 'AED 操作', firstAid: '急救基础', bls: '基础生命支持' },
    toastForbidden: '无机构管理权限',
  },

  /** `pages/share/index.vue` —— 分享落地页。 */
  share: {
    brand: '急救侠',
    heroSub: 'CPR + AED 救援网络\n有人倒下，别慌 · 跟着做就能帮',
    cta: '立即进入救援网络',
    enter: '进入急救侠应用',
    enterSub: '👆 点击直达首页',
    section: '我们能做什么',
    footer: ' · 公共急救响应平台',
    statVolunteers: '累计志愿者',
    statMonthly: '本月救援',
    statAeds: 'AED覆盖',
    online: '附近 {n} 名志愿者在线',
    features: {
      cpr: { title: 'CPR指南', desc: '节拍器引导正确按压深度' },
      aed: { title: 'AED地图', desc: '实时查找最近设备' },
      emergency: { title: '紧急处理', desc: '一键求救志愿者响应' },
      atlas: { title: '急救图谱', desc: '常见急症处理指南' },
    },
  },

  /** `pages/cert/upload.vue` —— 登记已有认证。 */
  certUpload: {
    title: '登记已有认证',
    sub: '上传你在其他机构获得的急救证书',
    labelType: '认证类型 *',
    labelIssuer: '颁发机构 *',
    labelNumber: '证书编号',
    labelIssue: '签发日期',
    labelExpiry: '到期日期',
    phType: 'CPR / AED、AHA BLS、红十字急救员',
    phIssuer: '美国心脏协会、中国红十字总会',
    phOptional: '选填',
    submit: '提交认证',
    myRecords: '我的记录',
    toastRequired: '请填写类型和机构',
    toastSubmitted: '已提交，等待平台验证',
    toastFailed: '提交失败，请重试',
  },

  /** `pages/trail/index.vue` —— 徒友社区。 */
  trail: {
    title: '徒友社区',
    tabHikers: '徒友排行',
    tabEvents: '徒步活动',
    stats: '{km}km · ↑{elev}m · {n}次',
    longest: '最长 {km}km',
    emptyHikers: '暂无徒友数据',
    emptyEvents: '暂无徒步活动',
    organizer: '👤 {name} · {current}/{max}人',
    join: '🤝 报名参加',
    toastJoined: '已报名',
    diff: { easy: '简单', moderate: '中等', hard: '困难' },
  },

  /** `pages/coach/*` —— 急救教练列表 / 详情。 */
  coach: {
    title: '急救教练',
    sub: '找到合适的教练，提升急救技能',
    statCertified: '认证教练',
    statAvailable: '可预约',
    loading: '加载中...',
    busy: '暂不可约',
    rescues: '{n} 次救援',
    trainees: '{n} 位学员',
    empty: '暂无可用的急救教练',
    notFound: '教练信息不存在',
    responder: '{tier} · 急救侠',
    available: '● 可预约',
    unavailable: '● 暂不可约',
    joined: '参与救援',
    trained: '培训学员',
    points: '积分',
    bio: '个人简介',
    expertise: '培训专长',
    certs: '资质认证',
    apply: '📩 申请培训',
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
    spec: { cpr: '心肺复苏', aed: 'AED操作', firstAid: '急救基础', trauma: '创伤护理', response: '应急响应' },
  },

  /** `pages/news/*` —— 救援动态列表 / 资讯详情。 */
  news: {
    title: '救援动态',
    location: '深圳 · 南山区',
    nearbyCount: '附近 {n} 条救援动态',
    liveNow: '正在救援 · {duration}',
    liveBadge: '直播',
    you: '你',
    responders: '👥 {n} 人响应',
    photoCount: '{n} 图',
    badgeRescues: '{badge} · {n} 次救援',
    detailTitle: '资讯详情',
    notFound: '内容未找到',
    notFoundSub: '该资讯可能已被删除或链接无效',
    back: '返回列表',
    type: { video: '视频', photo: '图集', article: '资讯' },
    badgeVolunteer: '{badge}志愿者',
    articleFallback: '这是一篇关于急救救援的新闻报道。{excerpt} 标签：{tags}。更多详情请关注急救侠后续报道。',
    tagSep: '、',
    caseEntry: '查看救援详情',
    caseEntrySub: '完整时间线 · 参与者信息',
    distance: '距您 {n} km',
    cat: { recommend: '推荐', video: '视频', nearby: '附近', volunteer: '志愿者' },
  },

  /** `pages/volunteer/index.vue` —— 排行榜 / 勋章 / 我的 AED 探索。 */
  volunteer: {
    rankLabel: '{tier} · 排名 #{rank}',
    scoreLabel: '累计积分',
    miniJoined: '参与救援',
    miniFoundAed: '发现 AED',
    miniCheckedIn: '已打卡',
    medals: { bronze: '铜', silver: '银', gold: '金', diamond: '钻' },
    tabPoints: '积分排行',
    tabRescue: '救援次数',
    aedSection: '我的 AED 探索',
    checkIns: '{n} 次打卡',
    undiscovered: '未发现',
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
  },

  /** `pages/records/index.vue` —— 救援记录（页面自身文案；记录内容为后端数据）。 */
  records: {
    title: '救援记录',
    count: '{n} 次',
    statJoined: '参与救援',
    statSuccess: '救援成功',
    statAed: '使用 AED',
    roleCount: '{n}次',
    aedUsed: '⚡ 使用 AED',
    aedNotUsed: '🫁 无 AED',
    squadTitle: '救援小队 ({n}人)',
    timelineTitle: '事件时间线',
    empty: '暂无救援记录',
    emptySub: '完成一次紧急救援后，记录将显示在这里',
    role: { cpr: '按压手', aed: 'AED手', assist: '辅助' },
  },

  /** `pages/community/index.vue` —— 社区：附近的人 / 群组 / 私信。 */
  community: {
    title: '社区',
    tab: { nearby: '附近的人', groups: '群组', msgs: '消息' },
    emptyNearby: '开启位置后可发现附近的急救志愿者',
    emptyGroups: '暂无群组',
    emptyMsgs: '暂无消息',
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
    rescueCount: '{n}次救援',
    members: '{n}人',
    groupContent: '{desc}\n{count} 名成员',
    join: '加入',
    close: '关闭',
    contactTitle: '联系 {name}',
    contactPlaceholder: '输入消息',
    toastSent: '已发送',
    toastJoined: '已加入',
    threadTitle: '与 {name} 的对话',
    threadContent: '最近消息: {msg}',
    reply: '回复',
    replyPlaceholder: '输入回复',
  },

  /** `pages/rescue/mobilize.vue` —— 救援动员列表 / 发起 / 响应 / 审批。 */
  mobilize: {
    title: '救援动员',
    responded: '{a}/{b} 人已响应',
    leader: '发起人: {name}',
    join: '🤝 我要参与',
    approve: '✅ 批准',
    empty: '暂无救援动员',
    createTitle: '发起动员',
    titleLabel: '标题',
    descLabel: '描述',
    addressLabel: '地点',
    typeLabel: '类型',
    neededLabel: '需要人数',
    type: { rescue: '救援', training: '训练', assist: '协助' },
    cancel: '取消',
    submit: '发起',
    status: { pending: '待审批', active: '进行中', completed: '已完成' },
    toastResponded: '已响应',
    toastApproved: '已批准',
    toastCreated: '已发起',
  },

  /** `pages/wildlife/index.vue` —— 动物救援上报 / 保护机构提醒 / 救援任务。 */
  wildlife: {
    title: '🐾 动物救援',
    legalTitle: '⚠️ 法律提醒',
    legalText: '根据《野生动物保护法》第12条，发现受伤保护动物应及时报告当地林业部门。私自捕捉、圈养、转运保护动物属违法行为。本平台仅协助上报和授权救援，不替代执法机构。',
    tab: { wildlife: '🦅 野生动物', pet: '🐱 流浪宠物', rescue: '救援任务' },
    status: { reported: '待处理', assigned: '已分配' },
    emptyReports: '暂无上报',
    emptyTasks: '暂无救援任务',
    startRescue: '🚑 发起救援',
    notifyAuthority: '📞 通知保护机构',
    joinRescue: '🤝 应召参与（需保护机构确认）',
    volunteersCount: '{a}/{b} 人',
    volunteer: '志愿者',
    reportTitle: '上报动物',
    typeLabel: '类型',
    speciesLabel: '物种',
    descLabel: '描述',
    notesLabel: '备注（详细位置描述）',
    notesPlaceholder: '例如：在深圳湾公园南门入口附近的花坛边',
    photosLabel: '照片',
    cancel: '取消',
    submit: '提交',
    gpsOk: 'GPS 定位成功 ({lat}, {lng})',
    gpsLocating: '正在获取 GPS 位置…',
    petOption: '🐱 流浪宠物',
    wildlifeOption: '🦅 野生动物（保护机构处理）',
    wildlifeWarning: '⚠️ 野生动物上报后将由保护机构处理，请勿私自捕捉或移动',
    taskStatus: { pending: '待审批', active: '进行中', completed: '已完成' },
    toastUploadFailed: '上传失败',
    toastReportFailed: '上报失败',
    toastReported: '已上报',
    toastRescueFailed: '发起失败',
    authorityModalTitle: '通知保护机构',
    /** 不展示假号码（占位符 0755-xxxxxxx 会让人真的去拨）。 */
    authorityModalContent: '请拨打当地林业部门电话（可通过 114 查询）。\n\n本平台不代拨，也不替代执法机构。',
    authorityModalOk: '知道了',
    rescueTaskTitle: '{species}救助',
  },

  /** `pages/animals/index.vue` —— 流浪动物档案 / 照料 / 健康记录。 */
  animals: {
    title: '动物档案',
    sub: '流浪猫狗信息 · 照料记录 · 健康检查',
    empty: '暂无动物档案',
    needsCare: '需照料',
    addTitle: '登记动物',
    phSpecies: '物种 * (猫/狗/其他)',
    phName: '名字 (选填)',
    phColor: '颜色',
    phSize: '体型 (小/中/大)',
    phFeatures: '特征 (花纹/项圈/伤情)',
    phLocation: '发现地点',
    submit: '提交',
    careRecords: '照料记录',
    healthChecks: '健康检查',
    noCare: '暂无照料记录',
    noHealth: '暂无健康记录',
    recordCare: '记录照料',
    recordHealth: '记录健康',
    phCareType: '类型 (feeding/check/other)',
    phCheckType: '检查类型',
    phDesc: '描述',
    phVet: '兽医姓名 (选填)',
    volunteer: '志愿者',
    care: { feeding: '🍽️ 喂食', check: '👀 查看', rescue: '🚑 救助', fallback: '照料' },
    toastSpeciesRequired: '请填写物种',
    toastCreated: '已登记',
    toastCreateFailed: '登记失败，请重试',
    toastDescRequired: '请填写描述',
    toastLogged: '已记录',
    toastLogFailed: '记录失败，请重试',
  },

  /** `pages/video/index.vue` —— 视频号（列表 / 发布 / 全屏播放 / 评论）。 */
  video: {
    empty: '暂无视频',
    untitled: '无标题',
    volunteer: '志愿者',
    loading: '加载中...',
    publishTitle: '发布视频',
    pick: '点击选择视频',
    previewInfo: '时长 {duration} · {size}',
    change: '重新选择',
    uploading: '上传中 {n}%',
    uploadDone: '✅ 视频上传完成',
    uploadFail: '❌ 上传失败，点击"发布"重试',
    titlePlaceholder: '输入视频标题',
    descPlaceholder: '描述（可选）',
    btnUploading: '上传中…',
    btnPublish: '发布',
    btnRetry: '重试发布',
    sourceUnavailable: '视频源暂不可用',
    swipeHint: '↑ 上下滑动切换',
    comments: '评论 ({n})',
    noComments: '暂无评论',
    commentPlaceholder: '说点什么...',
    send: '发送',
    tab: { recommend: '推荐', rescue: '救援', training: '教学', animal: '动物', daily: '日常' },
    category: { rescue: '🚨救援', training: '📚教学', animal: '🐾动物', daily: '📱日常' },
    toastProfileWip: '用户主页开发中',
    toastSourceUnavailable: '视频源不可用',
    toastPickFirst: '请先选择视频',
    toastTitleRequired: '请输入视频标题',
    toastParseFail: '解析上传结果失败',
    toastUploadFail: '上传失败: {msg}',
    toastNetworkError: '网络错误',
    toastPublished: '已发布',
  },

  /**
   * `pages/mission/*` —— 急救任务主流程（接单 / 前往 / 到达）。
   * ⚠️ 安全文案：原任务页写「已远程开柜」——产品约束明确**禁止**"远程开锁/已开锁"
   * （无硬件对接，是不实承诺）；已改为"到达后按提示取用"。
   * 「120 预计 8 分钟到」也是编造 ETA，改为"以调度为准"。
   */
  mission: {
    title: '紧急任务',
    countdown: '倒计时 {n}s',
    squad: '小队 {filled}/{needed}：',
    role: { compress: '按压', aed: '你·AED', record: '记录' },
    you: '你',
    path: {
      takeAed: '取 AED（{d}m）',
      retrieve: '到达后按提示取用',
      deliver: '送现场（{d}m）',
    },
    scene: { rotate: '每 2 分钟轮替', eta: '120 到场时间以调度为准' },
    accept: '接受 · 立即出发',
    decline: '无法前往，转给他人',
    confirm: {
      title: '任务确认',
      warnTitle: '责任与义务确认',
      warnText: '这是一个<strong>真实</strong>的急救任务。恶意抢单、虚假响应将导致救援资源浪费，情节严重者将承担法律责任及治安处罚。',
      recordsTitle: '系统将记录并开启：',
      recGps: '您的实时地理位置 (GPS)',
      recTimestamps: 'AED 取用、到场与电击时间戳',
      recSquad: '小队分工、轮替与现场记录同步',
      disclaimer: '点击"确认前往"即代表您接受 AED 准备/轮替角色并承诺尽力施救',
      cancel: '取消',
      go: '确认前往',
    },
    headline: {
      cpr: '❤ 心脏骤停，CPR 进行中',
      aed: '⚡ 需要 AED 支援',
      assist: '🆘 需要急救协助',
      fallback: '❤ 心脏骤停，CPR 进行中',
    },
    desc: { fallback: '80m 取设备 → 280m 送现场', route: '{aed}m 取设备 → {scene}m 送现场' },
    type: { cpr: 'CPR 协作 · 携带 AED', aed: '取 AED · 送到现场', assist: '协助救援现场', fallback: '紧急任务' },
    sceneAddressFallback: '事发地点',
    toastAccepted: '任务已接受 · 开始导航',
    toastDeclined: '已转给其他志愿者',

    /** `pages/mission/running.vue` */
    running: {
      goToScene: '前往现场',
      remain: '剩余距离',
      eta: '预计到达',
      cancel: '放弃任务 · 转给他人',
      voiceTipStart: '已接受任务 · 请保持步伐',
      voice180: '继续保持步伐，距离现场 180 米',
      voice120: '还有 120 米，准备好贴 AED 电极片',
      voiceArrive: '即将到达现场！大声喊：继续按压，我来贴片',
      speak120: '还有 120 米，准备好贴 A E D 电极片，并在两分钟后轮替',
      speakArrive: '即将到达现场，请大声喊：继续按压，我来贴片',
      remainMinSec: '{min} 分 {sec} 秒',
      remainSec: '{sec} 秒',
      toastDeclined: '已转给其他志愿者',
      /** 语音教学逐句（顺序固定，与页面 rate/pause 配置按下标对应）。 */
      tutorial: [
        '已接受任务', '请保持步伐', '现在边跑边听',
        '我会告诉您 AED 怎么用，以及什么时候轮替',
        '揭开盖子', 'AED 自动开机', '电极片',
        '一片贴右胸上方', '一片贴左侧腋下', '到现场后',
        '告诉压缩手', '继续按压不要停，我来贴片！', '两分钟后准备轮替压缩',
      ],
    },

    /** `pages/mission/arrived.vue` */
    arrived: {
      title: '已到达',
      headline: 'AED 已送达现场',
      sub: '立即配合按压手进行贴片与轮替',
      patchTitle: '贴电极片',
      patchDesc: '一片右胸上方 · 一片左侧腋下',
      patchNote: 'AED 自动开机，按语音提示操作',
      rotateTitle: '2 分钟后准备轮替',
      rotateDesc: '告诉按压手"不要停，保持节奏"',
      rotateNote: '利用分析心律间隙快速切换',
      monitorTitle: '持续监护至 120 到达',
      monitorDesc: '记录按压轮替时间与 AED 电击次数',
      monitorNote: '120 到场时间以调度为准',
      viewAed: '查看 AED 操作指引',
      endService: '结束服务并返回',
      voice: ['已到达现场', '告诉按压手：继续按压，我来贴片', '揭开 A E D 盖子，按语音提示贴电极片'],
    },
  },

  /** `pages/home/index.vue` —— 首页（2026-12-02 全站巡检：原 41 处硬编码中文）。 */
  home: {
    appName: '急救侠',
    guest: '游客',
    tier: { gold: '金牌', silver: '银牌', bronze: '铜牌', diamond: '钻石' },
    points: '{n} 积分',
    login: '登录',
    live: '{n} 直播',
    age: '{n}岁',
    responded: '{responded}/{needed} 已响应 · {enRoute} 在路上',
    tapRespond: '点击响应 →',
    noTask: '🟢 当前没有紧急任务',
    /** 不承诺"自动推送"（任务推送未实现）。 */
    noTaskSub: '有新的求助任务时会在这里显示',
    sos: '急救',
    alert: '影像',
    statCertified: '认证',
    statAed: 'AED',
    statRescue: '救援',
    sectionFeatures: '功能',
    moduleImageAlert: '现场影像',
    moduleVideo: '视频号',
    moduleNews: '救援动态',
    sectionAnimals: '🐾 动物救援',
    moduleWildlife: '动物上报',
    moduleAnimals: '动物档案',
    moduleTrail: '徒友社区',
    moduleMobilize: '救援动员',
    moduleCommunity: '社区',
    sectionDiscover: '🔥 推荐 · 发现',
    loadingMore: '加载中...',
    loadAll: '— 已加载全部 —',
    toastBookmarked: '已收藏',
    toastUnbookmarked: '已取消',
    commentTitle: '评论',
    commentContent: '给「{title}」留言：',
    commentPlaceholder: '写下你的想法...',
    commentPublished: '已发表',
    voiceTask: '紧急任务！{distance}米外需要 C P R 协作！',
    /** 不承诺"系统正在呼叫小队"（未实现自动调度）。 */
    voiceNewTask: '有新任务，请点击查看',
    scene: { outdoor: '户外', office: '办公', road: '道路', home: '住宅', public: '公共' },
    module: { aed: '附近 AED', cpr: 'CPR 引导', atlas: '急救图谱', learn: '学习训练', cert: '我的徽章', volunteer: '排行榜', drill: '急救演习' },
  },

  mediaAlert: {
    banner: '演示功能 · 仅上传至平台，不会发送给 120',
    title: '现场影像记录',
    idleTitle: '拍照或录像',
    idleSub: '记录现场情况，供平台留存（不会直接送达 120）',
    takePhoto: '拍照',
    pickImage: '选图片',
    recordVideo: '录像',
    send: '上传到急救侠平台',
    sendCount: '（{n} 个文件）',
    uploading: '正在上传到平台…',
    fileImage: '图片',
    fileVideo: '视频',
    uploadingPct: '上传中 {n}%',
    uploaded: '✅ 已上传',
    failed: '❌ 失败',
    waiting: '等待中',
    successTitle: '上传成功',
    successSub: '已保存到急救侠平台（未发送给 120）',
    filesLabel: '上传文件',
    reportId: '记录编号',
    statusLabel: '状态',
    received: '已保存',
    nextTitle: '📋 请同时拨打 120',
    next1: '• 本功能只保存现场影像，不会通知 120',
    next2: '• 立即拨打 120，向调度员说明情况',
    next3: '• 保持手机畅通，等待急救人员联系',
    resend: '📸 重新上传',
    partialSuccess: '部分上传成功',
    failedTitle: '上传失败',
    networkError: '网络异常，请重试',
    successLabel: '成功',
    failLabel: '失败',
    retryFailed: '🔄 重试失败文件',
    reselect: '📸 重新选择',
    tipTitle: '📋 建议拍摄内容',
    tip1: '• 患者整体状态与体位',
    tip2: '• 现场环境（路标、门牌等方便定位）',
    tip3: '• 已采取的急救措施',
    toastCameraDenied: '演示功能 · 相机权限未开启',
  },

  pushSettings: {
    title: '消息通知',
    desc: '管理您希望收到的推送通知类型',
    tip: '点击任意开关，微信将弹出订阅授权窗口，请选择"允许"以接收通知。',
    footer: '通知通过微信订阅消息发送。您可以在微信中随时关闭某类通知。',
    on: '已开启',
    off: '已关闭',
    toastOn: '订阅成功',
    toastOff: '已关闭通知',
    toastFailed: '操作失败',
    requesting: '请求授权...',
  },

  onboarding: {
    skip: '跳过',
    next: '下一步',
    start: '开始使用',
    slides: {
      sos: { title: '一键 SOS 求救', desc: '遇到紧急情况时，一键进入急救指引：提示拨打 120、呼救周围人，并按步骤施救。' },
      aed: { title: 'AED 导航', desc: '实时查看附近 AED 设备位置、状态和可用时间。快速取用，争取黄金救援时间。' },
      learn: { title: '急救学习', desc: 'CPR 心肺复苏、AED 使用指南、止血包扎… 随时随地学习急救技能，成为生命守护者。' },
      push: { title: '推送通知', desc: '开启通知后，有新救援任务、演习或 AED 维护提醒时会第一时间通知您。' },
    },
  },

  missionBanner: {
    tag: 'MISSION · 紧急任务',
    title: '{distance}m 外 CPR 协作任务',
    detail: '系统正在召集 {volunteers} 人小队 · 你负责 AED 准备',
    cta: '立即查看',
  },
}
