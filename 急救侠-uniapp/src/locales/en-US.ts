/**
 * 英文（`en-US`）—— **键集必须 ⊇ `zh-CN`**，由 `src/__tests__/i18n.test.ts` 强制。
 *
 * ⚠️ 新增键时**必须同时加两个文件**：只加 `zh-CN` ⇒ 英文用户看到中文（回落，可接受）；
 * 只加 `en-US` 而不加 `zh-CN` ⇒ 两侧都缺 ⇒ **裸 key**（不可接受，测试会红）。
 *
 * ⚠️ **不要翻译的专有名词**：`AED`、`CPR`、`120`（中国急救电话，保留数字，
 * 英文语境下应写成 `120` 而非 911 —— 本项目是中国境内的急救平台）。
 * `voice.ts:83-84` 会把 `A E D` / `C P R` 规整为 `AED` / `CPR`，两种语言下读字母都对。
 *
 * ⚠️ 语音整句（`rescue.voice.*`）是**朗读文本**：用自然停顿（`.` / `,`）而非中文的「。」，
 * 且**不要机翻成中式英文**。
 */
export default {
  common: {
    confirm: 'Confirm',
    cancel: 'Cancel',
    ok: 'OK',
    retry: 'Retry',
    loading: 'Loading…',
    networkError: 'Network error. Please try again later.',
    /** P0-1 收尾：visible feedback when a write is rejected (403) instead of silent/false success. */
    noPermission: 'No permission to perform this action',
    /** P0-1 收尾：generic visible feedback for a failed write that is not a permission issue. */
    actionFailed: 'Action failed. Please try again later.',
    languageZh: '简体中文',
    languageEn: 'English',
  },

  /** P0-2: permission explanations for the task-scoped ("participants only") rescue endpoints. */
  permission: {
    taskParticipant: {
      readMedia: 'Only volunteers taking part in this task can view live updates',
      writeMedia: 'Only volunteers taking part in this task can post live updates',
      live: 'Only volunteers taking part in this task can start or end the live stream',
      accept: {
        hint: 'You are not taking part in this task yet — accept it to view and post live updates',
        cta: 'Accept task',
        ok: 'Task accepted',
        failed: 'Could not accept the task. Please try again.',
      },
    },
  },

  voice: {
    cprNumbers: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
    /** Human-rescue breath count, first utterance (zh counterpart: '一零零一'). */
    breathStart: 'one zero zero one',
  },

  /** `pages/rescue/index.vue` — the SOS emergency flow (see zh-CN for the HTML/`v-html` notes). */
  rescue: {
    title: 'Emergency Rescue',
    banner: {
      title: 'Drill Mode',
      sub: 'This is a walkthrough — 120 will not actually be called',
      compact: 'Drill · 120 will not be called',
    },

    /** Real/drill mode badge (P0-2: persistent on every step card; text + shape + color). */
    modeBadge: {
      real: 'LIVE EMERGENCY',
      drill: 'DRILL',
    },

    /** Step timer number (P1-3: seconds next to the progress bar). `{n}` interpolated. */
    timer: {
      seconds: '{n}s',
    },

    /** Flow finish screen (P0-3: explicit end after 120 takes over). */
    finish: {
      takeover: '120 has taken over',
      title: '120 paramedics have taken over',
      sub: 'Hand over to the paramedics and follow their instructions',
      end: 'End guidance',
      support: 'Your help is recorded · protected under Civil Code, Art. 184',
      drillTitle: 'Drill complete',
    },

    decision: {
      tag: { drill: 'DRILL · Learn the CPR flow', real: 'EMERGENCY · The golden 4 minutes' },
      main: 'Someone has collapsed and is unresponsive?',
      sub: 'Breathe. You are not alone in this.',
      start: { drill: 'Start CPR drill', real: 'Start CPR Now' },
      // P0-4: the old copy promised auto-calling 120 / auto-dispatch; the app only guides
      // and the user must dial 120 themselves. Keep the copy verifiable.
      startSub: { drill: 'Full walkthrough · Simulated AED team dispatch', real: 'Step-by-step guidance · call 120 yourself' },
      autoLabel: { drill: 'Drill mode · These actions are simulated only:', real: 'Right after starting:' },
      other: 'Other emergencies',
      legalSave: '🛡 Good Samaritan protection',
      legalLaw: 'Civil Code, Art. 184',
    },

    auto: {
      call120: 'Dial 120',
      call120Drill: 'Simulate calling 120',
      volunteers: 'Ask nearby volunteers',
      volunteersDrill: 'Simulate calling volunteers',
      aed: 'Get a nearby AED',
      aedDrill: 'Simulate AED dispatch',
    },

    steps: {
      labels: ['Call', 'Check', 'Breathe', 'Compress', 'Ventilate'],
    },

    guides: {
      heimlich: { title: 'Choking', desc: 'Heimlich maneuver' },
      bleeding: { title: 'Severe bleeding', desc: 'Apply pressure and dress the wound' },
      fracture: { title: 'Fracture / trauma', desc: 'Immobilize in place to avoid further injury' },
      transport: { title: 'Moving a casualty', desc: 'Spinal-injury handling technique' },
      psychological: { title: 'Emergency psychological care', desc: 'Calm them and redirect their attention' },
    },

    stepTitle: {
      s1: 'Step 1 · Call for help',
      s2: 'Step 2 · Check response',
      s3: 'Step 3 · Check breathing',
      s4: 'Step 4 · Chest compressions',
      s5: 'Step 5 · Rescue breaths',
      aed: 'AED engaged',
      loop: 'Cycle · Keep going',
      ongoing: 'CPR in progress',
    },

    step1: {
      action: { drill: 'Drill · Simulating dispatch', real: 'Call 120 now · get ready to compress' },
      quote: '"Clear the area, get ready to compress!"',
      taskCall: { drill: '[Drill] Simulating a call to 120', real: 'Call 120 now' },
      taskCallSubDrill: '(no real call will be made)',
      taskCallSubReal: 'This app will not dial or send your location',
      taskVolunteers: { drill: '[Drill] Simulating notice to volunteers within 5km', real: 'Ask bystanders to help' },
      taskVolunteersSub: 'Have them take over compressions and fetch an AED',
      taskTeam: { drill: '[Drill] 3 volunteer roles assigned (simulated)', real: 'Assign roles on site: compress / fetch AED / record' },
      taskTeamSub: 'Direct people around you — do not wait for automatic dispatch',
      taskHelper: 'Tap here · get a bystander to scan and help',
      detail: {
        drill: '<strong style="color:#FF8B5B;">This is a drill — no real resources will be dispatched</strong>. Follow the voice prompts to practice the full CPR sequence.<br>Put your phone down and get ready to start compressions with the voice guidance.',
        real: '<strong style="color:#FF8B5B;">This app does not dispatch anyone</strong>. If there is an AED nearby, ask someone to fetch it. Keep compressing and follow the voice guidance.',
      },
      start: 'Called for help · Start now',
    },

    step2: {
      action: 'Check response · 5s',
      quote: '"Hey! Are you okay?"',
      detail: 'Tap both shoulders and shout loudly into their ear. Watch for any response.',
      pause: 'Responsive · Pause',
    },

    step3: {
      action: 'Check breathing · Count 7s',
      detail: 'Put your face near their mouth and nose; watch the chest rise and listen for breathing.',
      pause: 'Breathing normally · Pause',
    },

    cpr: {
      totalLabel: 'Elapsed',
      roundLabel: 'This set',
      roundsLabel: 'Sets done',
      pressNumIdle: 'Ready',
      pressLabel: {
        idle: 'Tap the circle to reset',
        hint: 'Press along with the number',
        reset: 'Reset',
      },
      keyNum: 'Compression tips',
      keyText: 'Stack your palms · lower half of the sternum · press 5–6cm',
      keyTextShort: 'Lower sternum · press 5–6cm',
      keyDetail: 'Keep your arms <strong style="color:#FF8B5B;">straight</strong> and use your upper body weight.',
      callHelper: 'Get help',
      aedReady: 'AED connected',
      media: 'Photo/video · send the scene to 120',
    },

    aed: {
      label0: 'AED analyzing · Stop compressions',
      label1: 'Shock advised · Stand clear again',
      label2: 'Shock delivered · Resume compressions now',
      quote0: 'Everyone stand clear!',
      quote1: '"Stand clear! Press the shock button!"',
      quote2: '"Start compressions now!"',
      detail2: 'Shock delivered. <strong style="color:#FF8B5B;">Do not wait for a heartbeat</strong> — restart from 1 and give 30 compressions.',
      cancel: 'Cancel · Resume compressions',
    },

    vent: {
      actionLabel: 'Rescue breaths · {round} / 2',
      round1: 'Breath 1',
      round2: 'Breath 2',
      s1: { title: 'Tilt head, lift chin', sub: 'Open the airway' },
      s2: { title: 'Check the mouth', sub: 'Clear any visible obstruction' },
      s3: { title: 'Pinch the nose', sub: 'Seal mouth-to-mouth' },
      s4: { title: 'Give one breath', sub: 'Until the chest rises' },
    },

    loop: {
      actionLabel: 'Completed {rounds} CPR cycles',
      quote: 'Continue 30 compressions + 2 rescue breaths',
      detail: 'Keep cycling until the 120 paramedics arrive. <strong style="color:#FF8B5B;">Do not stop!</strong>',
      start: 'Start the next set',
    },

    confirm: {
      title: { drill: '⚠️ Drill mode · Disclaimer', real: '⚠️ Liability & consent' },
      drillTitle: 'This is a drill — 120 will not actually be called',
      drillDesc: 'Relax and follow the voice prompts to practice the full flow',
      body: {
        drill: 'You are about to enter a CPR practice drill. The system will simulate calling 120 and notifying nearby volunteers to help you learn every step of a real emergency.',
        real: 'You are about to start a real emergency rescue. Make sure you have called, or are calling, 120. This app will not dial for you, will not dispatch volunteers, and will not upload your exact location; it only records the time and account of this trigger for anti-abuse purposes.',
      },
      check: {
        drill: 'I understand this is a drill and 120 will not actually be called',
        real: 'I have read and understood the Good Samaritan Disclaimer',
      },
      lawSuffix: ' (Civil Code, Article 184)',
      start: { drill: 'Start CPR drill', real: 'Confirm & start CPR' },
    },

    toast: {
      drillCall: 'Drill mode · 120 will not actually be called',
      calling: 'Calling 120...',
      drillPaused: 'Drill paused',
      paused: 'Paused',
      abortedWithReason: '{state}: {reason}',
      reason: {
        responded: 'responsive',
        breathing: 'breathing normally',
      },
    },

    voice: {
      step1Drill: 'Drill mode. Dispatch simulated. Clear the area, get ready to compress.',
      step1: 'Call 120 now. Clear the area, get ready to compress.',
      step2: 'Tap both shoulders and shout loudly into their ear. Watch for any response.',
      aed0: 'Everyone stand clear. The AED is analyzing the heart rhythm.',
      aed1: 'Stand clear. Press the shock button.',
      step5: 'Tilt the head back and lift the chin to open the airway. Check the mouth and clear any visible obstruction. Pinch the nose, seal your mouth over theirs, and give one breath.',
      loop: 'Keep going. Thirty compressions, then two rescue breaths. Do not stop.',
    },
  },

  /** `pages/guide/index.vue` — the step-by-step first-aid guide page (see zh-CN for the `rescue.guides` note). */
  guide: {
    stepTag: 'Step {n}',
    navPrev: '← Previous step',
    navNext: 'Next →',
    navDone: '✓ Done',
    warnToggle: '⚠️ Warnings',
    call: 'Call 120',
    legal: '🛡 Good Samaritan protection · Civil Code, Art. 184',
    toastCalling: 'Demo mode: calling 120...',
    /** Spoken whole sentence: zh joins with「，」, en with ', ' — never concatenate in code. */
    voice: {
      step: '{title}, {detail}',
    },
    guides: {
      bleeding: {
        title: 'Severe bleeding',
        steps: {
          s1: { title: 'Apply direct pressure', detail: 'Press hard on the wound with clean gauze or a towel' },
          s2: { title: 'Elevate the injured part', detail: 'Raise the bleeding area above heart level' },
          s3: { title: 'Bandage under pressure', detail: 'Wrap firmly with a bandage, but not too tight' },
          s4: { title: "Don't remove soaked dressings", detail: 'Add new layers on top; do not peel off the old ones' },
          s5: { title: 'Tourniquet (last resort)', detail: 'Apply 5-7cm above the wound on the heart side and note the time' },
        },
        warnings: ['Wear gloves or plastic bags; avoid direct contact with blood', 'If an object is embedded, do not pull it out — pad around it and immobilize', 'Watch face color and breathing closely; tell 120 about any signs of shock'],
      },
      heimlich: {
        title: 'Choking',
        steps: {
          s1: { title: 'Confirm choking', detail: 'They cannot speak, clutch their throat, and their face turns blue' },
          s2: { title: 'Stand behind and wrap your arms', detail: 'Make a fist with one hand and place it two fingers above the navel' },
          s3: { title: 'Thrust upward into the abdomen', detail: 'Grab your fist with the other hand and thrust quickly in and up ×5' },
          s4: { title: 'Check the mouth', detail: 'After each thrust, look in the mouth and remove any object' },
          s5: { title: 'Alternate and repeat', detail: '5 thrusts + a mouth check, repeat until the object is expelled' },
          s6: { title: 'Unconscious → CPR', detail: 'Lay them flat, start chest compressions immediately and call 120' },
        },
        warnings: ['For pregnant or obese casualties, use chest thrusts (fist on the mid-sternum)', 'Infants: alternate 5 back slaps + 5 chest thrusts', 'If they can cough, encourage coughing — do not intervene'],
      },
      fracture: {
        title: 'Fracture / trauma',
        steps: {
          s1: { title: 'Do not move the casualty', detail: 'Keep them still unless there is immediate danger at the scene' },
          s2: { title: 'Splint it', detail: 'Use a board or magazine to splint the joints above and below the fracture' },
          s3: { title: 'Pad for cushioning', detail: 'Pad between the splint and the body with clothing to avoid pressure' },
          s4: { title: 'Sling the upper limb', detail: 'For an arm fracture, sling it with a triangular bandage and keep it level' },
          s5: { title: 'Cool to reduce swelling', detail: 'Apply an ice pack around the injury, 15-20 minutes at a time' },
        },
        warnings: ['Suspected spinal injury: never move them! Keep head, neck and torso in a straight line', 'Open fracture: do not try to push the bone back in', 'Do not give food or drink (surgery may be needed)'],
      },
      transport: {
        title: 'Moving a casualty',
        steps: {
          s1: { title: 'Assess scene safety', detail: 'Make sure you are safe first; only move them when necessary' },
          s2: { title: 'Immobilize head and neck', detail: 'One person cups the ears with both hands, keeping head, neck and torso aligned' },
          s3: { title: 'Roll together', detail: 'One person calls the count; everyone rolls the casualty as a unit along the axis' },
          s4: { title: 'Transfer onto a rigid board', detail: 'Place a door or tabletop against one side and roll them onto it along the axis' },
          s5: { title: 'Secure the whole body', detail: 'Strap forehead → chest → pelvis → thighs → lower legs' },
        },
        warnings: ['With a spinal injury, never: sit them up, lift them, or raise the head and legs', 'Keep the move smooth and avoid jolting', 'Watch breathing and consciousness closely and be ready for CPR'],
      },
      psychological: {
        title: 'Emergency psychological care',
        steps: {
          s1: { title: 'Make them safe', detail: 'Move them away from danger and meet basic needs (water, warmth)' },
          s2: { title: 'Approach gently', detail: 'Use a calm tone, introduce yourself, crouch to their eye level' },
          s3: { title: 'Listen without interrupting', detail: 'Allow all emotions; do not say "stop crying" or "be strong"' },
          s4: { title: 'Give certain information', detail: 'Tell them what is happening, who is helping, and what comes next' },
          s5: { title: 'Redirect attention', detail: 'Deep breaths → clench and release fists → name 3 things you can see' },
        },
        warnings: ['Do not force them to recall traumatic details', 'Do not make promises you cannot keep', 'If severe psychiatric symptoms appear, protect yourself and get help'],
      },
      seizure: {
        title: 'Seizure first aid',
        steps: {
          s1: { title: 'Stay calm and time it', detail: 'Note when the seizure starts. If it lasts over 5 minutes, call 120' },
          s2: { title: 'Clear dangerous objects', detail: 'Move away sharp or hard objects and pad under the head' },
          s3: { title: 'Do not restrain them', detail: 'Do not hold the limbs, do not stop the convulsions, do not put anything in the mouth' },
          s4: { title: 'Recovery position', detail: 'Once the convulsions stop, turn them on their side to let secretions drain' },
          s5: { title: 'Stay beside them', detail: 'They may be confused afterward — reassure them calmly' },
        },
        warnings: ['Never put anything in their mouth', 'Do not force water or medicine', 'Over 5 minutes / repeated seizures / in water / pregnant / first-ever → 120'],
      },
    },
  },

  /** `pages/aed/index.vue` — the standalone AED explorer map page (distinct from the inline `rescue.aed` phase). */
  aed: {
    drillBanner: 'Drill mode · Explore AEDs and pick one up anytime',
    emergencyBanner: 'LIVE emergency · Return to compressions after retrieving the AED',
    sketchNotice: 'Indicative position, not exact coordinates',
    home: 'Home',
    explorerTier: 'Explorer',
    tier: { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', diamond: 'Diamond' },
    progress: '{discovered} / {total} discovered',
    nearby: '{count} AED nearby',
    radarTitle: '🔭 Nearby radar',
    mapLoading: 'Loading map…',
    status: { available: 'Available', inUse: 'In use', maintenance: 'Maintenance' },
    viewDetail: 'View details',
    checkIn: '📸 Check in',
    outdoor: 'Outdoor',

    /** `pages/aed/detail.vue` — the AED device detail page (see zh-CN for the D3/D6 boundary notes). */
    detail: {
      outdoor: 'Outdoor',
      nav: 'Navigate',
      checkin: 'Check in',
      retake: 'Retake',
      checkinFormTitle: '📋 Check-in details',
      checkinPhotoTitle: '📸 Taking photo…',
      statusOk: '✅ Device OK',
      statusIssue: '⚠️ Has a problem',
      tipLabel: '💡 Location hint (helps others find it fast)',
      tipPlaceholder: 'e.g. Enter from the south gate, green box left of the guard booth…',
      submit: 'Submit check-in',
      howToFind: '🔍 How to find it',
      deviceInfo: '🔬 Device info',
      label: {
        model: 'Model',
        serial: 'Serial no.',
        batteryExpiry: 'Battery expiry',
        electrodeExpiry: 'Pad expiry',
        lastMaintenance: 'Last maintenance',
        lastCheck: 'Last check-in',
      },
      custodian: {
        title: '👤 Device custodian',
        avatarFallback: 'R',
        nameFallback: 'Registered custodian',
        roleFallback: 'Contact shown after authorization',
        notify: '📞 Notify custodian',
      },
      link: {
        title: '📣 Custodian coordination',
        pickup: 'Log pickup (take first, record later)',
        statusLabel: 'Status',
        countdownLabel: 'Countdown',
        confirmPickup: 'Confirm pickup',
        withdraw: 'Withdraw data sharing',
        note: '"Confirm authorization" only means the custodian is aware and agrees to the pickup — it does not change the device status remotely.',
        noCustodian: 'This device has no custodian — you can take it and log the pickup.',
      },
      timeline: {
        title: '📋 Check-in records ({n})',
        ok: '✅ OK',
        issue: '⚠️ Has a problem',
        emptyTitle: '📋 Check-in records',
      },
      empty: {
        title: 'No check-in records yet',
        sub: 'Be the first rescuer to verify this AED!',
      },
      status: {
        maintenance: '🔧 Maintenance',
        verified: '✅ Verified',
        discovered: '📍 Discovered',
        available: '⚡ Available',
      },
      ca: {
        sent: 'Custodian notified — waiting for authorization',
        pending: 'Notifying the custodian…',
        unreachable: 'Custodian unreachable (awaiting their confirmation)',
        acknowledged: 'Custodian authorized — please take the AED',
        rejected: 'Custodian declined — you can take it and log the pickup',
        expired: 'Custodian did not respond in time — you can take it and log the pickup',
        timeout: 'Timed out',
      },
      consent: {
        title: 'Data-sharing consent',
        content: 'To help coordinate on-scene first aid, your name and location will be shared with this AED custodian. You can withdraw anytime from the request details. Do you agree?',
        confirm: 'Agree',
      },
      notFound: {
        title: 'Device not found',
        sub: 'This AED may have been removed or the link is invalid',
        back: 'Back to the AED map',
      },
      toast: {
        cameraDenied: 'Camera permission not granted',
        checkinOk: '✅ Check-in succeeded +30⭐',
        checkinIssue: '⚠️ Problem reported +15⭐',
        consentCancelled: 'Cancelled — you can take the AED directly',
        notified: 'Custodian notified',
        consentRequired: 'Please agree to data sharing first',
        notifyFailed: 'Notification failed',
        pickupOk: 'Pickup logged — please take the device soon',
        pickupFailed: 'Failed to log the pickup — please take the device directly',
        withdrawOk: 'Data sharing withdrawn',
        withdrawFailed: 'Withdrawal failed',
      },
    },

    /**
     * `pages/aed/custodian-alert.vue` — custodian authorization page.
     * `hint` is a safety promise ("does NOT remotely change the device"); do not weaken it.
     */
    custodianAlert: {
      title: 'AED Request',
      loading: 'Loading…',
      requester: 'Requester',
      requesterFallback: 'Responder',
      device: 'Device',
      status: 'Status',
      remaining: 'Remaining',
      deny: 'Decline',
      authorize: 'Authorize',
      hint: '"Authorize" means you know and agree that the requester may take this AED for on-site contact. It does not remotely change the device state.',
      inboxTitle: 'My pending requests',
      inboxEmpty: 'No pending requests',
      loadFailed: 'Failed to load, or you have no access to this request',
      timeout: 'Timed out',
      resultAcknowledged: 'Authorized — the requester may take the AED',
      resultRejected: 'You declined this request. The requester should take the AED on site and log it.',
      resultExpired: 'Timed out. The requester should take the AED on site and log it.',
      statusAcknowledged: 'Authorized',
      statusRejected: 'Declined',
      statusExpired: 'Timed out',
      statusSent: 'Notified',
      statusUnreachable: 'Awaiting confirmation',
      statusPending: 'Pending',
      toastAuthorized: 'Authorized',
      toastDenied: 'Declined',
      toastAlreadyResponded: 'This request was already confirmed by someone else',
      toastForbidden: 'You cannot act on this request',
      toastFailed: 'Action failed',
    },
  },

  /** `pages/drill/index.vue` — the first-aid drill list page (see zh-CN for the D6 boundary note). */
  drill: {
    title: 'First-Aid Drill',
    tab: { upcoming: 'Upcoming', completed: 'Completed', records: 'Records' },
    join: '🤝 Join',
    complete: '✅ Complete drill',
    status: { upcoming: 'Upcoming', completed: 'Completed' },
    scenario: {
      cpr: 'CPR resuscitation',
      aed: 'AED use',
      trauma: 'Trauma first aid',
      choking: 'Choking',
      mass: 'Mass casualty',
    },
    participants: '{current}/{max} people',
    pointsReward: '🎁 +{points} pts',
    recordTrained: 'Completed',
    organizerLine: 'Organizer: {name}',
    empty: { completed: 'No completed drills yet', upcoming: 'No drills yet', records: 'No training records yet' },
    form: {
      title: 'Create drill',
      label: {
        title: 'Title',
        description: 'Description',
        scenario: 'Scenario',
        date: 'Date',
        location: 'Location',
        maxParticipants: 'Capacity',
      },
      defaultLocation: 'Shenzhen Bay Park',
      submit: 'Create',
    },
    toast: { joined: 'Joined', pointsAwarded: 'Points awarded', alreadyCompleted: 'This drill is already completed', created: 'Created' },
  },

  /** tabBar labels — must mirror `pages.json` `tabBar.list` order; synced via `uni.setTabBarItem`. */
  tabbar: {
    home: 'Home',
    aed: 'AED',
    learn: 'Learn',
    mine: 'Mine',
  },

  /**
   * Native navigation-bar titles (`uni.setNavigationBarTitle`) — only for pages whose copy is
   * already localised; see zh-CN for why the set is deliberately narrow.
   */
  nav: {
    aedIndex: 'Nearby AED',
    drill: 'Emergency drills',
    mine: 'My badges',
    hours: 'My service hours',
    serviceCert: 'My service certificates',
  },

  /** `pages/cert/index.vue` — the "Mine" tab (see zh-CN for the language-switch / freeze notes). */
  mine: {
    statRescues: 'Rescues',
    statPoints: 'Points',
    statCerts: 'Certs',
    certTier: '{tier} Rescuer',
    certFallbackName: 'First-aid certificate',
    issuer: 'Certified by the Jiujiaxia platform',
    certsHeld: 'Certificates held',
    certCountValue: '{n} items',
    countTimes: '{n} times',
    level: 'Level',
    newcomer: 'Newcomer',
    noCert: 'No certification yet',
    noCertHint: 'Complete the training to get certified',
    qrTitle: 'Digital certificate verification',
    qrDesc: 'Scan to verify the certificate and the volunteer credentials online',
    actions: {
      certs: 'Certificates',
      rescueStats: 'Rescue stats',
      leaderboard: 'Leaderboard',
      manual: 'First-aid manual',
      interests: 'Interests',
      uploadCert: 'Register a certificate',
      pushSettings: 'Notification settings',
      org: 'Organization admin',
    },
    manualSub: '6 conditions',
    interestsSub: 'Pick your modules',
    uploadCertSub: 'Upload an existing certificate',
    pushSettingsSub: 'Manage push subscriptions',
    logout: 'Log out',
    changePwd: 'Change password',
    certsModalBody: 'All certificates are within their validity period.',
    gotIt: 'Got it',
    toastLoggedOut: 'Logged out',
    checkinTitle: 'My AED check-ins',
    checkinEmpty: 'No AED check-ins yet',
    checkinExplore: 'Explore AEDs →',
    guestTitle: 'Log in to unlock everything',
    guestDesc: 'Manage certificates · Join rescues · Join the community',
    guestBtn: 'Log in now',
    tier: { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', diamond: 'Diamond' },
    /**
     * Language names are **self-named under every locale** on purpose (a user should recognise
     * their own language) ⇒ `简体中文` intentionally appears even in English mode.
     */
    lang: {
      title: 'Language',
      zh: '简体中文',
      en: 'English',
      switched: 'Switched to {lang}',
    },
  },
  hours: {
    title: 'My Service Hours',
    total: 'Total volunteer service',
    minutes: '{n} min',
    breakdownTitle: 'Breakdown',
    detailTitle: 'Service details',
    empty: 'No service records yet',
    loadFailed: 'Failed to load service hours',
    generate: 'Generate certificate',
    exportCsv: 'Export CSV',
    retry: 'Retry',
    prev: 'Previous',
    next: 'Next',
    page: 'Page {page}',
    activity: {
      rescue_task: 'Rescue task',
      drill: 'Drill',
      training: 'Training',
      aed_checkin: 'AED check-in',
      manual: 'Manual entry',
    },
  },
  serviceCert: {
    title: 'My Service Certificates',
    docTitle: 'Volunteer Service Record Certificate (issued by Jiujiaxia platform)',
    disclaimer: 'Issued by the platform; not identity-verified',
    empty: 'No certificates yet',
    generate: 'Generate certificate',
    generating: 'Generating…',
    createFailed: 'Failed to generate certificate',
    period: '{from} to {to}',
    totalMinutes: '{n} min in total',
    print: 'Print / Save as PDF',
    revoke: 'Revoke',
    revokeConfirm: 'Revoke this certificate? It will no longer be valid.',
    revoked: 'This certificate has been revoked',
    revokeFailed: 'Failed to revoke the certificate',
    verifyTitle: 'Verify a certificate number',
    verifyPlaceholder: 'Enter the certificate number',
    verify: 'Verify',
    verifyValid: 'Certificate is valid',
    verifyRevoked: 'This certificate has been revoked',
    verifyNotFound: 'No certificate found for this number',
    verifyFailed: 'Verification failed, please try again later',
    rangeFrom: 'Start date',
    rangeTo: 'End date',
    rangeHint: 'Format YYYY-MM-DD',
    invalidRange: 'Invalid date format or range',
    listTitle: 'My certificates',
    verifyInputLabel: 'Certificate number',
    printHint: 'Please print from a browser',
    loadFailed: 'Failed to load service certificates',
  },

  auth: {
    login: {
      appName: 'Jiujiaxia',
      tabLogin: 'Log in',
      tabRegister: 'Sign up',
      phone: 'Phone number',
      nameOptional: 'Name (optional)',
      interestsHint: 'Choose your interests (multiple allowed)',
      blueSky: 'I am a Blue Sky Rescue member',
      leader: 'I am a team leader',
      password: 'Password',
      submitLogin: 'Log in',
      submitRegister: 'Sign up and log in',
      forgot: 'Forgot password?',
      demo: '🔑 Demo login',
      toasts: {
        phoneInvalid: 'Enter an 11-digit phone number',
        passwordEmpty: 'Enter your password',
        loginSuccess: 'Logged in',
        registerSuccess: 'Registered',
        failed: 'Action failed — please use Demo login',
        leaderNeedsGrant: 'Team-leader status is granted by admins; you start as a member',
        forgotNeedLogin: 'For account security, log in first to reset your password',
        resetTitle: 'Reset password',
        resetPrompt: 'Set a new password for {phone}?',
        resetPlaceholder: 'New password (min. 2 characters)',
        resetSuccess: 'Password reset — please log in',
        resetFailed: 'Reset failed: you can only reset your own password',
        demoSuccess: 'Demo login successful',
      },
      interest: {
        medical: '🩺 CPR / First aid',
        pet: '🐱 Stray cats & dogs',
        wildlife: '🦅 Wildlife',
        disaster: '🚨 Mass rescue',
        trail: '🥾 Hiking',
      },
    },
  },

  /** `pages/media-alert/index.vue` — see zh-CN for the safety-copy note. */
  /** `pages/home/index.vue` — see zh-CN. */
  home: {
    appName: 'Jiujiaxia',
    guest: 'Guest',
    tier: { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', diamond: 'Diamond' },
    points: '{n} pts',
    login: 'Log in',
    live: '{n} live',
    age: '{n} yrs',
    responded: '{responded}/{needed} responded · {enRoute} on the way',
    tapRespond: 'Tap to respond →',
    noTask: '🟢 No emergency task right now',
    noTaskSub: 'New help requests will appear here',
    sos: 'Rescue',
    alert: 'Media',
    statCertified: 'Certified',
    statAed: 'AEDs',
    statRescue: 'Rescues',
    sectionFeatures: 'Features',
    moduleImageAlert: 'Scene media',
    moduleVideo: 'Video',
    moduleNews: 'News',
    sectionAnimals: '🐾 Animal rescue',
    moduleWildlife: 'Report animal',
    moduleAnimals: 'Animal records',
    moduleTrail: 'Hiker community',
    moduleMobilize: 'Mobilization',
    moduleCommunity: 'Community',
    sectionDiscover: '🔥 Discover',
    loadingMore: 'Loading...',
    loadAll: '— All loaded —',
    toastBookmarked: 'Bookmarked',
    toastUnbookmarked: 'Removed',
    commentTitle: 'Comment',
    commentContent: 'Leave a comment on “{title}”:',
    commentPlaceholder: 'Write your thoughts...',
    commentPublished: 'Posted',
    voiceTask: 'Emergency task! CPR collaboration needed {distance}m away!',
    voiceNewTask: 'New task available — tap to view',
    scene: { outdoor: 'Outdoor', office: 'Office', road: 'Road', home: 'Home', public: 'Public' },
    module: { aed: 'Nearby AED', cpr: 'CPR guide', atlas: 'First-aid atlas', learn: 'Learn', cert: 'My badges', volunteer: 'Leaderboard', drill: 'Drills' },
  },

  mediaAlert: {
    banner: 'Demo feature · Uploads to the platform only, not sent to 120',
    title: 'Scene media record',
    idleTitle: 'Take a photo or video',
    idleSub: 'Record the scene for platform records (not delivered to 120)',
    takePhoto: 'Photo',
    pickImage: 'Choose image',
    recordVideo: 'Video',
    send: 'Upload to Jiujiaxia platform',
    sendCount: '({n} files)',
    uploading: 'Uploading to the platform…',
    fileImage: 'Image',
    fileVideo: 'Video',
    uploadingPct: 'Uploading {n}%',
    uploaded: '✅ Uploaded',
    failed: '❌ Failed',
    waiting: 'Waiting',
    successTitle: 'Upload complete',
    successSub: 'Saved to the Jiujiaxia platform (not sent to 120)',
    filesLabel: 'Files uploaded',
    reportId: 'Record ID',
    statusLabel: 'Status',
    received: 'Saved',
    nextTitle: '📋 Call 120 as well',
    next1: '• This feature only stores scene media; it does not notify 120',
    next2: '• Call 120 now and describe the situation to the dispatcher',
    next3: '• Keep your phone reachable for the responders',
    resend: '📸 Upload again',
    partialSuccess: 'Some files uploaded',
    failedTitle: 'Upload failed',
    networkError: 'Network error, please retry',
    successLabel: 'Succeeded',
    failLabel: 'Failed',
    retryFailed: '🔄 Retry failed files',
    reselect: '📸 Choose again',
    tipTitle: '📋 What to capture',
    tip1: '• The patient’s overall condition and position',
    tip2: '• The surroundings (signs, door numbers) for location',
    tip3: '• First-aid measures already taken',
    toastCameraDenied: 'Demo feature · Camera permission not granted',
  },

  pushSettings: {
    title: 'Notifications',
    desc: 'Manage which push notifications you receive',
    tip: 'Tap a switch and WeChat will ask for subscription permission — choose "Allow" to receive notifications.',
    footer: 'Notifications are sent via WeChat subscription messages. You can disable any type in WeChat at any time.',
    on: 'On',
    off: 'Off',
    toastOn: 'Subscribed',
    toastOff: 'Notification disabled',
    toastFailed: 'Action failed',
    requesting: 'Requesting permission...',
  },

  onboarding: {
    skip: 'Skip',
    next: 'Next',
    start: 'Get started',
    slides: {
      sos: { title: 'One-tap SOS', desc: 'In an emergency, one tap opens step-by-step guidance: call 120, ask bystanders for help, and follow the steps.' },
      aed: { title: 'AED navigation', desc: 'See nearby AED locations, status and availability in real time. Retrieve one quickly and seize the golden minutes.' },
      learn: { title: 'First-aid learning', desc: 'CPR, AED guidance, bleeding control… learn first-aid skills anytime, anywhere and become a life guardian.' },
      push: { title: 'Push notifications', desc: 'With notifications on, you will be alerted first about new rescue tasks, drills or AED maintenance reminders.' },
    },
  },

  missionBanner: {
    tag: 'MISSION · Emergency task',
    title: 'CPR collaboration task {distance}m away',
    detail: 'Forming a team of {volunteers} · you handle AED prep',
    cta: 'View now',
  },
}
