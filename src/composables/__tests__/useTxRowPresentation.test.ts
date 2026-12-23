import { describe, expect, it } from 'vitest'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import {
  buildTxEntryRowStyle,
  formatExpandedExchangeRate,
  isNonExpenseEntry,
  resolveLastEditedByName,
  resolvePoolDepositPayerLabel,
  resolveTxBaseCurrency,
  resolveTxEntryType,
  resolveTxPayerBadgeText,
  resolveTxPayerBreakdown,
  resolveTxPayerIndicatorMembers,
  resolveTxShareBreakdown,
  resolveTxSplitIndicatorMembers,
  useTxRowPresentation,
  type TxMemberProfile,
} from '@/composables/useTxRowPresentation'

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    schemaVersion: 1,
    projectId: 'proj-1',
    type: 'expense',
    amount: 1000,
    currency: 'JPY',
    exchangeRateToBase: 0.2156,
    categoryKey: 'cat_food',
    date: '2026-12-20',
    time: '12:30',
    note: '拉麵',
    vaultLevel: 'normal',
    updatedAt: 1000,
    splitConfig: {
      payerId: 'm1',
      mode: 'equal',
      shares: [
        { memberId: 'm1', finalAmount: 500 },
        { memberId: 'm2', finalAmount: 500 },
        { memberId: 'm3', finalAmount: 0 },
      ],
    },
    ...overrides,
  }
}

const memberProfiles: Record<string, TxMemberProfile> = {
  m1: { name: '小明', color: '#10b981', isPool: false },
  m2: { name: '小華', color: '#3b82f6', isPool: false },
  m3: { name: '小美', color: '#ec4899', isPool: false },
  pool_1: { name: '公費袋', color: '#f59e0b', isPool: true },
}

const resolveMember = (memberId: string): TxMemberProfile =>
  memberProfiles[memberId] ?? { name: memberId, color: '#10b981', isPool: false }

const getMemberName = (memberId: string): string =>
  resolveMember(memberId).name

const mockT = (key: string, params?: Record<string, unknown>): string => {
  if (!params) return key
  return `${key}:${JSON.stringify(params)}`
}

describe('useTxRowPresentation pure helpers', () => {
  it('交易類型判定優先序：繳公費 > 退款 > 一般轉帳 > 支出', () => {
    const poolTx = makeTx({ type: 'transfer' })
    expect(resolveTxEntryType(poolTx, () => true)).toBe('pool')
    expect(isNonExpenseEntry(poolTx, () => true)).toBe(true)

    const transferTx = makeTx({ type: 'transfer' })
    expect(resolveTxEntryType(transferTx, () => false)).toBe('transfer')

    const refundTx = makeTx({ type: 'refund' })
    expect(resolveTxEntryType(refundTx, () => false)).toBe('refund')

    const expenseTx = makeTx({ type: 'expense' })
    expect(resolveTxEntryType(expenseTx, () => false)).toBe('expense')
    expect(isNonExpenseEntry(expenseTx, () => false)).toBe(false)
  })

  it('正確組裝卡片 CSS 變數樣式', () => {
    expect(buildTxEntryRowStyle('#ffffff', '#10b981')).toEqual({
      '--tx-tint': '#ffffff',
      '--tx-cat-tint': '#10b981',
    })
  })

  it('解析單人與多人墊付明細，並過濾 0 元墊付與 0 元分攤', () => {
    const singleTx = makeTx()
    expect(resolveTxPayerBreakdown(singleTx)).toEqual([
      { memberId: 'm1', amount: 1000 },
    ])
    expect(resolveTxShareBreakdown(singleTx)).toEqual([
      { memberId: 'm1', finalAmount: 500 },
      { memberId: 'm2', finalAmount: 500 },
    ])

    const multiTx = makeTx({
      splitConfig: {
        payerId: 'm1',
        payers: [
          { memberId: 'm1', amount: 600 },
          { memberId: 'm2', amount: 400 },
          { memberId: 'm3', amount: 0 },
        ],
        mode: 'equal',
        shares: [
          { memberId: 'm1', finalAmount: 500 },
          { memberId: 'm2', finalAmount: 500 },
        ],
      },
    })
    expect(resolveTxPayerBreakdown(multiTx)).toEqual([
      { memberId: 'm1', amount: 600 },
      { memberId: 'm2', amount: 400 },
    ])
    expect(
      resolveTxPayerIndicatorMembers(multiTx, resolveMember).map(
        (m) => m.memberId,
      ),
    ).toEqual(['m1', 'm2'])

    const noSplitTx = makeTx({ splitConfig: undefined })
    expect(resolveTxPayerBreakdown(noSplitTx)).toEqual([])
    expect(resolveTxShareBreakdown(noSplitTx)).toEqual([])
    expect(resolveTxPayerIndicatorMembers(noSplitTx, resolveMember)).toEqual([])
  })

  it('分攤小圈圈於一般支出排除 0 元、繳公費改顯示繳交者、一般轉帳回傳空陣列', () => {
    const expenseTx = makeTx()
    expect(
      resolveTxSplitIndicatorMembers(expenseTx, () => false, resolveMember).map(
        (m) => m.memberId,
      ),
    ).toEqual(['m1', 'm2'])

    const poolTx = makeTx({
      type: 'transfer',
      splitConfig: {
        payerId: 'm1',
        payers: [
          { memberId: 'm1', amount: 500 },
          { memberId: 'm2', amount: 500 },
        ],
        mode: 'custom_plus_equal',
        shares: [{ memberId: 'pool_1', finalAmount: 1000 }],
      },
    })
    expect(
      resolveTxSplitIndicatorMembers(poolTx, () => true, resolveMember).map(
        (m) => m.memberId,
      ),
    ).toEqual(['m1', 'm2'])

    const transferTx = makeTx({
      type: 'transfer',
      splitConfig: {
        payerId: 'm1',
        mode: 'custom_plus_equal',
        shares: [{ memberId: 'm2', finalAmount: 1000 }],
      },
    })
    expect(
      resolveTxSplitIndicatorMembers(transferTx, () => false, resolveMember),
    ).toEqual([])
  })

  it('依單人、多人、退款與繳公費組裝正確的墊付標籤文案', () => {
    const singleExpense = makeTx()
    expect(
      resolveTxPayerBadgeText(singleExpense, () => false, getMemberName, mockT),
    ).toBe('project.paidByLabel:{"name":"小明"}')

    const singleRefund = makeTx({ type: 'refund' })
    expect(
      resolveTxPayerBadgeText(singleRefund, () => false, getMemberName, mockT),
    ).toBe('project.receivedByLabel:{"name":"小明"}')

    const multiRefund = makeTx({
      type: 'refund',
      splitConfig: {
        payerId: 'm1',
        payers: [
          { memberId: 'm1', amount: 300 },
          { memberId: 'm2', amount: 700 },
        ],
        mode: 'equal',
        shares: [{ memberId: 'm1', finalAmount: 1000 }],
      },
    })
    expect(
      resolveTxPayerBadgeText(multiRefund, () => false, getMemberName, mockT),
    ).toBe('project.multiReceiverBadge:{"count":2}')

    const poolMulti = makeTx({
      type: 'transfer',
      splitConfig: {
        payerId: 'm1',
        payers: [
          { memberId: 'm1', amount: 500 },
          { memberId: 'm2', amount: 500 },
        ],
        mode: 'custom_plus_equal',
        shares: [{ memberId: 'pool_1', finalAmount: 1000 }],
      },
    })
    expect(resolvePoolDepositPayerLabel(poolMulti, getMemberName, mockT)).toBe(
      'project.memberCount:{"count":2}',
    )
    expect(
      resolveTxPayerBadgeText(poolMulti, () => true, getMemberName, mockT),
    ).toBe('project.memberCount:{"count":2} → 公費袋')
  })

  it('最後編輯者優先取成員最新名稱，查無時才回退 lastEditedBy', () => {
    const txWithMemberId = makeTx({
      lastEditedByMemberId: 'm2',
      lastEditedBy: '舊名字',
    })
    expect(
      resolveLastEditedByName(txWithMemberId, (id) =>
        id === 'm2' ? '小華（新）' : undefined,
      ),
    ).toBe('小華（新）')

    expect(resolveLastEditedByName(txWithMemberId, () => undefined)).toBe(
      '舊名字',
    )

    const txEmpty = makeTx({ lastEditedByMemberId: undefined, lastEditedBy: '   ' })
    expect(resolveLastEditedByName(txEmpty, () => undefined)).toBeUndefined()
  })

  it('格式化展開匯率四捨五入至小數 3 位且支援首頁回退專案記帳幣別', () => {
    expect(formatExpandedExchangeRate(0.2156)).toBe('0.216')
    expect(formatExpandedExchangeRate(32.5)).toBe('32.5')
    expect(formatExpandedExchangeRate(1)).toBe('1')
    expect(formatExpandedExchangeRate(Number.NaN)).toBe('NaN')

    const tx = makeTx({ projectId: 'proj-1' })
    expect(resolveTxBaseCurrency(tx, 'TWD', () => 'USD')).toBe('TWD')
    expect(resolveTxBaseCurrency(tx, undefined, () => 'TWD')).toBe('TWD')
    expect(
      resolveTxBaseCurrency(makeTx({ projectId: undefined }), undefined, () => 'TWD'),
    ).toBeUndefined()
  })
})

describe('useTxRowPresentation composable', () => {
  it('能正確串接分類、成員與配色對比判定', () => {
    const project: Project = {
      id: 'proj-1',
      schemaVersion: 1,
      name: '東京之旅',
      baseCurrency: 'TWD',
      members: [
        { id: 'm1', name: '小明', avatarColor: '#10b981' },
        { id: 'pool_1', name: '公費袋', avatarColor: '#f59e0b', isPool: true },
      ],
      defaultSplitMode: 'equal',
      isActive: true,
      createdAt: 1000,
      updatedAt: 1000,
    }

    const presentation = useTxRowPresentation({
      getCategories: () => [
        { key: 'cat_food', color: '#f97316', icon: 'utensils' },
        { key: 'custom_1', customLabel: '伴手禮', color: '#8b5cf6' },
      ],
      getEntryTypeColors: () => ({
        expense: '#ffffff',
        refund: '#10b981',
        transfer: '#6366f1',
        pool: '#f59e0b',
      }),
      getEntryTypeIcons: () => ({
        expense: 'receipt',
        refund: 'rotate-ccw',
        transfer: 'arrow-left-right',
        pool: 'wallet',
      }),
      getProjectById: (id) => (id === 'proj-1' ? project : undefined),
      getActiveProject: () => project,
      isPoolCollection: (tx) =>
        tx.type === 'transfer' &&
        tx.splitConfig?.shares[0]?.memberId === 'pool_1',
      t: (key, params) => {
        if (key === 'categories.cat_food') return '餐飲'
        if (key === 'categories.cat_other') return '其他'
        return mockT(key, params)
      },
    })

    expect(presentation.getCategoryLabel('cat_food')).toBe('餐飲')
    expect(presentation.getCategoryLabel('custom_1')).toBe('伴手禮')
    expect(presentation.getCategoryLabel('custom_deleted')).toBe('其他')

    const expenseTx = makeTx()
    expect(presentation.isTintNeutral(expenseTx)).toBe(true)
    expect(presentation.isEntryIconLight(expenseTx)).toBe(true)
    expect(presentation.getTxBaseCurrency(expenseTx)).toBe('TWD')
    expect(presentation.getMemberProfile('pool_1', 'proj-1').isPool).toBe(true)
  })
})
