# ClearBill（清帳）— 專案開發規範 (Antigravity 專用)

## 1. 產品定位與語言規範
- **產品定位**：Local-First、免註冊旅遊與多人協作分帳清帳 PWA 工具（完整功能與環境設定見 `README.md`）。
- **語言規範**：一律使用台灣習慣之「繁體中文（zh-TW）」與台灣技術用語（如：專案、資料庫、函式、變數），涵蓋回覆、UI 文案、程式碼註解與 Commit 訊息。

## 2. 技術棧與分層架構邊界
- **技術棧**：Vue 3 (Composition API) + TypeScript (`strict: true`) + Vite + Tailwind CSS + Pinia + Dexie.js (IndexedDB) + `vue-i18n` + `zod` + Vitest + `vite-plugin-pwa`。
- **嚴格分層與單向依賴**：
  - `src/core/`：**100% 純 TypeScript 帳務與商業邏輯，零 DOM／Canvas／Store／Service 依賴**；所有核心演算法須附帶 Vitest 單元測試。
  - `src/platform/`：**瀏覽器 DOM／Canvas 專屬工具**（檔案下載 `download.ts`、圖片壓縮 `imageCompressor.ts`、PNG 長圖報表 `reportImageGenerator.ts`）。
  - `src/stores/`：`ledgerStore.ts` 為純門面，組合 9 個領域子 Store／動作工廠；**Vue 元件與 Composable 嚴禁直連 `src/services/*`，一律經由 `ledgerStore` 門面呼叫**。
  - `src/db/` & `src/schemas/`：所有資料優先寫入本機 IndexedDB（`normalVaultDb.ts`）；資料庫、快取與外部輸入（雲端、邀請連結、URL 參數、備份檔）寫入前必經 `Zod` 驗證；資料庫與 JSON 備份強制帶 `schemaVersion: 1`，透過 `src/core/migrationEngine.ts` 向下相容。
  - `src/services/`：雙軌雲端同步——Google Drive 採 `UUID + updatedAt` 無損合併並隔離裝置私有欄位（`syncMeta`、`isArchived`、`defaultPayerId`）；Firestore 採離線 Outbox 條件補傳與異常大量刪除熔斷器（單次遠端刪除 >= 5 筆或 >= 10%）。

## 3. 產品與工程鐵律
1. **漸進式揭露**：首次開啟嚴禁要求註冊、綁定雲端或設定密碼，首頁直接提供建立專案與載入範例帳本。
2. **本機結算視角**：結算頁之結帳幣別與匯率模式（`per_tx`／`live`／`custom`）僅存於本機裝置視角，不寫入共享專案避免多人互蓋。
3. **嚴格 i18n 與無障礙**：UI 零硬編碼中文字串，所有文案抽離至 `src/locales/{zh-TW,en,ja}.json` 並通過三語系健檢；金額一律以 `Intl.NumberFormat` 格式化；彈窗統一由 `useModalLayer` 管理 Escape、Scroll Lock 與 Focus Trap。

## 4. 低 Token 施工五鐵律
1. **定位先查地圖**：修改前先讀 `PROJECT_MAP.md`（必要時對照 `REFACTOR_PLAN.md`）鎖定目標檔案與行段，禁止全目錄盲搜。
2. **大檔局部修改**：修改超過 400 行的檔案時，**禁止輸出或覆寫整份檔案**，必須採用精準區塊替換（Diff / Search-and-Replace）。
3. **分級測試驗證**：開發中先執行異動模組的單一測試檔（`npx vitest run <測試檔路徑>`）；僅在整個任務收尾時執行完整 `npm run test` 與 `npm run build`。
4. **地圖同步維護**：新增、刪除檔案或檔案行數變動超過 50 行，結束前必須以 `(Get-Content).Count` 更新 `PROJECT_MAP.md` 對應列。
5. **檔案膨脹自動拆分**：修改既有檔案前，若預估改完後行數將超過 650 行，或該檔案已承擔 2 種以上職責，動工前必須先主動提出拆分方案（列出擬抽出的新檔案名稱、職責與預估行數），經確認後再實作，嚴禁無止境把新邏輯塞進舊大檔。
