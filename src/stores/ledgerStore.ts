import { computed, ref, toRaw } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import { cloneAsPlain } from '@/core/plainClone'
import {
  applySettlementRatesToTransactions,
  calculateSettleUp,
} from '@/core/settleUpEngine'
import type { LocalSettlementViewPrefs } from '@/core/settlementRateResolver'
import { sumProjectExpense } from '@/core/memberLedger'
import { collectPoolMemberIds, isPoolMember } from '@/core/poolFund'
import { fromMinorUnits, toMinorUnits } from '@/core/currency'
import type { QuarantinedRecord } from '@/core/migrationEngine'
import type { CurrentActorIdentity } from '@/core/memberBinding'
import {
  getCachedPublicIp,
  getOrCreateLocalDeviceId,
  resolvePublicIpAddress,
} from '@/services/actorIdentityService'
import {
  AVATAR_PALETTE,
  DEFAULT_ENTRY_TYPE_COLORS,
  DEFAULT_ENTRY_TYPE_ICONS,
  DEFAULT_MANAGED_CATEGORIES,
  INITIAL_CURRENCIES,
  PROJECT_CARD_PALETTE,
  useUserPrefsStore,
  type EntryTypeColorKey,
  type EntryTypeColors,
  type EntryTypeIcons,
  type ManagedCategory,
} from '@/stores/userPrefsStore'
import { useSettlementViewStore } from '@/stores/settlementViewStore'
import {
  useGoogleDriveStore,
  type GoogleDriveSyncStatus,
} from '@/stores/googleDriveStore'
import {
  useRealtimeSyncStore,
  type PendingDeletionGuardAlert,
  type ProjectRealtimeSyncStatus,
} from '@/stores/realtimeSyncStore'
import {
  createLedgerCrudActions,
  type CreateProjectPayload,
  type UpdateProjectPayload,
} from '@/stores/ledgerCrudActions'
import {
  createLedgerTxActions,
  type CreateTransactionPayload,
  type RecordSettlementPayload,
} from '@/stores/ledgerTxActions'
import { createLedgerPersistenceActions } from '@/stores/ledgerPersistenceActions'
import { createPoolActions } from '@/stores/poolActions'
import { createTrashActions } from '@/stores/trashActions'

const ACTIVE_PROJECT_STORAGE_KEY = 'clearbill_active_project_id'

export {
  INITIAL_CURRENCIES,
  AVATAR_PALETTE,
  PROJECT_CARD_PALETTE,
  DEFAULT_MANAGED_CATEGORIES,
  DEFAULT_ENTRY_TYPE_COLORS,
  DEFAULT_ENTRY_TYPE_ICONS,
}
export type {
  ManagedCategory,
  EntryTypeColors,
  EntryTypeIcons,
  EntryTypeColorKey,
  ProjectRealtimeSyncStatus,
  GoogleDriveSyncStatus,
  PendingDeletionGuardAlert,
  LocalSettlementViewPrefs,
  CreateProjectPayload,
  UpdateProjectPayload,
  CreateTransactionPayload,
  RecordSettlementPayload,
}

export const useLedgerStore = defineStore('ledger', () => {
  // 領域子 Store
  const userPrefsStore = useUserPrefsStore()
  const settlementViewStore = useSettlementViewStore()
  const googleDriveStore = useGoogleDriveStore()
  const realtimeSyncStore = useRealtimeSyncStore()

  // 透傳各領域子 Store 之響應式狀態（使用 storeToRefs 保持對外響應式 API 完全一致）
  const {
    defaultCurrency,
    enabledCurrencies,
    categories,
    entryTypeColors,
    entryTypeIcons,
    projectOrder,
    projectOrderUpdatedAt,
    lastExpenseProjectId,
    lastCurrencyByProject,
    lastSplitByProject,
    settlementViewByProject,
    userProfile,
    liveRatesCache,
    isRefreshingLiveRates,
    liveRatesFetchedAt,
    liveRatesSource,
    availableCurrencies,
  } = storeToRefs(userPrefsStore)

  const {
    googleDriveAccount,
    googleDriveAutoSync,
    googleDriveLastSyncAt,
    googleDriveDirty,
    googleDriveLastErrorCode,
    googleDriveLastErrorDetail,
    googleDriveStatus,
  } = storeToRefs(googleDriveStore)

  const {
    syncStatusByProject,
    lastSyncedAtByProject,
    outboxCountByProject,
    pendingDeletionGuard,
    pendingDeletionGuardCount,
    latestRemoteNotification,
  } = storeToRefs(realtimeSyncStore)

  // 帳本核心狀態
  const projects = ref<Project[]>([])
  const transactions = ref<Transaction[]>([])
  const quarantinedRecords = ref<QuarantinedRecord[]>([])
  const activeProjectId = ref<string | null>(null)
  const isLoaded = ref(false)
  const initError = ref<string | null>(null)
  const isStoragePersisted = ref(false)

  /** 將含 Vue Reactive Proxy 的資料深拷貝為純淨 Plain Object（採 structuredClone + toRaw，保留 undefined 與原生型別並避免 JSON 大字串序列化開銷） */
  function toPlainClone<T>(value: T): T {
    return cloneAsPlain(value, toRaw)
  }

  function persistActiveProjectId(id: string | null): void {
    if (typeof window === 'undefined') return
    try {
      if (id) {
        window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, id)
      } else {
        window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY)
      }
    } catch {
      // 忽略受限環境
    }
  }

  // 綁定領域子 Store 跨模組橋接（維持單向依賴、零循環）
  userPrefsStore.bindDriveDirtyHook(() => {
    googleDriveStore.markGoogleDriveDirty()
  })

  const currentPublicIp = ref<string | undefined>(getCachedPublicIp())

  const currentActorIdentity = computed<CurrentActorIdentity>(() => ({
    googleEmail:
      googleDriveStore.googleDriveAccount?.email?.trim().toLowerCase() ||
      undefined,
    ipAddress: currentPublicIp.value,
    deviceId: getOrCreateLocalDeviceId(),
  }))

  async function ensureCurrentActorIdentity(): Promise<CurrentActorIdentity> {
    if (!currentPublicIp.value) {
      const resolved = await resolvePublicIpAddress()
      if (resolved) {
        currentPublicIp.value = resolved
      }
    }
    return {
      googleEmail:
        googleDriveStore.googleDriveAccount?.email?.trim().toLowerCase() ||
        undefined,
      ipAddress: currentPublicIp.value,
      deviceId: getOrCreateLocalDeviceId(),
    }
  }

  realtimeSyncStore.bindLedgerContext({
    projects,
    transactions,
    activeProjectId,
    projectOrder,
    userProfile,
    persistActiveProjectId,
    saveUserPrefs: userPrefsStore.saveUserPrefs,
    toPlainClone,
    ensureCurrentActorIdentity,
  })

  // ==================== 專案與交易衍生視圖 ====================
  /** 所有未刪除之專案（含已封存），供查詢與總額對照使用 */
  const allNonDeletedProjects = computed(() => {
    const orderIndex = new Map<string, number>()
    projectOrder.value.forEach((id, idx) => orderIndex.set(id, idx))

    return projects.value
      .filter((p) => !p.isDeleted)
      .sort((a, b) => {
        const idxA = orderIndex.get(a.id)
        const idxB = orderIndex.get(b.id)
        if (idxA !== undefined && idxB !== undefined) return idxA - idxB
        if (idxA !== undefined) return -1
        if (idxB !== undefined) return 1
        return b.updatedAt - a.updatedAt
      })
  })

  /** 進行中（未刪除且未封存）之專案清單 */
  const activeProjects = computed(() =>
    allNonDeletedProjects.value.filter((p) => !p.isArchived),
  )

  /** 已封存（結案歸檔）之專案清單 */
  const archivedProjects = computed(() =>
    allNonDeletedProjects.value.filter((p) => Boolean(p.isArchived)),
  )

  const activeProject = computed<Project | null>(() => {
    if (!activeProjectId.value) {
      return (
        activeProjects.value.find((p) => p.isActive) ??
        activeProjects.value[0] ??
        null
      )
    }
    return (
      allNonDeletedProjects.value.find((p) => p.id === activeProjectId.value) ??
      activeProjects.value[0] ??
      null
    )
  })

  const visibleTransactions = computed(() =>
    transactions.value
      .filter((tx) => !tx.isDeleted)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )

  /** 最近刪除（回收桶）之專案清單，提供一鍵整批復原 */
  const deletedProjects = computed(() =>
    projects.value
      .filter((p) => Boolean(p.isDeleted))
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )

  /** 最近刪除（回收桶）清單，提供一鍵復原 */
  const deletedTransactions = computed(() =>
    transactions.value
      .filter((tx) => Boolean(tx.isDeleted))
      .sort((a, b) => b.updatedAt - a.updatedAt),
  )

  const dailyTransactions = computed(() =>
    visibleTransactions.value.filter((tx) => !tx.projectId),
  )

  const activeProjectTransactions = computed(() => {
    const currentProject = activeProject.value
    if (!currentProject) return []
    return visibleTransactions.value.filter(
      (tx) => tx.projectId === currentProject.id,
    )
  })

  settlementViewStore.bindDataSource({
    findNonDeletedProject: (projectId) =>
      projects.value.find((p) => p.id === projectId && !p.isDeleted),
    getVisibleProjectTransactions: (projectId) =>
      visibleTransactions.value.filter((tx) => tx.projectId === projectId),
  })

  // ==================== 領域動作工廠掛載 ====================
  const { syncRememberedPayerForProject, ...txActions } =
    createLedgerTxActions({
      projects,
      transactions,
      activeProject,
      activeProjects,
      lastExpenseProjectId,
      lastCurrencyByProject,
      lastSplitByProject,
      userProfile,
      saveUserPrefs: userPrefsStore.saveUserPrefs,
      getEffectiveExchangeRate: userPrefsStore.getEffectiveExchangeRate,
      enqueueAndFlushProjectChange:
        realtimeSyncStore.enqueueAndFlushProjectChange,
      markGoogleDriveDirty: googleDriveStore.markGoogleDriveDirty,
    })

  const crudActions = createLedgerCrudActions({
    projects,
    transactions,
    activeProjectId,
    activeProjects,
    projectOrder,
    projectOrderUpdatedAt,
    userProfile,
    currentActorIdentity,
    ensureCurrentActorIdentity,
    persistActiveProjectId,
    saveUserPrefs: userPrefsStore.saveUserPrefs,
    clearProjectLastSplitConfig: userPrefsStore.clearProjectLastSplitConfig,
    syncRememberedPayerForProject,
    applyUserProfilePatch: userPrefsStore.applyUserProfilePatch,
    getEffectiveExchangeRate: userPrefsStore.getEffectiveExchangeRate,
    enqueueAndFlushProjectChange:
      realtimeSyncStore.enqueueAndFlushProjectChange,
    markGoogleDriveDirty: googleDriveStore.markGoogleDriveDirty,
    toPlainClone,
  })

  const poolActions = createPoolActions({
    projects,
    transactions,
    getEffectiveExchangeRate: userPrefsStore.getEffectiveExchangeRate,
    addTransaction: txActions.addTransaction,
    updateTransaction: txActions.updateTransaction,
    syncRememberedPayerForProject,
    enqueueAndFlushProjectChange: realtimeSyncStore.enqueueAndFlushProjectChange,
    markGoogleDriveDirty: googleDriveStore.markGoogleDriveDirty,
    toPlainClone,
  })

  const trashActions = createTrashActions({
    projects,
    transactions,
    activeProjectId,
    activeProject,
    activeProjects,
    deletedProjects,
    deletedTransactions,
    projectOrder,
    persistActiveProjectId,
    saveUserPrefs: userPrefsStore.saveUserPrefs,
    unsubscribeProjectRealtime: realtimeSyncStore.unsubscribeProjectRealtime,
    refreshOutboxCounts: realtimeSyncStore.refreshOutboxCounts,
    enqueueAndFlushProjectChange: realtimeSyncStore.enqueueAndFlushProjectChange,
    markGoogleDriveDirty: googleDriveStore.markGoogleDriveDirty,
    toPlainClone,
  })

  const persistenceActions = createLedgerPersistenceActions({
    projects,
    transactions,
    quarantinedRecords,
    activeProjectId,
    isLoaded,
    initError,
    isStoragePersisted,
    allNonDeletedProjects,
    activeProjects,
    visibleTransactions,
    categories,
    userProfile,
    projectOrder,
    projectOrderUpdatedAt,
    activeProjectStorageKey: ACTIVE_PROJECT_STORAGE_KEY,
    persistActiveProjectId,
    ensureCurrentActorIdentity,
    migrateLegacyProjectViews: settlementViewStore.migrateLegacyProjectViews,
    saveUserPrefs: userPrefsStore.saveUserPrefs,
    refreshOutboxCounts: realtimeSyncStore.refreshOutboxCounts,
    isProjectRealtimeSynced: realtimeSyncStore.isProjectRealtimeSynced,
    flushProjectOutbox: realtimeSyncStore.flushProjectOutbox,
    createProject: crudActions.createProject,
    addTransaction: txActions.addTransaction,
    recordSettlementPayment: txActions.recordSettlementPayment,
    toPlainClone,
  })

  googleDriveStore.bindBackupBridge({
    exportLedgerBackup: persistenceActions.exportLedgerBackup,
    importAndMergeLedgerBackup: persistenceActions.importAndMergeLedgerBackup,
  })

  // ==================== 專案結算與統計視圖 ====================
  /** 專案內消費/退款支出（不含還款與繳公費 transfer，避免累計總支出與圓餅圖重複計算） */
  const activeProjectExpenses = computed(() =>
    activeProjectTransactions.value.filter((tx) => tx.type !== 'transfer'),
  )

  /** 專案「明細」分頁顯示清單：含所有消費／退款與繳公費紀錄（不含單純個人間還款） */
  const activeProjectEntriesWithPool = computed(() =>
    activeProjectTransactions.value.filter(
      (tx) =>
        tx.type !== 'transfer' ||
        poolActions.isPoolCollectionTransaction(tx, activeProject.value),
    ),
  )

  /** 專案內已記錄的還款轉帳明細（type === 'transfer'） */
  const activeProjectSettlements = computed(() =>
    activeProjectTransactions.value.filter((tx) => tx.type === 'transfer'),
  )

  /** 專案內依當前結帳幣別與結算匯率模式套用換算後之消費清單（供圓餅圖、結算與報表 100% 同步一致） */
  const activeProjectEffectiveExpenses = computed(() => {
    const proj = activeProject.value
    if (!proj) return []
    const { settlementCurrency, options } =
      settlementViewStore.getProjectSettlementOptions(
        proj,
        activeProjectTransactions.value,
      )
    return applySettlementRatesToTransactions(
      activeProjectExpenses.value,
      settlementCurrency,
      options.overrideRatesByCurrency,
      options.projectBaseCurrency,
      options.baseToSettlementRate,
    )
  })

  const activeProjectSettleUp = computed(() => {
    const proj = activeProject.value
    if (!proj) return null
    const { settlementCurrency, options } =
      settlementViewStore.getProjectSettlementOptions(
        proj,
        activeProjectTransactions.value,
      )
    return calculateSettleUp(
      activeProjectTransactions.value,
      settlementCurrency,
      proj.members.map((m) => m.id),
      options,
    )
  })

  /** 以專案記帳主幣別（baseCurrency）＋各筆原始匯率計算的結算對照（供結算頁跨幣別結帳時小標示主幣別原額） */
  const activeProjectBaseSettleUp = computed(() => {
    const proj = activeProject.value
    if (!proj) return null
    return calculateSettleUp(
      activeProjectTransactions.value,
      proj.baseCurrency,
      proj.members.map((m) => m.id),
    )
  })

  /** 各專案累計淨消費總額對照表（明確採 per_tx 原始匯率口徑換算至專案主幣別 baseCurrency，供首頁小卡與頂部標頭顯示） */
  const projectTotalExpenseMap = computed<Record<string, number>>(() => {
    const txByProject = new Map<string, Transaction[]>()
    for (const tx of visibleTransactions.value) {
      if (!tx.projectId) continue
      const list = txByProject.get(tx.projectId)
      if (list) list.push(tx)
      else txByProject.set(tx.projectId, [tx])
    }

    const result: Record<string, number> = {}
    for (const proj of allNonDeletedProjects.value) {
      const projTxs = txByProject.get(proj.id) ?? []
      result[proj.id] =
        projTxs.length === 0 ? 0 : sumProjectExpense(projTxs, proj.baseCurrency)
    }
    return result
  })

  function getProjectTotalExpense(projectId: string): number {
    return projectTotalExpenseMap.value[projectId] ?? 0
  }

  /** 各專案公費袋淨額對照表（採專案主幣別 per_tx 口徑；netAmount < 0 表示公費尚有餘額，> 0 表示超支） */
  const projectPoolBalanceMap = computed<Record<string, number>>(() => {
    const txByProject = new Map<string, Transaction[]>()
    for (const tx of visibleTransactions.value) {
      if (!tx.projectId) continue
      const list = txByProject.get(tx.projectId)
      if (list) list.push(tx)
      else txByProject.set(tx.projectId, [tx])
    }

    const result: Record<string, number> = {}
    for (const proj of allNonDeletedProjects.value) {
      const projTxs = txByProject.get(proj.id) ?? []
      if (projTxs.length === 0) {
        result[proj.id] = 0
        continue
      }
      const hasPoolMember = proj.members.some((m) => isPoolMember(m))
      if (!hasPoolMember) {
        result[proj.id] = 0
        continue
      }
      const settle = calculateSettleUp(
        projTxs,
        proj.baseCurrency,
        proj.members.map((m) => m.id),
      )
      const poolIds = collectPoolMemberIds(proj.members, settle.balances)
      let netMinor = 0
      for (const bal of settle.balances) {
        if (poolIds.has(bal.memberId)) {
          netMinor += toMinorUnits(bal.netAmount, proj.baseCurrency)
        }
      }
      result[proj.id] =
        netMinor === 0 ? 0 : fromMinorUnits(netMinor, proj.baseCurrency)
    }
    return result
  })

  function getProjectPoolBalance(projectId: string): number {
    return projectPoolBalanceMap.value[projectId] ?? 0
  }

  function getProjectTransactionCount(projectId: string): number {
    return visibleTransactions.value.filter((tx) => tx.projectId === projectId)
      .length
  }

  function getProjectById(projectId: string | undefined): Project | null {
    if (!projectId) return null
    return allNonDeletedProjects.value.find((p) => p.id === projectId) ?? null
  }

  function getAnyProjectById(projectId: string | undefined): Project | null {
    if (!projectId) return null
    return projects.value.find((p) => p.id === projectId) ?? null
  }

  return {
    projects,
    transactions,
    activeProjectId,
    isLoaded,
    initError,
    isStoragePersisted,
    syncStatusByProject,
    lastSyncedAtByProject,
    outboxCountByProject,
    pendingDeletionGuard,
    pendingDeletionGuardCount,
    latestRemoteNotification,
    clearLatestRemoteNotification:
      realtimeSyncStore.clearLatestRemoteNotification,
    googleDriveStatus,
    googleDriveAccount,
    googleDriveAutoSync,
    googleDriveLastSyncAt,
    googleDriveDirty,
    googleDriveLastErrorCode,
    googleDriveLastErrorDetail,
    defaultCurrency,
    enabledCurrencies,
    categories,
    entryTypeColors,
    entryTypeIcons,
    userProfile,
    availableCurrencies,
    allNonDeletedProjects,
    activeProjects,
    archivedProjects,
    deletedProjects,
    activeProject,
    visibleTransactions,
    deletedTransactions,
    dailyTransactions,
    activeProjectTransactions,
    activeProjectExpenses,
    activeProjectEntriesWithPool,
    activeProjectEffectiveExpenses,
    activeProjectSettlements,
    activeProjectSettleUp,
    activeProjectBaseSettleUp,
    projectTotalExpenseMap,
    liveRatesCache,
    liveRatesCacheTtlMs: userPrefsStore.liveRatesCacheTtlMs,
    liveRatesFetchedAt,
    liveRatesSource,
    isRefreshingLiveRates,
    refreshExchangeRates: userPrefsStore.refreshExchangeRates,
    getLiveExchangeRate: userPrefsStore.getLiveExchangeRate,
    getEffectiveExchangeRate: userPrefsStore.getEffectiveExchangeRate,
    getEffectiveExchangeRateWithSource:
      userPrefsStore.getEffectiveExchangeRateWithSource,
    getProjectSettlementCurrency:
      settlementViewStore.getProjectSettlementCurrency,
    getProjectSettlementRateMode:
      settlementViewStore.getProjectSettlementRateMode,
    getProjectSettlementOptions:
      settlementViewStore.getProjectSettlementOptions,
    settlementViewByProject,
    getProjectTotalExpense,
    getProjectTransactionCount,
    getRememberedExchangeRate: userPrefsStore.getRememberedExchangeRate,
    rememberExchangeRate: userPrefsStore.rememberExchangeRate,
    clearRememberedExchangeRate: userPrefsStore.clearRememberedExchangeRate,
    getQuickExchangeRatePresets: userPrefsStore.getQuickExchangeRatePresets,
    saveQuickExchangeRatePreset: userPrefsStore.saveQuickExchangeRatePreset,
    rememberLastExpenseProject: userPrefsStore.rememberLastExpenseProject,
    rememberProjectLastCurrency: userPrefsStore.rememberProjectLastCurrency,
    rememberProjectLastSplitConfig:
      userPrefsStore.rememberProjectLastSplitConfig,
    getProjectSettlementRateOverrides:
      settlementViewStore.getProjectSettlementRateOverrides,
    getProjectCustomRatesForTarget:
      settlementViewStore.getProjectCustomRatesForTarget,
    updateProjectSettlementCurrency:
      settlementViewStore.updateProjectSettlementCurrency,
    updateProjectSettlementRateConfig:
      settlementViewStore.updateProjectSettlementRateConfig,
    getProjectById,
    getAnyProjectById,
    getProjectPoolBalance,
    setDefaultCurrency: userPrefsStore.setDefaultCurrency,
    addCurrency: userPrefsStore.addCurrency,
    removeCurrency: userPrefsStore.removeCurrency,
    addCategory: userPrefsStore.addCategory,
    updateCategory: userPrefsStore.updateCategory,
    removeCategory: userPrefsStore.removeCategory,
    resetDefaultCategories: userPrefsStore.resetDefaultCategories,
    setEntryTypeColor: userPrefsStore.setEntryTypeColor,
    setEntryTypeStyle: userPrefsStore.setEntryTypeStyle,
    resetEntryTypeColors: userPrefsStore.resetEntryTypeColors,
    ...txActions,
    ...crudActions,
    ...persistenceActions,
    quarantinedRecords,
    currentActorIdentity,
    ensureCurrentActorIdentity,
    ...poolActions,
    ...trashActions,
    enableProjectRealtimeSync: realtimeSyncStore.enableProjectRealtimeSync,
    fetchSharedProjectForJoin: realtimeSyncStore.fetchSharedProjectForJoin,
    finalizeJoinSharedProject: realtimeSyncStore.finalizeJoinSharedProject,
    setMyMemberForProject: realtimeSyncStore.setMyMemberForProject,
    rotateProjectInviteLink: realtimeSyncStore.rotateProjectInviteLink,
    stopProjectRealtimeSync: realtimeSyncStore.stopProjectRealtimeSync,
    startProjectRealtimeListener:
      realtimeSyncStore.startProjectRealtimeListener,
    startAllSharedProjectListeners:
      realtimeSyncStore.startAllSharedProjectListeners,
    stopAllSharedProjectListeners:
      realtimeSyncStore.stopAllSharedProjectListeners,
    flushProjectOutbox: realtimeSyncStore.flushProjectOutbox,
    flushAllSharedProjectsOutbox:
      realtimeSyncStore.flushAllSharedProjectsOutbox,
    approvePendingRemoteDeletes: realtimeSyncStore.approvePendingRemoteDeletes,
    rejectPendingRemoteDeletes: realtimeSyncStore.rejectPendingRemoteDeletes,
    isFirebaseConfigured: realtimeSyncStore.isFirebaseConfigured,
    hasBuiltInFirebaseConfig: realtimeSyncStore.hasBuiltInFirebaseConfig,
    getCustomFirebaseConfig: realtimeSyncStore.getCustomFirebaseConfig,
    saveCustomFirebaseConfig: realtimeSyncStore.saveCustomFirebaseConfig,
    clearCustomFirebaseConfig: realtimeSyncStore.clearCustomFirebaseConfig,
    getRealtimeSyncErrorCode: realtimeSyncStore.getRealtimeSyncErrorCode,
    setGoogleDriveAutoSync: googleDriveStore.setGoogleDriveAutoSync,
    syncGoogleDriveNow: googleDriveStore.syncGoogleDriveNow,
    pullGoogleDriveNow: googleDriveStore.pullGoogleDriveNow,
    disconnectGoogleDriveAccount: googleDriveStore.disconnectGoogleDriveAccount,
    tryBackgroundGoogleDriveSync: googleDriveStore.tryBackgroundGoogleDriveSync,
    getBuiltInGoogleClientId: googleDriveStore.getBuiltInGoogleClientId,
    hasBuiltInGoogleClientId: googleDriveStore.hasBuiltInGoogleClientId,
    getCustomGoogleClientId: googleDriveStore.getCustomGoogleClientId,
    saveGoogleClientId: googleDriveStore.saveGoogleClientId,
    getGoogleDriveErrorCode: googleDriveStore.getGoogleDriveErrorCode,
  }
})
