import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import type { SettleUpResult } from '@/core/settleUpEngine'
import {
  buildCustomSettleRateDrafts,
  computeDisplayedTotalSpend,
  computeHumanStatsMembers,
  computeNextSelectedStatsMemberIds,
  computeOriginalRatesSummary,
  parseCustomSettleRateDrafts,
  useSettleRatePanel,
  type SettleRateMode,
  type SettleRateStoreBridge,
} from '@/composables/useSettleRatePanel'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    schemaVersion: 1,
    name: '東京行',
    baseCurrency: 'TWD',
    members: [
      { id: 'm1', name: '小明', avatarColor: '#10b981' },
      { id: 'm2', name: '小華', avatarColor: '#3b82f6' },
      { id: 'pool_1', name: '公費袋', avatarColor: '#f59e0b', isPool: true },
    ],
    defaultSplitMode: 'equal',
    isActive: true,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  }
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    schemaVersion: 1,
    projectId: 'proj-1',
    type: 'expense',
    amount: 1000,
    currency: 'JPY',
    exchangeRateToBase: 0.21,
    categoryKey: 'cat_food',
    date: '2026-12-20',
    time: '12:00',
    vaultLevel: 'normal',
    updatedAt: 1000,
    ...overrides,
  }
}

function makeSettleUp(overrides: Partial<SettleUpResult> = {}): SettleUpResult {
  return {
    currency: 'TWD',
    totalProjectExpense: 3000,
    balances: [
      {
        memberId: 'm1',
        totalPaid: 2000,
        totalExpense: 1200,
        netAmount: 800,
      },
      {
        memberId: 'm2',
        totalPaid: 1000,
        totalExpense: 1800,
        netAmount: -800,
      },
    ],
    transfers: [],
    anomalies: [],
    ...overrides,
  }
}

const mockT = (key: string, params?: Record<string, unknown>): string =>
  params ? `${key}:${JSON.stringify(params)}` : key

describe('useSettleRatePanel pure helpers', () => {
  it('過濾公費成員；若專案全為公費則回退全成員', () => {
    const project = makeProject()
    expect(computeHumanStatsMembers(project.members).map((m) => m.id)).toEqual([
      'm1',
      'm2',
    ])

    const poolOnly = [
      { id: 'pool_1', name: '公費袋', avatarColor: '#f59e0b', isPool: true },
    ]
    expect(computeHumanStatsMembers(poolOnly).map((m) => m.id)).toEqual([
      'pool_1',
    ])
  })

  it('成員篩選：全選時點單一成員切為單選，部分選取時正常切換並正確計算總支出', () => {
    const settleUp = makeSettleUp()
    expect(
      computeNextSelectedStatsMemberIds(['m1', 'm2'], new Set(['m1', 'm2']), 'm1'),
    ).toEqual(['m1'])
    expect(
      computeNextSelectedStatsMemberIds(['m1', 'm2'], new Set(['m1']), 'm2'),
    ).toEqual(['m1', 'm2'])
    expect(
      computeNextSelectedStatsMemberIds(['m1', 'm2'], new Set(['m1']), 'm1'),
    ).toEqual([])

    expect(
      computeDisplayedTotalSpend(settleUp, new Set(['m1', 'm2']), true),
    ).toBe(3000)
    expect(computeDisplayedTotalSpend(settleUp, new Set(['m1']), false)).toBe(
      1200,
    )
    expect(computeDisplayedTotalSpend(settleUp, new Set(), false)).toBe(0)
    expect(computeDisplayedTotalSpend(null, new Set(['m1']), false)).toBeNull()
  })

  it('彙總各外幣原始記帳匯率範圍，忽略同幣別、已刪除與非正數匯率', () => {
    const summary = computeOriginalRatesSummary(
      [
        makeTx({ id: 't1', currency: 'JPY', exchangeRateToBase: 0.21 }),
        makeTx({ id: 't2', currency: 'jpy', exchangeRateToBase: 0.22 }),
        makeTx({ id: 't3', currency: 'USD', exchangeRateToBase: 32.5 }),
        makeTx({ id: 't4', currency: 'TWD', exchangeRateToBase: 1 }),
        makeTx({
          id: 't5',
          currency: 'EUR',
          exchangeRateToBase: 35,
          isDeleted: true,
        }),
        makeTx({ id: 't6', currency: 'KRW', exchangeRateToBase: 0 }),
      ],
      [],
      'TWD',
    )
    expect(summary).toEqual([
      { currency: 'JPY', text: '1 JPY = 0.21 ~ 0.22 TWD' },
      { currency: 'USD', text: '1 USD = 32.5 TWD' },
    ])
  })

  it('自訂匯率草稿回填優先序：savedBucket > live > 同幣別限定 rawExpenses > effectiveRate', () => {
    const rawExpenses = [
      makeTx({ id: 't1', currency: 'JPY', exchangeRateToBase: 0.215 }),
    ]
    // 同幣別結算（TWD === TWD）且無 saved/live，會回退至 rawExpenses
    const sameBaseDrafts = buildCustomSettleRateDrafts({
      foreignCurrencies: ['JPY', 'USD'],
      settlementCurrency: 'TWD',
      projectBaseCurrency: 'TWD',
      savedBucket: { USD: 31.8 },
      rawExpenses,
      getLiveRate: () => null,
      getEffectiveRate: () => 0.2,
    })
    expect(sameBaseDrafts).toEqual({ JPY: '0.215', USD: '31.8' })

    // 跨幣別結算（USD !== TWD）不應誤用原交易對 TWD 的 exchangeRateToBase
    const crossBaseDrafts = buildCustomSettleRateDrafts({
      foreignCurrencies: ['JPY'],
      settlementCurrency: 'USD',
      projectBaseCurrency: 'TWD',
      rawExpenses,
      getLiveRate: () => null,
      getEffectiveRate: () => 0.0067,
    })
    expect(crossBaseDrafts).toEqual({ JPY: '0.0067' })
  })

  it('自訂匯率解析於嚴格模式下阻擋空白、0、負數與 NaN', () => {
    expect(
      parseCustomSettleRateDrafts(['JPY', 'USD'], { JPY: '0.21', USD: '' }, true),
    ).toEqual({ ok: false, invalidCurrency: 'USD' })

    expect(
      parseCustomSettleRateDrafts(['JPY'], { JPY: '0' }, true),
    ).toEqual({ ok: false, invalidCurrency: 'JPY' })

    expect(
      parseCustomSettleRateDrafts(['JPY', 'USD'], { JPY: '0.21', USD: '-3' }, false),
    ).toEqual({ ok: true, rates: { JPY: 0.21 } })
  })
})

describe('useSettleRatePanel composable', () => {
  function createPanel(overrides?: {
    rateMode?: SettleRateMode
    liveRatesFetchedAt?: number | null
    liveRates?: Record<string, number | null>
    settlementCurrency?: string
  }) {
    const rateMode = ref<SettleRateMode>(overrides?.rateMode ?? 'per_tx')
    const liveRatesFetchedAt = ref<number | null>(
      overrides?.liveRatesFetchedAt ?? null,
    )
    const liveRates: Record<string, number | null> = overrides?.liveRates ?? {
      'JPY->TWD': 0.212,
    }
    const settlementCurrency = ref(overrides?.settlementCurrency ?? 'TWD')
    const selectedStatsMemberIds = ref<string[] | undefined>(['m1', 'm2'])
    const toasts: string[] = []

    const store: SettleRateStoreBridge = {
      getAvailableCurrencies: () => ['TWD', 'JPY', 'USD'],
      getLiveRatesFetchedAt: () => liveRatesFetchedAt.value,
      getIsRefreshingLiveRates: () => false,
      getProjectSettlementRateMode: () => rateMode.value,
      getProjectCustomRatesForTarget: () => undefined,
      getLiveExchangeRate: (from, to) => liveRates[`${from}->${to}`] ?? null,
      getEffectiveExchangeRate: (from, to) =>
        liveRates[`${from}->${to}`] ?? null,
      getEffectiveExchangeRateWithSource: (from, to) => ({
        rate: liveRates[`${from}->${to}`] ?? null,
        source: liveRates[`${from}->${to}`] !== undefined ? 'live' : 'missing',
      }),
      refreshExchangeRates: vi.fn(async () => {
        liveRatesFetchedAt.value = 1700000000000
        return { ok: true }
      }),
      updateProjectSettlementCurrency: vi.fn(async (_id, cur) => {
        settlementCurrency.value = cur
      }),
      updateProjectSettlementRateConfig: vi.fn(async (_id, mode) => {
        rateMode.value = mode
      }),
    }

    const panel = useSettleRatePanel({
      getProject: () => makeProject(),
      getSettleUp: () => makeSettleUp(),
      getBaseSettleUp: () => makeSettleUp(),
      getExpenses: () => [makeTx({ currency: 'JPY', exchangeRateToBase: 0.21 })],
      getRawExpenses: () => [
        makeTx({ currency: 'JPY', exchangeRateToBase: 0.21 }),
      ],
      getSettlements: () => [],
      getSettlementCurrency: () => settlementCurrency.value,
      getIsCrossCurrencySettlement: () => settlementCurrency.value !== 'TWD',
      getBaseToSettlementRate: () => 1,
      getSelectedStatsMemberIds: () => selectedStatsMemberIds.value,
      getLocale: () => 'zh-TW',
      t: mockT,
      store,
      onToast: (msg) => toasts.push(msg),
      onUpdateSelectedStatsMemberIds: (ids) => {
        selectedStatsMemberIds.value = ids
      },
    })

    return { panel, store, toasts, selectedStatsMemberIds, liveRates }
  }

  it('切換至即時匯率且無快取時先刷新匯率；儲存無效自訂匯率時阻擋並提示', async () => {
    const { panel, store, toasts } = createPanel({ liveRatesFetchedAt: null })

    await panel.handleSelectSettleRateMode('live')
    expect(store.refreshExchangeRates).toHaveBeenCalledWith(false)
    expect(store.updateProjectSettlementRateConfig).toHaveBeenCalledWith(
      'proj-1',
      'live',
    )

    panel.updateCustomRateDraft('JPY', '')
    const saved = await panel.handleSaveCustomSettleRates()
    expect(saved).toBe(false)
    expect(toasts).toContain('validation.exchangeRateRequired')
  })

  it('帶入即時匯率於缺失時強制刷新，仍不可用則提示錯誤', async () => {
    const { panel, store, toasts } = createPanel({
      liveRates: { 'JPY->TWD': null },
    })

    await panel.handleFillLiveToCustomSettleRate('JPY')
    expect(store.refreshExchangeRates).toHaveBeenCalledWith(true)
    expect(toasts).toContain('project.liveRateUnavailableToast')
  })

  it('全選／全不選切換與結帳幣別切換流程正常運作', async () => {
    const { panel, store, toasts, selectedStatsMemberIds } = createPanel()

    panel.toggleSelectAllStatsMembers()
    expect(selectedStatsMemberIds.value).toEqual([])
    expect(panel.displayedTotalSpend.value).toBe(0)

    panel.toggleSelectAllStatsMembers()
    expect(selectedStatsMemberIds.value).toEqual(['m1', 'm2'])
    expect(panel.displayedTotalSpend.value).toBe(3000)

    await panel.handleChangeSettlementCurrency('JPY')
    expect(store.updateProjectSettlementCurrency).toHaveBeenCalledWith(
      'proj-1',
      'JPY',
    )
    expect(toasts).toContain(
      'rates.settlementCurrencyChangedToast:{"currency":"JPY"}',
    )
  })
})
