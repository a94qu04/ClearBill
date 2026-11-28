import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/schemas/ledgerSchema'
import { calculateCategoryStats } from '@/core/categoryStats'
import {
  applySettlementRatesToTransactions,
  calculateSettleUp,
} from '@/core/settleUpEngine'

function makeExpense(overrides: Partial<Transaction>): Transaction {
  return {
    schemaVersion: 1,
    id: overrides.id ?? 'tx-1',
    projectId: 'proj-1',
    vaultLevel: 'normal',
    type: 'expense',
    amount: 1000,
    currency: 'KRW',
    exchangeRateToBase: 1,
    categoryKey: 'cat_shopping',
    note: '',
    date: '2026-11-01',
    time: '12:00',
    updatedAt: 1,
    isDeleted: false,
    ...overrides,
  }
}

describe('categoryStats 與 settleUpEngine 金額換算一致性', () => {
  it('多人均攤小額外幣跨幣結算時，分類加總與淨支出應嚴格等於專案總支出', () => {
    // 重現 ₩999 (購物) + ₩564 (日用) = ₩1,563，5 人均攤、以 1 KRW = 0.025 TWD 結算
    // 舊版逐 share 四捨五入會造成 ₩999 -> 5*5=25 或 4*5=20、₩564 -> 5*3=15 或 2*5=10 與整筆換算脫鉤
    const members = ['m1', 'm2', 'm3', 'm4', 'm5']
    const shoppingTx = makeExpense({
      id: 'tx-shopping',
      amount: 999,
      currency: 'KRW',
      exchangeRateToBase: 1,
      categoryKey: 'cat_shopping',
      splitConfig: {
        mode: 'equal',
        payerId: 'm1',
        shares: [
          { memberId: 'm1', finalAmount: 200 },
          { memberId: 'm2', finalAmount: 200 },
          { memberId: 'm3', finalAmount: 200 },
          { memberId: 'm4', finalAmount: 200 },
          { memberId: 'm5', finalAmount: 199 },
        ],
      },
    })
    const dailyTx = makeExpense({
      id: 'tx-daily',
      amount: 564,
      currency: 'KRW',
      exchangeRateToBase: 1,
      categoryKey: 'cat_daily',
      splitConfig: {
        mode: 'equal',
        payerId: 'm1',
        shares: [
          { memberId: 'm1', finalAmount: 113 },
          { memberId: 'm2', finalAmount: 113 },
          { memberId: 'm3', finalAmount: 113 },
          { memberId: 'm4', finalAmount: 113 },
          { memberId: 'm5', finalAmount: 112 },
        ],
      },
    })

    // 測試多種容易觸發逐人四捨五入尾差的匯率（如 0.022 / 0.0249 / 0.025）
    for (const rate of [0.022, 0.0249, 0.025, 0.0235]) {
      const effectiveTxs = applySettlementRatesToTransactions(
        [shoppingTx, dailyTx],
        'TWD',
        undefined,
        'KRW',
        rate,
      )
      const settle = calculateSettleUp([shoppingTx, dailyTx], 'TWD', members, {
        projectBaseCurrency: 'KRW',
        baseToSettlementRate: rate,
      })
      const stats = calculateCategoryStats(effectiveTxs, 'TWD')

      const sumOfCategories = stats.items.reduce((acc, item) => acc + item.amount, 0)
      expect(stats.totalNetExpense).toBe(settle.totalProjectExpense)
      expect(stats.positiveChartTotal).toBe(settle.totalProjectExpense)
      expect(sumOfCategories).toBe(settle.totalProjectExpense)
    }
  })

  it('應正確扣除同分類退款並忽略已刪除與轉帳交易', () => {
    const txs: Transaction[] = [
      makeExpense({
        id: 'tx-1',
        amount: 500,
        currency: 'TWD',
        categoryKey: 'cat_food',
        splitConfig: {
          mode: 'equal',
          payerId: 'm1',
          shares: [
            { memberId: 'm1', finalAmount: 250 },
            { memberId: 'm2', finalAmount: 250 },
          ],
        },
      }),
      makeExpense({
        id: 'tx-2',
        type: 'refund',
        amount: 100,
        currency: 'TWD',
        categoryKey: 'cat_food',
        splitConfig: {
          mode: 'equal',
          payerId: 'm1',
          shares: [
            { memberId: 'm1', finalAmount: 50 },
            { memberId: 'm2', finalAmount: 50 },
          ],
        },
      }),
      makeExpense({
        id: 'tx-3',
        type: 'transfer',
        amount: 200,
        currency: 'TWD',
        categoryKey: 'cat_settlement',
        splitConfig: {
          mode: 'custom_plus_equal',
          payerId: 'm2',
          shares: [{ memberId: 'm1', finalAmount: 200 }],
        },
      }),
      makeExpense({
        id: 'tx-4',
        amount: 999,
        currency: 'TWD',
        categoryKey: 'cat_other',
        isDeleted: true,
      }),
    ]

    const stats = calculateCategoryStats(txs, 'TWD')
    const settle = calculateSettleUp(txs, 'TWD', ['m1', 'm2'])

    expect(stats.totalNetExpense).toBe(400)
    expect(stats.totalNetExpense).toBe(settle.totalProjectExpense)
    expect(stats.items).toHaveLength(1)
    expect(stats.items[0]).toMatchObject({
      categoryKey: 'cat_food',
      amount: 400,
      percentage: 100,
      count: 2,
    })
  })

  it('支援依選定成員過濾消費結構統計（含部分選擇與全不選）', () => {
    const txs: Transaction[] = [
      makeExpense({
        id: 'tx-a',
        amount: 300,
        currency: 'TWD',
        categoryKey: 'cat_food',
        splitConfig: {
          mode: 'equal',
          payerId: 'm1',
          shares: [
            { memberId: 'm1', finalAmount: 100 },
            { memberId: 'm2', finalAmount: 200 },
          ],
        },
      }),
      makeExpense({
        id: 'tx-b',
        amount: 400,
        currency: 'TWD',
        categoryKey: 'cat_shopping',
        splitConfig: {
          mode: 'equal',
          payerId: 'm2',
          shares: [{ memberId: 'm2', finalAmount: 400 }],
        },
      }),
    ]

    const onlyM1 = calculateCategoryStats(txs, 'TWD', new Set(['m1']))
    expect(onlyM1.totalNetExpense).toBe(100)
    expect(onlyM1.items).toHaveLength(1)
    expect(onlyM1.items[0]).toMatchObject({
      categoryKey: 'cat_food',
      amount: 100,
      count: 1,
    })

    const noneSelected = calculateCategoryStats(txs, 'TWD', new Set())
    expect(noneSelected.totalNetExpense).toBe(0)
    expect(noneSelected.items).toHaveLength(0)
  })
})
