import type { Transaction } from '@/schemas/ledgerSchema'
import { fromMinorUnits, toMinorUnits } from '@/core/currency'
import { computeTxLedgerBreakdown } from '@/core/memberLedger'

export interface CategoryStatItem {
  categoryKey: string
  /** 換算為專案基準幣別後之淨支出金額（已扣除退款） */
  amount: number
  /** 佔總正淨支出之百分比（0 ~ 100，保留一位小數） */
  percentage: number
  /** 該分類之交易筆數（含支出與退款） */
  count: number
}

export interface CategoryStatsResult {
  currency: string
  /** 扣除退款後之專案淨消費總額 */
  totalNetExpense: number
  /** 供圓餅圖顯示之正值分類加總 */
  positiveChartTotal: number
  /** 依金額由高到低排序之分類統計（僅含淨額 > 0 之分類供圓餅圖繪製） */
  items: CategoryStatItem[]
}

/**
 * 計算專案各消費分類的淨支出結構（純 TypeScript 函式）
 * - 自動忽略已軟刪除（isDeleted）與還款轉帳（transfer）
 * - 依 exchangeRateToBase 換算為專案基準幣別之最小整數單位，確保與結算引擎零誤差
 * - 支援退款（refund）沖銷同分類支出
 */
export function calculateCategoryStats(
  transactions: Transaction[],
  baseCurrency = 'TWD',
  filterMemberIds?: ReadonlySet<string>,
): CategoryStatsResult {
  const currency = baseCurrency.trim().toUpperCase()
  const unitByCategory = new Map<string, number>()
  const countByCategory = new Map<string, number>()
  let totalNetUnits = 0

  if (filterMemberIds && filterMemberIds.size === 0) {
    return {
      currency,
      totalNetExpense: 0,
      positiveChartTotal: 0,
      items: [],
    }
  }

  for (const tx of transactions) {
    if (tx.isDeleted) continue
    if (tx.type !== 'expense' && tx.type !== 'refund') continue

    // 與 settleUpEngine / memberLedger 共用同一套拆解與四捨五入邏輯（整筆 origShareTotal * rate 一次換算），
    // 確保各分類加總與專案總支出嚴格一致、不因逐人四捨五入產生尾差
    let signedUnits = 0
    if (tx.splitConfig && tx.splitConfig.shares.length > 0) {
      const breakdown = computeTxLedgerBreakdown(tx, currency)
      if (!breakdown) continue
      if (filterMemberIds) {
        let matchedUnits = 0
        let hasMatchedMember = false
        for (const [mid, units] of breakdown.shareUnitsByMember.entries()) {
          if (filterMemberIds.has(mid) && units > 0) {
            matchedUnits += units
            hasMatchedMember = true
          }
        }
        if (!hasMatchedMember) continue
        signedUnits = breakdown.direction * matchedUnits
      } else {
        signedUnits = breakdown.direction * breakdown.totalShareUnits
      }
    } else {
      if (filterMemberIds) continue
      const rate =
        Number.isFinite(tx.exchangeRateToBase) && tx.exchangeRateToBase > 0
          ? tx.exchangeRateToBase
          : 1
      const direction = tx.type === 'refund' ? -1 : 1
      signedUnits = direction * toMinorUnits(tx.amount * rate, currency)
    }

    totalNetUnits += signedUnits
    unitByCategory.set(
      tx.categoryKey,
      (unitByCategory.get(tx.categoryKey) ?? 0) + signedUnits,
    )
    countByCategory.set(
      tx.categoryKey,
      (countByCategory.get(tx.categoryKey) ?? 0) + 1,
    )
  }

  const positiveEntries: Array<{
    categoryKey: string
    units: number
    count: number
  }> = []
  let positiveTotalUnits = 0

  for (const [categoryKey, units] of unitByCategory.entries()) {
    if (units > 0) {
      positiveTotalUnits += units
      positiveEntries.push({
        categoryKey,
        units,
        count: countByCategory.get(categoryKey) ?? 0,
      })
    }
  }

  positiveEntries.sort((a, b) => {
    if (b.units !== a.units) return b.units - a.units
    return a.categoryKey.localeCompare(b.categoryKey)
  })

  const items: CategoryStatItem[] = positiveEntries.map((entry) => ({
    categoryKey: entry.categoryKey,
    amount: fromMinorUnits(entry.units, currency),
    percentage:
      positiveTotalUnits > 0
        ? Number(((entry.units / positiveTotalUnits) * 100).toFixed(1))
        : 0,
    count: entry.count,
  }))

  return {
    currency,
    totalNetExpense: fromMinorUnits(totalNetUnits, currency),
    positiveChartTotal: fromMinorUnits(positiveTotalUnits, currency),
    items,
  }
}
