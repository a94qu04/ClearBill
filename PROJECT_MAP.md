# ClearBill 程式與資料流地圖（PROJECT_MAP）

> 產出基準：2026-12-01 低 Token 瘦身重構階段 4（精簡開發規範與壓縮常駐地圖；詳細重構歷程見 `REFACTOR_PLAN.md`）。行數為 `(Get-Content).Count` 實際行數（含空行）。
> 單元測試分布於 `src/core/__tests__/`、`src/platform/__tests__/`、`src/composables/__tests__/`、`src/stores/__tests__/` 與 `src/views/__tests__/`（共 42 個測試檔、326 項測試）；Vitest 環境為 `node`（`vite.config.ts` L131-132）。

## 1. 根目錄設定檔與文件

| 檔案 | 行數 | 職責 |
|---|---|---|
| GEMINI.md | 25 | Antigravity 專案開發規範、分層邊界與低 Token 施工四鐵律 |
| README.md | 99 | 專案定位、核心特色、技術棧、指令、環境變數、目錄分層與設計鐵律 |
| REFACTOR_PLAN.md | 86 | 重構行動藍圖與歷史拆分紀錄 |
| package.json | 34 | 依賴（vue 3.5、pinia 2、dexie 4、firebase 13、zod 3、vue-i18n 11、lucide）；`build` 與 `test` 指令 |
| vite.config.ts | 135 | Vite + PWA（`share_target`、workbox）+ Vitest 設定 |
| tsconfig.json | 26 | `strict: true`、`noUnusedLocals/Parameters`、別名 `@/* → src/*` |
| firestore.rules | 56 | Firestore 安全規則 |

## 2. 實際目錄與檔案職責表

### 2.1 入口與全域

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| src/main.ts | 34 | 建立 App、Pinia、i18n、PWA 更新協調器與持久化儲存申請 | App.vue、i18n、ledgerStore、platform/pwaUpdater、style.css、themes.css | — |
| src/themes.css | 387 | 四種外觀主題樣式（淺色、深色、可愛風、Liquid Glass）、語意表面色變數、明細收支著色自適應與專案吸附分頁列樣式規則 | — | main |
| src/i18n.ts | 45 | 三語系載入 | locales/*.json（各 777 行） | main、SettingsProfileSection |
| src/App.vue | 1043 | 根殼層：串接 `AppHeader`、Toast（含連刪復原與遠端協作即時通知）、內建瀏覽器提醒、視圖切換與全域 Modal 協調 | ledgerStore、AppHeader、useHashRoute、usePwaLifecycle、useClipboardShare、views/*.vue、常駐＋lazy Modal | main |

### 2.2 Store（依領域拆分，由 `ledgerStore` 門面組合）

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| src/stores/ledgerStore.ts | 665 | 純門面組合 Store（保留對外 132+ API）：核心響應式狀態、專案／結算衍生 Computed 與 9 個領域子模組橋接 | ledgerSchema、settleUpEngine、memberLedger、plainClone、actorIdentityService、9 個子模組 | main、App、13 個元件 |
| src/stores/ledgerCrudActions.ts | 1139 | 專案 CRUD（含時間區段）與排序、成員管理（身份綁定、改名連動與 0 元分攤清理）與拆帳分組動作工廠 | normalVaultDb、ledgerSchema、ledgerHelpers、memberBinding、userPrefsStore | ledgerStore |
| src/stores/ledgerTxActions.ts | 362 | 交易 CRUD（含 `feeBreakdown` 與拆帳守恆檢查）、還款記錄與上次幣別／拆帳記憶查詢 | normalVaultDb、ledgerSchema、splitInvariant、userPrefsStore | ledgerStore |
| src/stores/ledgerPersistenceActions.ts | 499 | IndexedDB 啟動遷移與異常隔離、範例旅遊帳本建立、儲存量統計與備份匯出入合併 | normalVaultDb、ledgerSchema、userPrefsSchema、migrationEngine、backupMergeEngine | ledgerStore |
| src/stores/userPrefsStore.ts | 614 | 使用者偏好、幣別與分類管理、匯率記憶／即時匯率快取、上次拆帳記憶與個人檔案 | ledgerSchema、userPrefsSchema、ledgerHelpers、categoryIcons、exchangeRateService | ledgerStore、ledgerCrudActions、settlementViewStore、realtimeSyncStore |
| src/stores/settlementViewStore.ts | 178 | 本機裝置結算視角（結帳幣別、匯率模式、自訂匯率分桶與舊欄位一次性遷移） | ledgerSchema、settlementRateResolver、userPrefsStore | ledgerStore |
| src/stores/googleDriveStore.ts | 358 | Google Drive 跨裝置雙向同步、自動同步排程、dirty 世代追蹤與 OAuth Client ID 管理 | driveDirtyTracker、googleDriveSync | ledgerStore |
| src/stores/realtimeSyncStore.ts | 949 | Firestore 即時協作監聽（含斷線重連、權限自癒與遠端通知）、Outbox 排程重試、遠端批次套用、刪除熔斷佇列與共享管理 | normalVaultDb、outboxFlusher、realtimeSyncEngine、firestoreSyncService、userPrefsStore | ledgerStore |
| src/stores/poolActions.ts | 300 | 公費袋動作工廠（公費成員建立、優先支出切換與批次收款） | normalVaultDb、currency、poolFund | ledgerStore |
| src/stores/trashActions.ts | 354 | 軟刪除、批次軟刪除、復原（連動專案與孤兒公費袋）、永久刪除與清空回收桶 | normalVaultDb、poolFund | ledgerStore |

### 2.3 Core（100% 純 TypeScript 邏輯，零 DOM／Canvas／Store／Service 依賴）

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| core/splitCalculator.ts | 302 | 四模式拆帳（最大餘數法、最小幣別單位） | currency、ledgerSchema | QuickSplitPanel、quickIntakeParser |
| core/settleUpEngine.ts | 447 | 成員淨額、Greedy 債務簡化、集中收付與結算匯率覆寫／缺匯率防護 | currency、memberLedger、splitInvariant、ledgerSchema | ledgerStore、ProjectSettleTab、excel/report/share |
| core/settlementRateResolver.ts | 457 | 結算幣別／匯率模式／互為倒數雙向匯率解析、自訂匯率分桶合併與舊欄位遷移 | settleUpEngine、ledgerSchema | ledgerStore、settlementViewStore、ProjectSettleTab、SettlementPaymentModal |
| core/memberLedger.ts | 282 | 單筆拆解、成員分攤／墊付／淨額貢獻、成員彙總與專案輕量總額加總 | currency、splitInvariant、ledgerSchema | settleUpEngine、ledgerStore、TransactionListSection、ProjectSettleTab |
| core/poolFund.ts | 190 | 公費袋成員判定、公費與真人餘額分區、繳公費交易辨識與孤兒公費 ID 偵測 | currency、ledgerSchema | ledgerStore、ProjectSettleTab、PoolCollectModal、shareFormatter、excelExporter、reportImageGenerator |
| core/splitInvariant.ts | 196 | 拆帳金額守恆不變式與尾差上限驗證 | currency、ledgerSchema | settleUpEngine、memberLedger、migrationEngine、ledgerStore |
| core/currency.ts | 163 | 幣別精度、minor units 與 `Intl` 金額格式化 | — | 幾乎所有帳務模組與 11 個元件 |
| core/ledgerHelpers.ts | 316 | 離線估算匯率表、服務費加成、幣別排序、日期精簡格式化、4 碼年份限制與檔名清理 | — | ledgerStore、9 個元件 |
| core/migrationEngine.ts | 304 | v0→v1 遷移、Zod 驗證與 IndexedDB 批次載入遷移／損毀隔離 | ledgerSchema、splitInvariant | ledgerStore、backupMergeEngine、firestoreSyncService |
| core/backupMergeEngine.ts | 389 | UUID＋updatedAt 無損合併、雲端清理備份封包建立與合併變更 Outbox 收集 | migrationEngine、realtimeSyncEngine、ledgerSchema | ledgerStore、googleDriveSync |
| core/realtimeSyncEngine.ts | 486 | 邀請連結、雲端 payload 清理、遠端合併保留本機私有欄位、遠端通知摘要與刪除熔斷佇列／核准比對 | ledgerSchema | ledgerStore、firestoreSyncService、backupMergeEngine、ProjectShareModal、App |
| core/outboxFlusher.ts | 148 | 離線 Outbox 推送協調器（並發鎖定、版本條件清除與重排程） | — | ledgerStore |
| core/driveDirtyTracker.ts | 90 | Google Drive 同步 dirty 世代計數器（防同步期間新寫入遺失） | — | ledgerStore |
| core/plainClone.ts | 97 | `structuredClone`＋Proxy 解包深拷貝（保留 `undefined` 與原生型別） | — | ledgerStore |
| core/txPresentation.ts | 93 | 交易付款人標籤組字（支援多人墊付、分隔符與附金額摘要） | ledgerSchema | shareFormatter、excelExporter、reportImageGenerator、ProjectSettleTab |
| core/duplicateDetector.ts | 85 | 多人協作疑似重複記帳偵測 | ledgerSchema | ProjectExpenseModal |
| core/shareFormatter.ts | 318 | LINE 結算摘要與成員對帳單文字產製 | settleUpEngine、currency、poolFund、txPresentation | ProjectSettleTab |
| core/excelExporter.ts | 467 | 雙工作表標準 `.xlsx` 檔案產製 | settleUpEngine、currency、poolFund、txPresentation | useSettleExports（lazy） |
| core/categoryStats.ts | 110 | 分類消費統計（與 `memberLedger` 口徑一致） | currency、memberLedger | CategoryPieChart、reportImageGenerator |
| core/quickIntakeParser.ts | 376 | 外部快速入帳文字與參數解析 | splitCalculator | ProjectExpenseModal、App |
| core/expressionEvaluator.ts | 244 | 安全四則運算求值器 | — | CurrencyAmountInput |
| core/categoryIcons.ts / currencyCatalog.ts / googleConnectLink.ts / inAppBrowser.ts / theme.ts / projectCardLayout.ts | 147/118/49/45/88/92 | 圖示表、幣別目錄與國旗對照、配對連結、內建瀏覽器偵測、四主題／色碼亮度分析與首頁專案小卡顯示模式 | — | 少數元件／Store／Composable |

### 2.3.1 Platform（瀏覽器 DOM／Canvas 平台專屬工具）

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| platform/download.ts | 36 | 瀏覽器 DOM 文字與二進位檔案下載 | — | useSettleExports、ProjectSettingsTab |
| platform/imageCompressor.ts | 206 | Canvas 圖片壓縮與指定裁切框輸出（收據／頭像／封面轉 Data URL） | — | ProjectExpenseModal、ProjectSettingsTab、SettingsProfileSection、ProjectCreateView、CoverImageCropModal、ProjectCardAppearanceEditor |
| platform/pwaUpdater.ts | 456 | PWA Service Worker 更新協調器（iOS 前景喚醒／`pageshow`／`online`／定時自動檢查、60 秒節流、手動立即檢查更新與表單安全延後重整） | virtual:pwa-register | main、SettingsModal |
| platform/reportImageGenerator.ts | 621 | Canvas 長圖 PNG 報表產製（自動降 DPR） | settleUpEngine、categoryStats、poolFund、txPresentation | useSettleExports（lazy） |

### 2.4 Schema / DB / Services

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| schemas/ledgerSchema.ts | 317 | 帳本核心 Zod Schema（交易、拆帳、專案含時間區段、同步中繼、備份與快速入帳） | zod | 幾乎全部 |
| schemas/userPrefsSchema.ts | 671 | `localStorage` 與快取之 Zod Schema 與欄位級容錯解析 | zod、ledgerSchema、categoryIcons、settlementRateResolver | ledgerStore、exchangeRateService、googleAuthService、CurrencyAmountInput |
| db/normalVaultDb.ts | 134 | Dexie v2（projects/transactions/syncOutbox）、寫入前 Zod 驗證與 Outbox 條件刪除 | ledgerSchema | ledgerStore |
| services/firestoreSyncService.ts | 533 | Firebase 動態載入、`authStateReady` 匿名會話還原、補授權、發布／加入／推送與 `onSnapshot` 即時監聽 | migrationEngine、realtimeSyncEngine | realtimeSyncStore |
| services/googleAuthService.ts | 336 | GIS OAuth 授權流程、Client ID 管理與 Token／帳號快取讀寫 | userPrefsSchema | googleDriveSync |
| services/googleDriveSync.ts | 463 | Google Drive 備份檔上傳下載、同步狀態儲存與雙向同步流程 | googleAuthService、backupMergeEngine | googleDriveStore |
| services/exchangeRateService.ts | 213 | 每小時即時匯率抓取與本地快取 | userPrefsSchema | userPrefsStore |

### 2.5 Composables

| 檔案路徑 | 行數 | 核心職責 | 被誰引用 |
|---|---|---|---|
| composables/useModalLayer.ts | 176 | 彈窗層級、Escape、Scroll Lock 與 Focus Trap | 11 個 Modal／元件 |
| composables/useConfirm.ts | 67 | Promise 化確認對話框 | ConfirmDialog、App 與 5 個元件 |
| composables/useClipboardShare.ts | 220 | 剪貼簿兩段式降級複製與原生 Web Share API 封裝 | App、TransferPlanCard、useSettleExports、ProjectShareModal、SettingsCloudSyncSection |
| composables/useSettleExports.ts | 327 | 結算頁文字摘要、對帳單、Excel 與 PNG 長圖匯出分享協調 | ProjectSettleTab |
| composables/useHashRoute.ts | 136 | 外部 Hash 路由解析與分發（`#/connect-google`、`#/join`、`#/quick-add`） | App |
| composables/usePwaLifecycle.ts | 165 | 四外觀主題與專案小卡顯示模式同步、觸控／內建瀏覽器偵測、DB 啟動、前景喚醒同步（Firestore＋Google Drive）與匯率定時器 | App |
| composables/useProjectStickyHeader.ts | 119 | 以 `IntersectionObserver` 偵測專案大卡片捲出與分頁列置頂吸附狀態（無高頻 `scroll` 監聽） | ProjectView |
| composables/useTxFilters.ts | 484 | 交易明細搜尋、多條件篩選（成員與分類預設全選複選）、日期分組與每日／成員小計計算 | TransactionListSection |
| composables/useTxRowPresentation.ts | 389 | 交易明細單筆列與展開詳情卡之類型判定、四主題配色變數、墊付／分攤頭像與標籤組字及匯率格式化 | TransactionListSection、TxRowCard、TxExpandedDetailPanel |
| composables/useSettleRatePanel.ts | 522 | 結算頁成員總支出篩選、幣別與原始匯率範圍彙總、三模式切換、自訂匯率草稿同步與防呆驗證 | SettleRatePanel |
| composables/useProjectMemberPrefs.ts | 290 | 專案成員預設拆帳方式（平均／份數／百分比）與預設墊付人即時生效狀態同步 | ProjectMemberManager、ProjectBasicSettingsSection |
| composables/useSettlementPaymentForm.ts | 465 | 還款記錄／編輯表單狀態、雙向結算匯率解析、切換幣別建議金額折算、防呆驗證與送出／刪除流程 | SettlementPaymentModal |
| composables/quickSplitHelpers.ts | 744 | 四模式拆帳純函式引擎：預設比例與多墊付人餘數均分、編輯狀態還原、多墊付人與分攤驗證、動態白話提示與輸出封包組裝 | useQuickSplit |
| composables/useQuickSplit.ts | 498 | 四模式拆帳響應式狀態機：模式切換與回補、成員勾選／子群組套用、份數步進、多人墊付追蹤與即時驗證同步 | QuickSplitPanel |
| composables/expenseFormHelpers.ts | 676 | 記帳表單純函式引擎：四模式表單初始化、跨幣別匯率優先序解析、切專案草稿保留、收合拆帳摘要、表單驗證與精度 payload 組裝及底部紅字自動清除判定 | useExpenseForm |
| composables/useExpenseForm.ts | 758 | 記帳表單響應式狀態與流程協調：Store 記憶同步、髒表單與離頁守衛、收據圖片壓縮防競態、錯誤自動清除監聽、重複記帳防呆與送出／存並續記／刪除 | ProjectExpenseModal |

### 2.6 Views（頂層頁面視圖）

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| views/HomeView.vue | 266 | 首頁專案卡片網格（支援 6 種專案小卡顯示模式、`ProjectCard`、虛線新增專案框）、桌機拖曳排序、建立／範例入口與近期帳目 | ledgerStore、core/projectCardLayout、ProjectCard、TransactionListSection | App |
| views/ProjectCreateView.vue | 568 | 建立分帳專案：基本設定、時間區段、快速新增幣別、成員複製、外觀預覽與選色上傳（共用 `ProjectCardAppearanceEditor`）與離頁確認 | ledgerStore、useConfirm、projectCardHelpers、CurrencyQuickAddPicker、ProjectCardAppearanceEditor、ProjectDateRangeInput、ui/BaseButton | App |
| views/ProjectView.vue | 308 | 專案工作區：自然捲出頂部資訊主卡（`ProjectHeroCard`）、置頂吸附三分頁列（明細／結算／統計）、非吸附明細搜尋鈕、另開設定視窗入口與浮動記帳鈕 | ledgerStore、useProjectStickyHeader、ProjectHeroCard、TransactionListSection、ProjectStatsTab、ProjectSettleTab、ui/SegmentedTabs、ui/FilterChip | App |
| views/projectCardHelpers.ts | 247 | 專案卡片樣式、自訂背景判定、真人成員過濾、專案所有人置頂排序、時間區段格式化、統計列並排空間判定、封面兩倍高度計算與裝置 1×1／2×1／主卡預覽寬度計算 | — | ProjectCard、ProjectHeroCard、ProjectCardAppearanceEditor、ProjectCreateView、ProjectView |

### 2.7 Components

| 檔案路徑 | 行數 | 核心職責 | 主要依賴 | 被誰引用 |
|---|---|---|---|---|
| AppHeader.vue | 267 | 全站頂部毛玻璃導覽列：`ResizeObserver` 即時同步 `--app-header-height`、專案大卡片捲出後之單行精簡累計支出膠囊與窄螢幕防擠壓排版 | MoneyText | App |
| SettingsModal.vue | 304 | 設定側欄容器：五大分頁導覽（個人／外觀／匯率／分類／資料）、頂部四外觀快速切換、可點擊版本號手動檢查更新鈕與 7 個設定子元件串接 | useModalLayer、core/theme、core/projectCardLayout、platform/pwaUpdater、ui/BaseButton、ui/SegmentedTabs、settings/*.vue（7 檔） | App（lazy） |
| settings/SettingsProfileSection.vue | 284 | 個人檔案（頭像壓縮、色票、收款資訊）與三語系切換 | store、imageCompressor、i18n、MemberAvatar | SettingsModal |
| settings/SettingsAppearanceSection.vue | 222 | 四種外觀主題預覽選擇與首頁專案小卡顯示模式切換（1×1／2×1／1×2／2×2／1×n／2×n） | core/theme、core/projectCardLayout | SettingsModal |
| settings/SettingsCloudSyncSection.vue | 557 | Google Drive 帳號連結、自動同步開關、Client ID／配對連結與手動同步 | store、googleConnectLink、useClipboardShare、ui/BaseButton、ui/BaseInput、ui/BaseSwitch | SettingsModal |
| settings/SettingsRatesSection.vue | 379 | 即時匯率看板、自訂匯率覆寫、預設與常用幣別管理 | store、currencyCatalog | SettingsModal |
| settings/SettingsCategoriesSection.vue | 15 | 分類與收支配色設定薄容器（串接 `EntryTypeStyleSection` 與 `CategoryListSection`） | EntryTypeStyleSection、CategoryListSection | SettingsModal |
| settings/ColorIconPickerPanel.vue | 165 | 共用底色色票／自訂調色盤與 24 款圖示網格選擇面板 | categoryIcons、CategoryIconBadge | EntryTypeStyleSection、CategoryListSection |
| settings/EntryTypeStyleSection.vue | 217 | 明細收支四類型圖案配色膠囊選取、編輯與還原預設 | store、categoryIcons、CategoryIconBadge、ColorIconPickerPanel | SettingsCategoriesSection |
| settings/CategoryListSection.vue | 292 | 分類新增、行內編輯、刪除防呆與還原預設清單 | store、useConfirm、categoryIcons、CategoryIconBadge、ColorIconPickerPanel | SettingsCategoriesSection |
| settings/SettingsBackupSection.vue | 152 | 本機儲存量統計、完整／輕量 JSON 備份匯出與合併匯入 | store、ledgerHelpers | SettingsModal |
| settings/SettingsTrashSection.vue | 408 | 已封存專案管理與最近刪除回收桶（復原、永久刪除、清空） | store、currency、useConfirm、MemberAvatar、ui/BaseButton | SettingsModal |
| ProjectStatsTab.vue | 106 | 統計分頁容器：整合專案總支出、結帳幣別／匯率切換、成員圓圈篩選與消費結構圓餅圖 | store、SettleRatePanel、CategoryPieChart | ProjectView |
| ProjectSettleTab.vue | 584 | 結算頁容器：結算視角、餘額分區、個人對帳明細、還款紀錄與 6 個子元件協調 | store、settleUpEngine、memberLedger、poolFund、txPresentation、useSettleExports、settle/*.vue | ProjectView |
| settle/SettleRatePanel.vue | 284 | 統計／結算頂部總支出、結帳幣別切換與成員圓圈篩選薄容器（串接 `useSettleRatePanel`、`SettleCurrencyGuidePopover` 與 `SettleRateDrawer`） | store、currency、useSettleRatePanel、SettleCurrencyGuidePopover、SettleRateDrawer、ui/BaseButton、ui/FilterChip | ProjectStatsTab、ProjectSettleTab |
| settle/SettleCurrencyGuidePopover.vue | 105 | 換算基準與記帳／結帳雙幣別定位 Hover／Click 浮動提示框（外部點擊與 Escape 收合） | — | SettleRatePanel |
| settle/SettleRateDrawer.vue | 223 | 三模式結算匯率抽屜（各筆原匯率範圍、即時匯率對照、自訂結算匯率輸入與帶入即時匯率） | ui/BaseButton、ui/SegmentedTabs | SettleRatePanel |
| settle/TransferPlanCard.vue | 326 | 待還款轉帳方案（與標題平行之最少轉帳／集中收付切換、成員圓圈複選篩選、收款複製與記還款） | currency、poolFund、useClipboardShare、MemberAvatar、ui/BaseButton、ui/SegmentedTabs | ProjectSettleTab |
| settle/MemberBalanceList.vue | 245 | 成員淨額卡片網格（卡片外框、微亮底部分隔查看對帳列、圖示標籤與負號前置）、排序切換與對帳展開插槽 | currency、poolFund、MemberAvatar、MoneyText、ui/FilterChip | ProjectSettleTab |
| settle/MemberStatementPanel.vue | 180 | 單一成員個人對帳明細展開面板與對帳單複製 | currency、poolFund、MemberAvatar | ProjectSettleTab |
| settle/PoolSummaryCard.vue | 178 | 公費袋餘額卡片、批次收公費入口與最近批次撤銷確認 | currency、poolFund、useConfirm | ProjectSettleTab |
| settle/SettleShareSheet.vue | 138 | Action Sheet 分享與匯出選單（文字、PNG 長圖、Excel） | useModalLayer | ProjectSettleTab |
| ProjectExpenseModal.vue | 305 | 記帳彈窗薄容器（接入 `useExpenseForm`、`useModalLayer`、`ModalProjectDateHeader` 與 `expense/*.vue` 子元件） | useExpenseForm、useModalLayer、CurrencyAmountInput、ModalProjectDateHeader、ui/BaseInput、expense/*.vue（5 檔） | App |
| expense/ExpenseExchangeRatePanel.vue | 205 | 外幣匯率摘要與展開面板（即時參考匯率、現金價／刷卡價預設） | CurrencyAmountInput、currency | ProjectExpenseModal |
| expense/ExpenseCategoryPicker.vue | 228 | 單行橫滑分類膠囊與行內快速新增分類 | CategoryIconBadge、ui/BaseButton、ui/BaseInput | ProjectExpenseModal |
| expense/ExpenseReceiptSection.vue | 62 | 收據照片上傳、縮圖預覽、移除與燈箱觸發 | — | ProjectExpenseModal |
| expense/ExpenseSplitSummaryCard.vue | 174 | 記帳拆帳卡片容器：整合 `QuickSplitPanel`、公費餘額膠囊與收合摘要列（拆帳模式、每人／每份金額與群組／頭像堆疊） | QuickSplitPanel、MemberAvatar、MoneyText | ProjectExpenseModal |
| expense/ExpenseModalFooter.vue | 90 | 記帳彈窗 Sticky 底部操作列（存並續記、主儲存／更新鈕含金額預覽與編輯刪除鈕） | ui/BaseButton、MoneyText | ProjectExpenseModal |
| QuickSplitPanel.vue | 215 | 四模式拆帳薄容器（串接 `useQuickSplit`、`SplitModeHeader`、`MultiPayerEditor`、`SplitGroupToolbar`、`MemberPillPicker` 與 `SplitMemberList`） | useQuickSplit、split/*.vue | ExpenseSplitSummaryCard |
| split/SplitModeHeader.vue | 81 | 三模式頁籤切換列、重設為均攤按鈕與動態白話提示橫幅（`info`／`success`／`error`） | ui/BaseButton、ui/SegmentedTabs | QuickSplitPanel |
| split/MemberPillPicker.vue | 163 | 成員膠囊多選元件（支援全選／全不選、展開／收成一列、已選成員置前與公費袋／頭像膠囊） | MemberAvatar、ui/BaseButton | MultiPayerEditor、QuickSplitPanel |
| split/MultiPayerEditor.vue | 306 | 單人／多人墊付切換、多人墊付膠囊選取與已選成員金額輸入 | currency、CurrencyAmountInput、MemberAvatar、MemberPillPicker | QuickSplitPanel |
| split/SplitGroupToolbar.vue | 172 | 大團快選與常用拆帳子群組儲存／套用／刪除列 | — | QuickSplitPanel |
| split/SplitMemberList.vue | 179 | 四模式成員分攤清單（指定金額、份數、百分比、均攤勾選） | CurrencyAmountInput、MemberAvatar、MoneyText | QuickSplitPanel |
| TransactionListSection.vue | 215 | 交易明細清單薄容器（串接 `useTxFilters`、`useTxRowPresentation`、`TxFilterBar`、日期分組與 `TxRowCard`） | store、useTxFilters、useTxRowPresentation、TxFilterBar、TxRowCard | HomeView、ProjectView |
| tx/TxRowCard.vue | 368 | 單筆交易明細列（整合 `SwipeableTxRow`、收合態配色自適應主列、分攤頭像圈與展開詳情面板） | categoryIcons、currency、CategoryIconBadge、MemberAvatar、MoneyText、SwipeableTxRow、TxExpandedDetailPanel | TransactionListSection |
| tx/TxExpandedDetailPanel.vue | 216 | 交易明細展開詳情卡片（墊付／公費明細、分攤網格、跨幣別匯率、收據縮圖、外部連結與快捷操作鈕） | MemberAvatar、MoneyText | TxRowCard |
| tx/TxFilterBar.vue | 585 | 明細搜尋框、多條件篩選膠囊抽屜（成員展開收合、分類／帳務類別單列橫滑）與已篩選成員小計摘要條 | currency、CategoryIconBadge、MemberAvatar、ui/BaseButton、ui/BaseInput、ui/FilterChip | TransactionListSection |
| ProjectCard.vue | 415 | 首頁專案小卡共用元件（與 `ProjectHeroCard` 統一版型：上半封面高度固定為累計支出欄位兩倍＋標題日期與國旗幣別膠囊、下半累計支出與公費餘額自適應並排／分排、分隔線頁尾成員列；支援預覽模式） | store、categoryIcons、CurrencyFlag、MemberAvatar、MoneyText、projectCardHelpers | HomeView、ProjectCardAppearanceEditor |
| ProjectHeroCard.vue | 525 | 專案內頂部主卡共用元件（與 `ProjectCard` 統一版型：上半封面高度固定為累計支出欄位兩倍＋標題日期與國旗同步膠囊、下半累計支出與公費餘額動態並排／分排、頁尾成員與優先墊付操作列；支援預覽模式） | store、categoryIcons、CurrencyFlag、MemberAvatar、MoneyText、projectCardHelpers | ProjectView、ProjectCardAppearanceEditor |
| ProjectSettingsModal.vue | 111 | 專案「成員與設定」獨立彈窗容器（接入 `useModalLayer` 並串接未儲存離開確認） | useModalLayer、ProjectSettingsTab | App（lazy） |
| ProjectSettingsTab.vue | 121 | 專案設定三分頁協調容器（基本與外觀／成員管理／資料與管理，含切分頁未儲存確認守衛） | SegmentedTabs、useConfirm、ProjectBasicSettingsSection、ProjectMemberManager、ProjectDataActionsSection | ProjectSettingsModal |
| settings/ProjectBasicSettingsSection.vue | 306 | 專案「基本與外觀」表單（名稱、記帳／結帳幣別、時間區段、外觀編輯、改幣別換算確認與未儲存草稿狀態追蹤） | store、useConfirm、useProjectMemberPrefs、ProjectCardAppearanceEditor、ProjectDateRangeInput | ProjectSettingsTab |
| settings/ProjectCardAppearanceEditor.vue | 400 | 專案外觀編輯器：同列左右滑動預覽首頁小卡（1×1 與 2×1）與專案內主卡，並整合選色票＋自訂調色盤與封面縮放裁切上傳 | ProjectCard、ProjectHeroCard、CoverImageCropModal、imageCompressor、projectCardHelpers | ProjectSettingsTab、ProjectCreateView |
| shared/CoverImageCropModal.vue | 416 | 專案封面圖片上傳裁切彈窗（支援拖曳平移、滑桿／滾輪／雙指縮放與 Canvas 壓縮輸出，接入 `useModalLayer`） | useModalLayer、imageCompressor | ProjectCardAppearanceEditor、ProjectCreateView |
| shared/CurrencyFlag.vue | 304 | 跨平台彩色國旗 SVG／Emoji 元件（對應 ISO 4217 幣別代碼，離線零外部請求） | currencyCatalog | ProjectCard、ProjectHeroCard、ProjectCreateView |
| settings/ProjectDateRangeInput.vue | 142 | 專案時間區段（開始日、結束日）輸入與日期區間／4 碼年份防呆元件 | ledgerHelpers | ProjectCreateView、ProjectSettingsTab |
| settings/ProjectDataActionsSection.vue | 342 | 資料與管理分頁：匯出備份（含 `!` 提示）、封存專案（含 `!` 提示）與清除與刪除（刪除全部明細、刪除此專案） | store、useConfirm、ledgerHelpers、platform/download、ui/BaseButton | ProjectSettingsTab |
| settings/ProjectMemberManager.vue | 318 | 專案成員管理協調容器（新增成員、身分綁定、刪除與成員預設偏好串接） | store、useConfirm、useProjectMemberPrefs、MemberDefaultSplitBar、MemberInlineEditor、MemberRowItem | ProjectSettingsTab |
| settings/MemberDefaultSplitBar.vue | 99 | 成員預設拆帳方式切換列（均攤／份數／百分比）與合計重設提示條 | — | ProjectMemberManager |
| settings/MemberInlineEditor.vue | 244 | 成員行內編輯卡片（頭像壓縮上傳、色票／自訂調色盤、套用個人檔案與收款資訊） | store、platform/imageCompressor、MemberAvatar | ProjectMemberManager |
| settings/MemberRowItem.vue | 341 | 單一成員顯示列（綁定徽章、份數／百分比輸入、預設墊付勾選、右側選單與鎖定成員防左滑） | store、SwipeableTxRow、MemberAvatar、ledgerHelpers、poolFund | ProjectMemberManager |
| ProjectDefaultSplitEditor.vue | 162 | 專案預設「按份數比例／按百分比」各成員設定編輯器 | ledgerSchema | ProjectCreateView |
| CurrencyAmountInput.vue | 474 | 金額輸入與四則算式求值（`=` 回填與向上浮動算式列） | expressionEvaluator、currency、FeeAddonPopover | PoolCollect、ProjectExpense、QuickSplit、SettlementPayment |
| shared/FeeAddonPopover.vue | 470 | 服務費與刷卡手續費設定抽屜（自訂 % 持久化與可反悔還原） | currency、ledgerHelpers、userPrefsSchema | CurrencyAmountInput |
| shared/ModalProjectDateHeader.vue | 186 | 三大記帳／結算彈窗共用頂部標頭（日期膠囊與 4 碼年份限制、標題與首頁專案切換） | ledgerHelpers、EntryModeSelector | ProjectExpenseModal、SettlementPaymentModal、PoolCollectModal |
| ProjectShareModal.vue | 519 | 共享彈窗容器、Firebase 設定、啟用共享、連線狀態與停止同步 | store、useConfirm、useModalLayer、MemberAvatar、ShareMemberClaimList、ui/BaseButton、ui/BaseSwitch、ui/FilterChip | App（lazy） |
| share/ShareMemberClaimList.vue | 233 | 邀請連結複製／分享／輪替與本機成員認領／解除綁定清單 | store、useConfirm、useClipboardShare、realtimeSyncEngine、MemberAvatar | ProjectShareModal |
| SettlementPaymentModal.vue | 343 | 記錄／編輯還款薄容器（接入 `useModalLayer`、`useSettlementPaymentForm` 與 `SettlementExchangeRateBox`） | store、currency、useModalLayer、useSettlementPaymentForm、ModalProjectDateHeader、SettlementExchangeRateBox、ui/BaseButton | App |
| settle/SettlementExchangeRateBox.vue | 92 | 跨幣別還款匯率輸入、即時匯率刷新與折合記帳幣別預覽列 | currency、CurrencyAmountInput | SettlementPaymentModal |
| PoolCollectModal.vue | 598 | 公費袋批次收款 | store、ledgerHelpers、ModalProjectDateHeader、ui/BaseButton | App（lazy） |
| PhotoLightboxModal.vue | 501 | 收據圖片燈箱檢視 | useModalLayer | App（lazy） |
| JoinSharedProjectModal.vue | 366 | 加入共享專案 | store | App（lazy） |
| AllProjectsModal.vue | 427 | 全部專案清單（支援拖曳與上下排序、已封存折疊與首頁專案小卡顯示模式切換） | store、core/projectCardLayout | App（lazy） |
| CategoryPieChart.vue | 623 | 分類圓餅圖 | categoryStats、store | ProjectStatsTab |
| ui/BaseButton / FilterChip / SegmentedTabs / BaseSwitch / BaseInput | 108/73/72/55/99 | 統一設計規範基礎互動元件（零 Store 依賴；內建 `rounded-xl`、`focus-visible:ring`、停用態與手機 44px 隱形觸控擴展） | lucide-vue-next | 全站核心視圖、彈窗、篩選、結算與設定子元件（第 1–4 批全數完成） |
| SwipeableTxRow / SyncDeletionGuardModal / CurrencyQuickAddPicker / ConfirmDialog / CategoryIconBadge / MemberAvatar | 348/156/122/84/67/59 | 小型通用 UI 元件 | — | 各視圖與彈窗 |

## 3. 核心業務資料流

```
【交易管理】
App → ProjectExpenseModal → QuickSplitPanel → core/splitCalculator.calculateSplit
    → emit splitConfig → store.addTransaction / updateTransaction
    → db.saveTransactionToNormalVault (Zod) → enqueueAndFlushProjectChange → Firestore
    → markGoogleDriveDirty → (2.5s) syncGoogleDriveNow

【帳務與多幣別結算】
store.activeProjectTransactions
  → core/settlementRateResolver.resolveSettlementOptions（本機視角：結帳幣別 + per_tx/live/custom + 互為倒數之 baseToSettlement/settlementToBase）
  → core/settleUpEngine.calculateSettleUp（內部 applySettlementRatesToTransactions）
  → activeProjectSettleUp / activeProjectBaseSettleUp / activeProjectEffectiveExpenses
  → App → ProjectSettleTab（props） → CategoryPieChart → core/categoryStats

【成員餘額】 calculateSettleUp.balances（經 core/memberLedger）→ ProjectSettleTab.displayedMemberBalances
            ＋ TransactionListSection.filteredMemberShare/PaidSubtotal（經 core/memberLedger）

【個人對帳】 ProjectSettleTab.selectedMemberStatement（經 core/memberLedger.computeMemberTxContribution）
            → core/shareFormatter.buildMemberStatementShareText → Clipboard

【還款結算】 ProjectSettleTab emit recordPayment → App → SettlementPaymentModal
            → store.recordSettlementPayment → addTransaction(type=transfer) → 回流 calculateSettleUp
            集中收付：ProjectSettleTab → settleUpEngine.buildHubSettlementTransfers

【公費收支】 PoolCollectModal → store.ensureProjectPoolMember / batchCollectPoolFund
            → addTransaction(transfer, 多 payers) ；顯示：store.isPoolCollectionTransaction、
            ProjectSettleTab.poolBalances / latestPoolCollectBatch（撤銷 → softDeleteTransactionsBatch）

【資料同步－Firestore】
寫：store.* → db.enqueueSyncOutbox → core/outboxFlusher → firestoreSyncService.push*
    → db.removeSyncOutboxIfNotNewer（updatedAt <= pushedUpdatedAt）→ 若仍有殘餘或期間新排入則自動重排程
讀：subscribeSharedProject(onSnapshot) → migrateTransaction/migrateProject
    → handleRemoteTransactionsBatch → realtimeSyncEngine.reconcileRemoteTransactions
    → 熔斷 → pendingDeletionGuardQueue（依 projectId FIFO 排隊）→ SyncDeletionGuardModal → approve（重跑 filterApprovableRemoteDeletes）/reject

【資料同步－Google Drive】
store.syncGoogleDriveNow → core/driveDirtyTracker.beginSync → googleDriveSync.syncWithGoogleDrive
    → onMergeRemote = store.importAndMergeLedgerBackup → backupMergeEngine.parseAndMergeLedgerBackup
    → migrateLedgerBackup(Zod) → mergeLedgerData（保留本機 syncMeta/isArchived/defaultPayerId，剔除外部私有欄位，追蹤變更 ID）→ Dexie bulkPut
    → collectRealtimeOutboxEntriesFromMerge → 對即時共享專案變更補排 enqueueSyncOutbox + flushProjectOutbox
    → getMergedBackup = recordUploadSnapshot + exportLedgerBackup（經 sanitizeProjectForCloud 剔除 syncMeta/isArchived/defaultPayerId）→ 上傳
    → session.complete({ uploaded }) 依世代比對決定清除 dirty 或維持 pending 並重新排程自動同步

【匯入匯出】 SettingsBackupSection → store.exportLedgerBackup / importAndMergeLedgerBackup
            ProjectSettingsTab → store.exportProjectBackup → createSingleProjectBackupPayload（預設剔除 syncMeta/isArchived）

【分享】 ProjectSettleTab → SettleShareSheet → useSettleExports → shareFormatter（文字）/ excelExporter（xlsx，lazy）/ reportImageGenerator（PNG，lazy）
        → useClipboardShare（Web Share → Clipboard API → execCommand 降級）
```

## 4. 架構不變式摘要

- **零循環依賴**：`core/` 不引用 `stores/`、`services/` 或 DOM；`services/` 不引用 `stores/`。
- **零跨層直連**：所有 Vue 元件與 Composable 統一透過 `ledgerStore` 呼叫 `services/`。
- **純邏輯與平台分離**：DOM／Canvas 模組集中於 `src/platform/`，`src/core/` 維持 100% 純 TypeScript。
- **單一真相來源**：拆帳守恆（`splitInvariant`）、成員分攤墊付（`memberLedger`）、雙向結算匯率（`settlementRateResolver`）、公費分區（`poolFund`）、付款人組字（`txPresentation`）與剪貼簿分享（`useClipboardShare`）皆集中實作；全專案非測試碼零運算式 `!` 非空斷言。
