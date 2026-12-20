import { computed, toRaw, type ComputedRef, type Ref } from 'vue'
import type {
  LedgerBackup,
  Project,
  Transaction,
  UserProfile,
} from '@/schemas/ledgerSchema'
import type { ManagedCategory } from '@/schemas/userPrefsSchema'
import {
  enqueueSyncOutbox,
  normalVaultDb,
  runNormalVaultWriteTransaction,
} from '@/db/normalVaultDb'
import {
  migrateLoadedLedgerRecords,
  type QuarantinedRecord,
} from '@/core/migrationEngine'
import type { CurrentActorIdentity } from '@/core/memberBinding'
import {
  collectRealtimeOutboxEntriesFromMerge,
  createLedgerBackupPayload,
  createSingleProjectBackupPayload,
  parseAndMergeLedgerBackup,
  type LedgerMergeStats,
} from '@/core/backupMergeEngine'
import type { CreateProjectPayload } from '@/stores/ledgerCrudActions'
import type {
  CreateTransactionPayload,
  RecordSettlementPayload,
} from '@/stores/ledgerTxActions'

export interface LedgerPersistenceActionsContext {
  projects: Ref<Project[]>
  transactions: Ref<Transaction[]>
  quarantinedRecords: Ref<QuarantinedRecord[]>
  activeProjectId: Ref<string | null>
  isLoaded: Ref<boolean>
  initError: Ref<string | null>
  isStoragePersisted: Ref<boolean>
  allNonDeletedProjects: ComputedRef<Project[]>
  activeProjects: ComputedRef<Project[]>
  visibleTransactions: ComputedRef<Transaction[]>
  categories: Ref<ManagedCategory[]>
  userProfile: Ref<UserProfile>
  projectOrder: Ref<string[]>
  projectOrderUpdatedAt: Ref<number>
  activeProjectStorageKey: string
  persistActiveProjectId: (id: string | null) => void
  ensureCurrentActorIdentity: () => Promise<CurrentActorIdentity>
  migrateLegacyProjectViews: (projects: Project[]) => void
  saveUserPrefs: () => void
  refreshOutboxCounts: () => Promise<void>
  isProjectRealtimeSynced: (projectId: string) => boolean
  flushProjectOutbox: (projectId: string) => Promise<void>
  createProject: (payload: CreateProjectPayload) => Promise<Project>
  addTransaction: (payload: CreateTransactionPayload) => Promise<Transaction>
  recordSettlementPayment: (
    payload: RecordSettlementPayload,
  ) => Promise<Transaction>
  toPlainClone: <T>(value: T) => T
}

export function createLedgerPersistenceActions(
  ctx: LedgerPersistenceActionsContext,
) {
  async function initFromIndexedDb(): Promise<void> {
    if (ctx.isLoaded.value) return
    ctx.initError.value = null
    void ctx.ensureCurrentActorIdentity()
    try {
      const [rawProjects, rawTransactions] = await Promise.all([
        normalVaultDb.projects.toArray(),
        normalVaultDb.transactions.toArray(),
      ])
      const migrated = migrateLoadedLedgerRecords(rawProjects, rawTransactions)
      ctx.projects.value = migrated.projects
      ctx.transactions.value = migrated.transactions
      ctx.quarantinedRecords.value = migrated.quarantined
      ctx.migrateLegacyProjectViews(migrated.projects)

      if (migrated.quarantined.length > 0) {
        console.warn(
          `[ClearBill] 載入本機資料庫時隔離了 ${migrated.quarantined.length} 筆無法遷移的異常紀錄`,
          migrated.quarantined.map((item) => ({
            entityType: item.entityType,
            id: item.id,
            error: item.error,
          })),
        )
      }

      // 若有舊版（如 v0）資料完成升級，靜默回寫 IndexedDB 完成落盤遷移（不改動既有 updatedAt）
      if (
        migrated.upgradedProjects.length > 0 ||
        migrated.upgradedTransactions.length > 0
      ) {
        await Promise.all([
          migrated.upgradedProjects.length > 0
            ? normalVaultDb.projects.bulkPut(migrated.upgradedProjects)
            : Promise.resolve(),
          migrated.upgradedTransactions.length > 0
            ? normalVaultDb.transactions.bulkPut(migrated.upgradedTransactions)
            : Promise.resolve(),
        ]).catch((err) => {
          console.warn(
            '[ClearBill] 回寫遷移後之本機資料失敗，下次啟動將重新遷移',
            err,
          )
        })
      }

      await ctx.refreshOutboxCounts()

      let savedId: string | null = null
      if (typeof window !== 'undefined') {
        try {
          savedId = window.localStorage.getItem(ctx.activeProjectStorageKey)
        } catch {
          // 忽略私密瀏覽或停用儲存空間之例外
        }
      }
      const savedStillActive = savedId
        ? migrated.projects.find((p) => p.id === savedId && !p.isDeleted)
        : undefined
      const fallbackActive = migrated.projects
        .filter((p) => !p.isDeleted && p.isActive)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]

      ctx.activeProjectId.value =
        savedStillActive?.id ?? fallbackActive?.id ?? null
    } catch (err) {
      ctx.initError.value = err instanceof Error ? err.message : String(err)
      console.error('[ClearBill] 讀取本機 IndexedDB 失敗', err)
    } finally {
      ctx.isLoaded.value = true
    }
  }

  function setStoragePersisted(persisted: boolean): void {
    ctx.isStoragePersisted.value = persisted
  }

  async function createDemoProject(labels: {
    projectName: string
    members: [string, string, string]
    hotelNote: string
    dinnerNote: string
    shoppingNote: string
    taxRefundNote: string
    repaymentNote: string
  }): Promise<Project> {
    const proj = await ctx.createProject({
      name: labels.projectName,
      baseCurrency: 'TWD',
      memberNames: labels.members,
      defaultSplitMode: 'equal',
    })

    const [m1, m2, m3] = proj.members
    const today = new Date()
    const fmtDate = (offsetDays: number) => {
      const d = new Date(today.getTime() - offsetDays * 86400000)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }

    // 1. 住宿（台幣，m1 墊付，三人均攤）
    await ctx.addTransaction({
      projectId: proj.id,
      type: 'expense',
      amount: 9600,
      currency: 'TWD',
      exchangeRateToBase: 1,
      categoryKey: 'cat_lodging',
      date: fmtDate(2),
      time: '15:00',
      note: labels.hotelNote,
      splitConfig: {
        payerId: m1.id,
        mode: 'equal',
        shares: [
          {
            memberId: m1.id,
            finalAmount: 3200,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m2.id,
            finalAmount: 3200,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m3.id,
            finalAmount: 3200,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
        ],
      },
    })

    // 2. 燒肉晚餐（日圓外幣，m2 墊付，混合拆帳：m3 多點酒 2000，其餘均攤）
    await ctx.addTransaction({
      projectId: proj.id,
      type: 'expense',
      amount: 14000,
      currency: 'JPY',
      exchangeRateToBase: 0.215,
      categoryKey: 'cat_food',
      date: fmtDate(1),
      time: '19:30',
      note: labels.dinnerNote,
      splitConfig: {
        payerId: m2.id,
        mode: 'custom_plus_equal',
        shares: [
          {
            memberId: m1.id,
            finalAmount: 4000,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m2.id,
            finalAmount: 4000,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m3.id,
            finalAmount: 6000,
            customAmount: 2000,
            isIncludedInRemainder: true,
          },
        ],
      },
    })

    // 3. 藥妝購物（日圓，m1 墊付，m1 與 m2 平分）
    await ctx.addTransaction({
      projectId: proj.id,
      type: 'expense',
      amount: 10000,
      currency: 'JPY',
      exchangeRateToBase: 0.215,
      categoryKey: 'cat_shopping',
      date: fmtDate(0),
      time: '14:20',
      note: labels.shoppingNote,
      splitConfig: {
        payerId: m1.id,
        mode: 'equal',
        shares: [
          {
            memberId: m1.id,
            finalAmount: 5000,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m2.id,
            finalAmount: 5000,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m3.id,
            finalAmount: 0,
            customAmount: 0,
            isIncludedInRemainder: false,
          },
        ],
      },
    })

    // 4. 退稅退款（日圓退款，退給 m1，m1 與 m2 平分）
    await ctx.addTransaction({
      projectId: proj.id,
      type: 'refund',
      amount: 1000,
      currency: 'JPY',
      exchangeRateToBase: 0.215,
      categoryKey: 'cat_shopping',
      date: fmtDate(0),
      time: '14:35',
      note: labels.taxRefundNote,
      splitConfig: {
        payerId: m1.id,
        mode: 'equal',
        shares: [
          {
            memberId: m1.id,
            finalAmount: 500,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m2.id,
            finalAmount: 500,
            customAmount: 0,
            isIncludedInRemainder: true,
          },
          {
            memberId: m3.id,
            finalAmount: 0,
            customAmount: 0,
            isIncludedInRemainder: false,
          },
        ],
      },
    })

    // 5. 部分還款範例（m3 先轉給 m1 2000）
    await ctx.recordSettlementPayment({
      projectId: proj.id,
      fromMemberId: m3.id,
      toMemberId: m1.id,
      amount: 2000,
      currency: 'TWD',
      date: fmtDate(0),
      note: labels.repaymentNote,
    })

    return proj
  }

  function cloneProjectsForBackup(list: Project[]): Project[] {
    return ctx.toPlainClone(list)
  }

  function cloneTransactionsForBackup(list: Transaction[]): Transaction[] {
    return ctx.toPlainClone(list)
  }

  /** 本機儲存空間與圖片體積概覽（協助使用者掌握備份體積與圖片占用） */
  const storageUsageStats = computed(() => {
    let receiptImageCount = 0
    let receiptBytes = 0
    let avatarAndCoverCount = 0
    let avatarAndCoverBytes = 0

    for (const tx of ctx.transactions.value) {
      if (tx.receiptImages) {
        for (const img of tx.receiptImages) {
          receiptImageCount += 1
          receiptBytes += img.length
        }
      }
    }
    for (const proj of ctx.projects.value) {
      if (proj.cardCoverImage) {
        avatarAndCoverCount += 1
        avatarAndCoverBytes += proj.cardCoverImage.length
      }
      for (const m of proj.members) {
        if (m.avatarImage) {
          avatarAndCoverCount += 1
          avatarAndCoverBytes += m.avatarImage.length
        }
      }
    }
    if (ctx.userProfile.value.avatarImage) {
      avatarAndCoverCount += 1
      avatarAndCoverBytes += ctx.userProfile.value.avatarImage.length
    }

    const totalImageBytes = receiptBytes + avatarAndCoverBytes
    return {
      projectCount: ctx.allNonDeletedProjects.value.length,
      transactionCount: ctx.visibleTransactions.value.length,
      receiptImageCount,
      receiptBytes,
      avatarAndCoverCount,
      avatarAndCoverBytes,
      totalImageCount: receiptImageCount + avatarAndCoverCount,
      totalImageBytes,
    }
  })

  function exportLedgerBackup(options?: {
    omitReceiptImages?: boolean
  }): LedgerBackup {
    // 若略過收據圖片，先剔除 receiptImages 再深拷貝，避免白白複製大量 base64 圖片資料
    const clonedTxs = options?.omitReceiptImages
      ? ctx.transactions.value.map((tx) => {
          const rawTx = toRaw(tx)
          if (rawTx.receiptImages) {
            const { receiptImages: _ignored, ...rest } = rawTx
            return ctx.toPlainClone(rest)
          }
          return ctx.toPlainClone(rawTx)
        })
      : cloneTransactionsForBackup(ctx.transactions.value)
    return createLedgerBackupPayload(
      cloneProjectsForBackup(ctx.projects.value),
      clonedTxs,
      Date.now(),
      ctx.toPlainClone(ctx.categories.value),
      ctx.toPlainClone(ctx.userProfile.value),
      ctx.toPlainClone(ctx.projectOrder.value),
      ctx.projectOrderUpdatedAt.value || undefined,
    )
  }

  function exportProjectBackup(projectId: string): LedgerBackup | null {
    const target = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!target) return null
    const clonedProject = cloneProjectsForBackup([target])[0]
    const clonedTxs = cloneTransactionsForBackup(
      ctx.transactions.value.filter((tx) => tx.projectId === projectId),
    )
    return createSingleProjectBackupPayload(
      clonedProject,
      clonedTxs,
      ctx.toPlainClone(ctx.categories.value),
    )
  }

  async function importAndMergeLedgerBackup(
    raw: string | unknown,
  ): Promise<LedgerMergeStats> {
    const merged = parseAndMergeLedgerBackup(
      {
        projects: cloneProjectsForBackup(ctx.projects.value),
        transactions: cloneTransactionsForBackup(ctx.transactions.value),
        categories: ctx.toPlainClone(ctx.categories.value),
        userProfile: ctx.toPlainClone(ctx.userProfile.value),
        projectOrder: ctx.toPlainClone(ctx.projectOrder.value),
        projectOrderUpdatedAt: ctx.projectOrderUpdatedAt.value || undefined,
      },
      raw,
    )

    // parseAndMergeLedgerBackup 之輸入與 Zod 驗證後匯入資料皆已為純淨物件，不需二次全量深拷貝；
    // 先寫入 IndexedDB 再交由 Vue ref 包裹，確保 bulkPut 過程不含任何 Reactive Proxy。
    const plainProjects = merged.projects
    const plainTransactions = merged.transactions

    await runNormalVaultWriteTransaction(async () => {
      if (plainProjects.length > 0) {
        await normalVaultDb.projects.bulkPut(plainProjects)
      }
      if (plainTransactions.length > 0) {
        await normalVaultDb.transactions.bulkPut(plainTransactions)
      }
    })

    ctx.projects.value = plainProjects
    ctx.transactions.value = plainTransactions
    ctx.migrateLegacyProjectViews(plainProjects)

    let prefsChanged = false
    if (merged.categories.length > 0) {
      ctx.categories.value = merged.categories
      prefsChanged = true
    }
    if (merged.userProfileUpdated && merged.userProfile) {
      ctx.userProfile.value = merged.userProfile
      prefsChanged = true
    }
    if (merged.projectOrderUpdated && merged.projectOrder) {
      ctx.projectOrder.value = merged.projectOrder
      if (merged.projectOrderUpdatedAt !== undefined) {
        ctx.projectOrderUpdatedAt.value = merged.projectOrderUpdatedAt
      }
      prefsChanged = true
    }
    if (prefsChanged) {
      ctx.saveUserPrefs()
    }

    if (!ctx.activeProjectId.value && ctx.activeProjects.value.length > 0) {
      ctx.activeProjectId.value = ctx.activeProjects.value[0].id
      ctx.persistActiveProjectId(ctx.activeProjectId.value)
    }

    // 匯入備份或 Google Drive 合併後，將屬於即時共享專案的變更項目補排進 Firestore Outbox，
    // 確保離線／跨裝置帶入的新交易與專案更新能同步給其他協作成員，避免資料分歧。
    const outboxEntries = collectRealtimeOutboxEntriesFromMerge(merged).filter(
      (entry) => ctx.isProjectRealtimeSynced(entry.projectId),
    )
    if (outboxEntries.length > 0) {
      const affectedProjectIds = new Set<string>()
      for (const entry of outboxEntries) {
        await enqueueSyncOutbox(
          entry.projectId,
          entry.entityType,
          entry.entityId,
          entry.updatedAt,
        )
        affectedProjectIds.add(entry.projectId)
      }
      await ctx.refreshOutboxCounts()
      for (const projectId of affectedProjectIds) {
        void ctx.flushProjectOutbox(projectId)
      }
    }

    return merged.stats
  }

  return {
    initFromIndexedDb,
    setStoragePersisted,
    createDemoProject,
    storageUsageStats,
    exportLedgerBackup,
    exportProjectBackup,
    importAndMergeLedgerBackup,
  }
}
