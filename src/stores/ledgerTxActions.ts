import type { ComputedRef, Ref } from 'vue'
import {
  CURRENT_SCHEMA_VERSION,
  type FeeBreakdown,
  type Project,
  type SplitConfig,
  type Transaction,
  type TransactionType,
  type UserProfile,
} from '@/schemas/ledgerSchema'
import { saveTransactionToNormalVault } from '@/db/normalVaultDb'
import { assertSplitInvariant } from '@/core/splitInvariant'
import { sanitizeSplitConfigForMemory } from '@/stores/userPrefsStore'

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export interface CreateTransactionPayload {
  projectId?: string
  type?: TransactionType
  amount: number
  currency: string
  exchangeRateToBase?: number
  categoryKey: string
  date: string
  time?: string
  note?: string
  links?: string[]
  receiptImages?: string[]
  isReimbursable?: boolean
  feeBreakdown?: FeeBreakdown
  splitConfig?: SplitConfig
}

export interface RecordSettlementPayload {
  projectId: string
  fromMemberId: string
  toMemberId: string
  amount: number
  currency: string
  exchangeRateToBase?: number
  date: string
  time?: string
  note?: string
}

export interface LedgerTxActionsContext {
  projects: Ref<Project[]>
  transactions: Ref<Transaction[]>
  activeProject: ComputedRef<Project | null>
  activeProjects: ComputedRef<Project[]>
  lastExpenseProjectId: Ref<string | null>
  lastCurrencyByProject: Ref<Record<string, string>>
  lastSplitByProject: Ref<Record<string, SplitConfig>>
  userProfile: Ref<UserProfile>
  saveUserPrefs: () => void
  getEffectiveExchangeRate: (from: string, to: string) => number | null
  enqueueAndFlushProjectChange: (
    projectId: string | undefined,
    entityType: 'project' | 'transaction',
    entityId: string,
    updatedAt: number,
  ) => Promise<void>
  markGoogleDriveDirty: () => void
}

export function createLedgerTxActions(ctx: LedgerTxActionsContext) {
  function getLatestExpenseTx(projectId?: string): Transaction | null {
    const activeSet = new Set(ctx.activeProjects.value.map((p) => p.id))
    let best: Transaction | null = null
    for (const tx of ctx.transactions.value) {
      if (tx.isDeleted || tx.type === 'transfer' || !tx.projectId) continue
      if (projectId) {
        if (tx.projectId !== projectId) continue
      } else if (!activeSet.has(tx.projectId)) {
        continue
      }
      if (
        !best ||
        tx.updatedAt > best.updatedAt ||
        (tx.updatedAt === best.updatedAt && tx.date > best.date)
      ) {
        best = tx
      }
    }
    return best
  }

  function getLastExpenseProject(): Project | null {
    const list = ctx.activeProjects.value
    if (list.length === 0) return null
    if (ctx.lastExpenseProjectId.value) {
      const remembered = list.find((p) => p.id === ctx.lastExpenseProjectId.value)
      if (remembered) return remembered
    }
    const latestTx = getLatestExpenseTx()
    if (latestTx) {
      const fromTx = list.find((p) => p.id === latestTx.projectId)
      if (fromTx) return fromTx
    }
    if (
      ctx.activeProject.value &&
      list.some((p) => p.id === ctx.activeProject.value?.id)
    ) {
      return ctx.activeProject.value
    }
    return list[0] ?? null
  }

  function getProjectLastCurrency(
    projectId: string,
    fallbackCurrency: string,
  ): string {
    const remembered = ctx.lastCurrencyByProject.value[projectId]
    if (remembered && /^[A-Z]{3}$/.test(remembered)) {
      return remembered
    }
    const latestTx = getLatestExpenseTx(projectId)
    if (latestTx && /^[A-Z]{3}$/.test(latestTx.currency.trim().toUpperCase())) {
      return latestTx.currency.trim().toUpperCase()
    }
    return fallbackCurrency.trim().toUpperCase()
  }

  function getProjectLastSplitConfig(projectId: string): SplitConfig | null {
    const proj = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!proj) return null
    const latestSplitConfig = getLatestExpenseTx(projectId)?.splitConfig
    const raw =
      ctx.lastSplitByProject.value[projectId] ??
      (latestSplitConfig ? sanitizeSplitConfigForMemory(latestSplitConfig) : null)
    if (!raw) return null
    const memberIds = new Set(proj.members.map((m) => m.id))
    const validShares = raw.shares.filter((s) => memberIds.has(s.memberId))
    if (validShares.length === 0) return null
    const resolvedPayerId = memberIds.has(raw.payerId)
      ? raw.payerId
      : proj.defaultPayerId && memberIds.has(proj.defaultPayerId)
        ? proj.defaultPayerId
        : proj.members[0]?.id ?? raw.payerId
    return {
      payerId: resolvedPayerId,
      mode: raw.mode,
      shares: validShares.map((s) => ({ ...s })),
    }
  }

  /** 當使用者主動切換「公費優先墊付」或在設定頁改「預設墊付人」時，同步更新該專案記憶之墊付人 */
  function syncRememberedPayerForProject(
    projectId: string,
    nextPayerId: string | undefined,
  ): void {
    if (!projectId || !nextPayerId) return
    const base = getProjectLastSplitConfig(projectId)
    if (!base) return
    if (ctx.lastSplitByProject.value[projectId]?.payerId === nextPayerId) return
    ctx.lastSplitByProject.value = {
      ...ctx.lastSplitByProject.value,
      [projectId]: {
        ...base,
        payerId: nextPayerId,
      },
    }
    ctx.saveUserPrefs()
  }

  function resolveCurrentEditor(projectId?: string): {
    name?: string
    memberId?: string
  } {
    if (projectId) {
      const proj = ctx.projects.value.find((p) => p.id === projectId)
      const myId = proj?.syncMeta?.myMemberId || proj?.defaultPayerId
      const member = myId ? proj?.members.find((m) => m.id === myId) : undefined
      const memberName = member?.name?.trim()
      if (member && memberName) {
        return {
          name: memberName.slice(0, 50),
          memberId: member.id,
        }
      }
    }
    const profileName = ctx.userProfile.value.displayName.trim()
    return profileName ? { name: profileName.slice(0, 50) } : {}
  }

  async function addTransaction(
    payload: CreateTransactionPayload,
  ): Promise<Transaction> {
    const now = Date.now()
    const cleanLinks =
      payload.links && payload.links.length > 0
        ? payload.links.slice(0, 3)
        : undefined
    const cleanImages =
      payload.receiptImages && payload.receiptImages.length > 0
        ? payload.receiptImages.slice(0, 3)
        : undefined
    const editor = resolveCurrentEditor(payload.projectId)

    const tx: Transaction = {
      id: generateUuid(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      projectId: payload.projectId,
      vaultLevel: 'normal',
      type: payload.type ?? 'expense',
      amount: payload.amount,
      currency: payload.currency.trim().toUpperCase(),
      exchangeRateToBase: payload.exchangeRateToBase ?? 1,
      categoryKey: payload.categoryKey,
      date: payload.date,
      time: payload.time && payload.time.trim() !== '' ? payload.time : '00:00',
      updatedAt: now,
      note: payload.note?.trim() || undefined,
      links: cleanLinks,
      receiptImages: cleanImages,
      isReimbursable: payload.isReimbursable,
      ...(editor.name ? { lastEditedBy: editor.name } : {}),
      ...(editor.memberId ? { lastEditedByMemberId: editor.memberId } : {}),
      ...(payload.feeBreakdown ? { feeBreakdown: payload.feeBreakdown } : {}),
      splitConfig: payload.splitConfig,
    }

    assertSplitInvariant(tx)
    const saved = await saveTransactionToNormalVault(tx)
    ctx.transactions.value = [saved, ...ctx.transactions.value]
    try {
      await ctx.enqueueAndFlushProjectChange(
        saved.projectId,
        'transaction',
        saved.id,
        saved.updatedAt,
      )
    } catch (err) {
      console.warn('[ClearBill] 交易已儲存至本機，但寫入即時同步佇列失敗', err)
    }
    ctx.markGoogleDriveDirty()
    return saved
  }

  async function recordSettlementPayment(
    payload: RecordSettlementPayload,
  ): Promise<Transaction> {
    const proj = ctx.projects.value.find((p) => p.id === payload.projectId)
    const payCurrency = payload.currency.trim().toUpperCase()
    const baseCurrency = proj?.baseCurrency.trim().toUpperCase() ?? payCurrency
    const resolvedRate =
      payload.exchangeRateToBase && payload.exchangeRateToBase > 0
        ? payload.exchangeRateToBase
        : payCurrency === baseCurrency
          ? 1
          : ctx.getEffectiveExchangeRate(payCurrency, baseCurrency)
    if (
      resolvedRate === null ||
      !Number.isFinite(resolvedRate) ||
      resolvedRate <= 0
    ) {
      throw new Error('ERR_EXCHANGE_RATE_REQUIRED')
    }
    const effectiveRate = resolvedRate

    return addTransaction({
      projectId: payload.projectId,
      type: 'transfer',
      amount: payload.amount,
      currency: payCurrency,
      exchangeRateToBase: effectiveRate,
      categoryKey: 'cat_settlement',
      date: payload.date,
      time: payload.time || '00:00',
      note: payload.note,
      splitConfig: {
        payerId: payload.fromMemberId,
        mode: 'custom_plus_equal',
        shares: [
          {
            memberId: payload.toMemberId,
            finalAmount: payload.amount,
            customAmount: payload.amount,
            isIncludedInRemainder: false,
          },
        ],
      },
    })
  }

  async function updateTransaction(
    id: string,
    payload: CreateTransactionPayload,
  ): Promise<Transaction | null> {
    const existing = ctx.transactions.value.find((tx) => tx.id === id)
    if (!existing) return null

    const cleanLinks =
      payload.links && payload.links.length > 0
        ? payload.links.slice(0, 3)
        : undefined
    const cleanImages =
      payload.receiptImages && payload.receiptImages.length > 0
        ? payload.receiptImages.slice(0, 3)
        : undefined

    const editor = resolveCurrentEditor(
      payload.projectId ?? existing.projectId,
    )

    const updated: Transaction = {
      ...existing,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      projectId: payload.projectId,
      type: payload.type ?? existing.type,
      amount: payload.amount,
      currency: payload.currency.trim().toUpperCase(),
      exchangeRateToBase:
        payload.exchangeRateToBase ?? existing.exchangeRateToBase,
      categoryKey: payload.categoryKey,
      date: payload.date,
      time: payload.time && payload.time.trim() !== '' ? payload.time : '00:00',
      updatedAt: Date.now(),
      note: payload.note?.trim() || undefined,
      links: cleanLinks,
      receiptImages: cleanImages,
      isReimbursable: payload.isReimbursable,
      lastEditedBy: editor.name ?? existing.lastEditedBy,
      lastEditedByMemberId: editor.name
        ? editor.memberId
        : existing.lastEditedByMemberId,
      feeBreakdown: payload.feeBreakdown,
      splitConfig: payload.splitConfig,
    }

    assertSplitInvariant(updated)
    const saved = await saveTransactionToNormalVault(updated)
    ctx.transactions.value = ctx.transactions.value.map((tx) =>
      tx.id === id ? saved : tx,
    )
    try {
      await ctx.enqueueAndFlushProjectChange(
        saved.projectId,
        'transaction',
        saved.id,
        saved.updatedAt,
      )
    } catch (err) {
      console.warn('[ClearBill] 交易修改已儲存至本機，但寫入即時同步佇列失敗', err)
    }
    ctx.markGoogleDriveDirty()
    return saved
  }

  return {
    getLastExpenseProject,
    getProjectLastCurrency,
    getProjectLastSplitConfig,
    syncRememberedPayerForProject,
    addTransaction,
    recordSettlementPayment,
    updateTransaction,
  }
}
