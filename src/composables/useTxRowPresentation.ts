import { computed } from 'vue'
import { isLightHexColor, isNeutralWhiteTint } from '@/core/theme'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import type {
  EntryTypeColorKey,
  ManagedCategory,
} from '@/stores/ledgerStore'

export interface TxMemberProfile {
  name: string
  color: string
  avatarText?: string
  image?: string
  isPool: boolean
}

export interface TxMemberIndicator extends TxMemberProfile {
  memberId: string
}

export interface TxPayerBreakdownItem {
  memberId: string
  amount: number
}

export interface TxShareBreakdownItem {
  memberId: string
  finalAmount: number
}

export interface TxCategoryOption {
  key: string
  label: string
  color: string
  icon?: string
}

export type TxTranslateFn = (
  key: string,
  params?: Record<string, unknown>,
) => string

export interface UseTxRowPresentationOptions {
  getCategories: () => readonly ManagedCategory[]
  getEntryTypeColors: () => Record<EntryTypeColorKey, string>
  getEntryTypeIcons: () => Record<EntryTypeColorKey, string>
  getProjectById: (projectId: string) => Project | null | undefined
  getActiveProject: () => Project | null | undefined
  isPoolCollection: (tx: Transaction) => boolean
  t: TxTranslateFn
}

/**
 * 依交易性質解析收支配色類型（繳公費優先於一般轉帳）
 */
export function resolveTxEntryType(
  tx: Transaction,
  isPoolCollection: (tx: Transaction) => boolean,
): EntryTypeColorKey {
  if (isPoolCollection(tx)) return 'pool'
  if (tx.type === 'refund') return 'refund'
  if (tx.type === 'transfer') return 'transfer'
  return 'expense'
}

export function isNonExpenseEntry(
  tx: Transaction,
  isPoolCollection: (tx: Transaction) => boolean,
): boolean {
  return resolveTxEntryType(tx, isPoolCollection) !== 'expense'
}

export function buildTxEntryRowStyle(
  entryTypeColor: string,
  categoryColor: string,
): Record<string, string> {
  return {
    '--tx-tint': entryTypeColor,
    '--tx-cat-tint': categoryColor,
  }
}

export function resolveTxPayerBreakdown(
  tx: Transaction,
): TxPayerBreakdownItem[] {
  if (!tx.splitConfig) return []
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (multi.length > 1) return multi
  return [{ memberId: tx.splitConfig.payerId, amount: tx.amount }]
}

export function resolveTxShareBreakdown(
  tx: Transaction,
): TxShareBreakdownItem[] {
  if (!tx.splitConfig) return []
  return tx.splitConfig.shares.filter((s) => s.finalAmount > 0)
}

export function resolveTxPayerIndicatorMembers(
  tx: Transaction,
  resolveMember: (memberId: string, projectId?: string) => TxMemberProfile,
): TxMemberIndicator[] {
  if (!tx.splitConfig) return []
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  const payerIds =
    multi.length > 1 ? multi.map((p) => p.memberId) : [tx.splitConfig.payerId]
  return payerIds.map((memberId) => ({
    memberId,
    ...resolveMember(memberId, tx.projectId),
  }))
}

export function resolveTxSplitIndicatorMembers(
  tx: Transaction,
  isPoolCollection: (tx: Transaction) => boolean,
  resolveMember: (memberId: string, projectId?: string) => TxMemberProfile,
): TxMemberIndicator[] {
  if (!tx.splitConfig) return []
  // 繳公費單筆合併帳目：右側顯示繳交成員小圈圈，一眼看出誰有繳公費
  if (isPoolCollection(tx)) {
    return resolveTxPayerIndicatorMembers(tx, resolveMember)
  }
  if (tx.type === 'transfer') return []
  const activeShares = tx.splitConfig.shares.filter((s) => s.finalAmount > 0)
  if (activeShares.length === 0) return []
  return activeShares.map((s) => ({
    memberId: s.memberId,
    ...resolveMember(s.memberId, tx.projectId),
  }))
}

export function resolvePoolDepositPayerLabel(
  tx: Transaction,
  getMemberName: (memberId: string, projectId?: string) => string,
  t: TxTranslateFn,
): string {
  if (!tx.splitConfig) return ''
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (multi.length > 1) {
    return t('project.memberCount', { count: multi.length })
  }
  return getMemberName(tx.splitConfig.payerId, tx.projectId)
}

export function resolveTxPayerBadgeText(
  tx: Transaction,
  isPoolCollection: (tx: Transaction) => boolean,
  getMemberName: (memberId: string, projectId?: string) => string,
  t: TxTranslateFn,
): string {
  if (!tx.splitConfig) return ''
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (isPoolCollection(tx)) {
    const toId = tx.splitConfig.shares[0]?.memberId ?? ''
    const toName = getMemberName(toId, tx.projectId)
    if (multi.length > 1) {
      return `${t('project.memberCount', { count: multi.length })} → ${toName}`
    }
    return `${getMemberName(tx.splitConfig.payerId, tx.projectId)} → ${toName}`
  }
  if (multi.length > 1) {
    return tx.type === 'refund'
      ? t('project.multiReceiverBadge', { count: multi.length })
      : t('project.multiPayerBadge', { count: multi.length })
  }
  return tx.type === 'refund'
    ? t('project.receivedByLabel', {
        name: getMemberName(tx.splitConfig.payerId, tx.projectId),
      })
    : t('project.paidByLabel', {
        name: getMemberName(tx.splitConfig.payerId, tx.projectId),
      })
}

export function resolveLastEditedByName(
  tx: Transaction,
  getProjectMemberName: (
    memberId: string,
    projectId?: string,
  ) => string | undefined,
): string | undefined {
  if (tx.lastEditedByMemberId) {
    const memberName = getProjectMemberName(
      tx.lastEditedByMemberId,
      tx.projectId,
    )?.trim()
    if (memberName) return memberName
  }
  return tx.lastEditedBy?.trim() || undefined
}

export function formatExpandedExchangeRate(rate: number): string {
  if (!Number.isFinite(rate)) return String(rate)
  return String(Number(rate.toFixed(3)))
}

export function resolveTxBaseCurrency(
  tx: Transaction,
  projectBaseCurrency: string | undefined,
  getProjectBaseCurrency: (projectId: string) => string | undefined,
): string | undefined {
  if (projectBaseCurrency) return projectBaseCurrency
  if (!tx.projectId) return undefined
  return getProjectBaseCurrency(tx.projectId)
}

/**
 * 交易明細列與展開詳情卡之顯示邏輯封裝
 */
export function useTxRowPresentation(options: UseTxRowPresentationOptions) {
  function resolveCategoryLabel(cat: ManagedCategory): string {
    if (cat.customLabel) return cat.customLabel
    const translated = options.t(`categories.${cat.key}`)
    return translated === `categories.${cat.key}` ? cat.key : translated
  }

  const allCategories = computed<TxCategoryOption[]>(() =>
    options.getCategories().map((cat) => ({
      key: cat.key,
      label: resolveCategoryLabel(cat),
      color: cat.color,
      icon: cat.icon,
    })),
  )

  function getCategoryLabel(key: string): string {
    const found = options.getCategories().find((c) => c.key === key)
    if (found) return resolveCategoryLabel(found)
    const translated = options.t(`categories.${key}`)
    if (translated !== `categories.${key}`) return translated
    return key.startsWith('custom_') ? options.t('categories.cat_other') : key
  }

  function getCategoryColor(key: string): string {
    return options.getCategories().find((c) => c.key === key)?.color ?? '#64748b'
  }

  function getCategoryIcon(key: string): string | undefined {
    return options.getCategories().find((c) => c.key === key)?.icon
  }

  function resolveProject(projectId?: string): Project | null | undefined {
    return projectId
      ? options.getProjectById(projectId)
      : options.getActiveProject()
  }

  function getMemberProfile(
    memberId: string,
    projectId?: string,
  ): TxMemberProfile {
    const proj = resolveProject(projectId)
    const member = proj?.members.find((m) => m.id === memberId)
    return {
      name: member?.name ?? memberId,
      color: member?.avatarColor ?? '#10b981',
      avatarText: member?.avatarText,
      image: member?.avatarImage,
      isPool: Boolean(member?.isPool || memberId.startsWith('pool_')),
    }
  }

  function getMemberName(memberId: string, projectId?: string): string {
    return getMemberProfile(memberId, projectId).name
  }

  function getLastEditedByName(tx: Transaction): string | undefined {
    return resolveLastEditedByName(tx, (memberId, projectId) =>
      resolveProject(projectId)?.members.find((m) => m.id === memberId)?.name,
    )
  }

  function isPoolDepositTx(tx: Transaction): boolean {
    return options.isPoolCollection(tx)
  }

  function resolveEntryType(tx: Transaction): EntryTypeColorKey {
    return resolveTxEntryType(tx, isPoolDepositTx)
  }

  function isNonExpense(tx: Transaction): boolean {
    return isNonExpenseEntry(tx, isPoolDepositTx)
  }

  function getEntryTypeColor(tx: Transaction): string {
    return options.getEntryTypeColors()[resolveEntryType(tx)]
  }

  function getEntryTypeIcon(tx: Transaction): string | undefined {
    return options.getEntryTypeIcons()[resolveEntryType(tx)]
  }

  function getEntryRowStyle(tx: Transaction): Record<string, string> {
    return buildTxEntryRowStyle(
      getEntryTypeColor(tx),
      getCategoryColor(tx.categoryKey),
    )
  }

  function isTintNeutral(tx: Transaction): boolean {
    return isNeutralWhiteTint(getEntryTypeColor(tx))
  }

  function isEntryIconLight(tx: Transaction): boolean {
    return isLightHexColor(getEntryTypeColor(tx))
  }

  function getPayerIndicatorMembers(tx: Transaction): TxMemberIndicator[] {
    return resolveTxPayerIndicatorMembers(tx, getMemberProfile)
  }

  function getSplitIndicatorMembers(tx: Transaction): TxMemberIndicator[] {
    return resolveTxSplitIndicatorMembers(
      tx,
      isPoolDepositTx,
      getMemberProfile,
    )
  }

  function getSplitIndicatorTooltip(tx: Transaction): string {
    const members = getSplitIndicatorMembers(tx)
    if (members.length === 0) return ''
    return options.t('project.splitIndicatorTooltip', {
      count: members.length,
      names: members.map((m) => m.name).join('、'),
    })
  }

  function getPoolDepositPayerLabel(tx: Transaction): string {
    return resolvePoolDepositPayerLabel(tx, getMemberName, options.t)
  }

  function getPayerBadgeText(tx: Transaction): string {
    return resolveTxPayerBadgeText(
      tx,
      isPoolDepositTx,
      getMemberName,
      options.t,
    )
  }

  function getPayerBreakdown(tx: Transaction): TxPayerBreakdownItem[] {
    return resolveTxPayerBreakdown(tx)
  }

  function getShareBreakdown(tx: Transaction): TxShareBreakdownItem[] {
    return resolveTxShareBreakdown(tx)
  }

  function getTxBaseCurrency(
    tx: Transaction,
    projectBaseCurrency?: string,
  ): string | undefined {
    return resolveTxBaseCurrency(
      tx,
      projectBaseCurrency,
      (projectId) => options.getProjectById(projectId)?.baseCurrency,
    )
  }

  return {
    allCategories,
    getCategoryLabel,
    getCategoryColor,
    getCategoryIcon,
    getMemberProfile,
    getMemberName,
    getLastEditedByName,
    isPoolDepositTx,
    resolveEntryType,
    isNonExpense,
    getEntryTypeColor,
    getEntryTypeIcon,
    getEntryRowStyle,
    isTintNeutral,
    isEntryIconLight,
    getPayerIndicatorMembers,
    getSplitIndicatorMembers,
    getSplitIndicatorTooltip,
    getPoolDepositPayerLabel,
    getPayerBadgeText,
    getPayerBreakdown,
    getShareBreakdown,
    getTxBaseCurrency,
    formatExpandedExchangeRate,
  }
}

export type TxRowPresentation = ReturnType<typeof useTxRowPresentation>
