import { effectScope, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettlementPaymentForm } from '@/composables/useSettlementPaymentForm'
import type { Project, Transaction } from '@/schemas/ledgerSchema'

const mockAskConfirm = vi.fn()
const mockStore = {
  defaultCurrency: 'TWD',
  availableCurrencies: ['TWD', 'JPY', 'USD'],
  getProjectSettlementCurrency: vi.fn((p: Project) => p.baseCurrency),
  getProjectSettlementOptions: vi.fn(),
  getEffectiveExchangeRateWithSource: vi.fn(),
  getEffectiveExchangeRate: vi.fn(),
  refreshExchangeRates: vi.fn(),
  getLiveExchangeRate: vi.fn(),
  rememberLastExpenseProject: vi.fn(),
  rememberExchangeRate: vi.fn(),
  updateTransaction: vi.fn(),
  recordSettlementPayment: vi.fn(),
}

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/stores/ledgerStore', () => ({
  useLedgerStore: () => mockStore,
}))

vi.mock('@/composables/useConfirm', () => ({
  askConfirm: (...args: unknown[]) => mockAskConfirm(...args),
}))

function createProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    schemaVersion: 1,
    name: '東京之旅',
    baseCurrency: 'JPY',
    defaultSplitMode: 'equal',
    defaultPayerId: 'm1',
    isActive: true,
    members: [
      { id: 'm1', name: '小明' },
      { id: 'm2', name: '小華' },
    ],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

function createEditingTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-settle-1',
    schemaVersion: 1,
    projectId: 'proj-1',
    vaultLevel: 'normal',
    type: 'transfer',
    amount: 500,
    currency: 'TWD',
    exchangeRateToBase: 4.5,
    categoryKey: 'cat_settlement',
    date: '2026-12-01',
    time: '00:00',
    note: '現金結清',
    updatedAt: 1_700_000_000_000,
    splitConfig: {
      payerId: 'm1',
      mode: 'custom_plus_equal',
      shares: [
        {
          memberId: 'm2',
          finalAmount: 500,
          customAmount: 500,
          isIncludedInRemainder: false,
        },
      ],
    },
    ...overrides,
  }
}

describe('useSettlementPaymentForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAskConfirm.mockResolvedValue(true)
    mockStore.getProjectSettlementCurrency.mockReturnValue('TWD')
    mockStore.getProjectSettlementOptions.mockReturnValue({
      projectBaseCurrency: 'JPY',
      settlementCurrency: 'TWD',
      baseToSettlement: { rate: 0.22, source: 'live' },
      settlementToBase: { rate: 4.5455, source: 'live' },
    })
    mockStore.getEffectiveExchangeRateWithSource.mockReturnValue({
      rate: 150,
      source: 'live',
    })
    mockStore.getEffectiveExchangeRate.mockReturnValue(0.03)
    mockStore.refreshExchangeRates.mockResolvedValue(undefined)
    mockStore.getLiveExchangeRate.mockReturnValue(4.6)
    mockStore.updateTransaction.mockResolvedValue(undefined)
    mockStore.recordSettlementPayment.mockResolvedValue(undefined)
  })

  it('新增還款切換幣別時應自動依結算匯率折算建議金額；手動修改金額後再切幣別不得覆蓋', () => {
    const open = ref(true)
    const project = ref<Project | null>(createProject({ baseCurrency: 'JPY' }))
    const editingTx = ref<Transaction | null>(null)
    const onSaved = vi.fn()
    const onClose = vi.fn()
    const onDelete = vi.fn()

    const scope = effectScope()
    const form = scope.run(() =>
      useSettlementPaymentForm({
        open: () => open.value,
        project: () => project.value,
        editingTx: () => editingTx.value,
        initialFromId: () => 'm1',
        initialToId: () => 'm2',
        suggestedAmount: () => 1000,
        currency: () => 'TWD',
        onSaved,
        onClose,
        onDelete,
      }),
    )!

    // 初始為結帳幣別 TWD，建議金額 1000，對記帳幣別 JPY 匯率為 settlementToBase = 4.5455
    expect(form.payCurrency.value).toBe('TWD')
    expect(form.amount.value).toBe(1000)
    expect(form.exchangeRate.value).toBe(4.5455)
    expect(form.needsExchangeRate.value).toBe(true)
    expect(form.isDirty.value).toBe(false)

    // 使用者未改金額就切到記帳幣別 JPY -> 自動折算為 1000 * 4.5455 = 4546（JPY 無小數）
    form.handleUserCurrencyChange('JPY')
    expect(form.payCurrency.value).toBe('JPY')
    expect(form.exchangeRate.value).toBe(1)
    expect(form.exchangeRateSource.value).toBe('same')
    expect(form.amount.value).toBe(4546)
    expect(form.equivalentSuggestedInSelectedCurrency.value).toBe(4546)
    expect(form.isDirty.value).toBe(false)

    // 使用者手動修改金額為 3000 -> 標記為 dirty，再切回 TWD 不得覆蓋手動金額
    form.amount.value = 3000
    expect(form.isDirty.value).toBe(true)
    form.handleUserCurrencyChange('TWD')
    expect(form.payCurrency.value).toBe('TWD')
    expect(form.amount.value).toBe(3000)

    // 切回 JPY 後可透過 applyEquivalentSuggestedAmount 主動套用折算建議金額
    form.handleUserCurrencyChange('JPY')
    expect(form.amount.value).toBe(3000)
    form.applyEquivalentSuggestedAmount()
    expect(form.amount.value).toBe(4546)

    scope.stop()
  })

  it('編輯既有還款時應保留歷史 exchangeRateToBase 不被覆寫', async () => {
    const open = ref(true)
    const project = ref<Project | null>(createProject({ baseCurrency: 'JPY' }))
    const editingTx = ref<Transaction | null>(
      createEditingTx({
        amount: 500,
        currency: 'TWD',
        exchangeRateToBase: 4.321,
      }),
    )

    const scope = effectScope()
    const form = scope.run(() =>
      useSettlementPaymentForm({
        open: () => open.value,
        project: () => project.value,
        editingTx: () => editingTx.value,
        initialFromId: () => '',
        initialToId: () => '',
        suggestedAmount: () => null,
        currency: () => null,
        onSaved: vi.fn(),
        onClose: vi.fn(),
        onDelete: vi.fn(),
      }),
    )!

    expect(form.fromId.value).toBe('m1')
    expect(form.toId.value).toBe('m2')
    expect(form.amount.value).toBe(500)
    expect(form.payCurrency.value).toBe('TWD')
    expect(form.exchangeRate.value).toBe(4.321)
    expect(form.exchangeRateSource.value).toBe('saved')
    expect(form.equivalentSuggestedInSelectedCurrency.value).toBeNull()

    // 切換編輯另一筆同記帳幣別的交易 -> 匯率回 1 / same
    editingTx.value = createEditingTx({
      id: 'tx-settle-2',
      amount: 2000,
      currency: 'JPY',
      exchangeRateToBase: 1,
    })
    await nextTick()
    expect(form.payCurrency.value).toBe('JPY')
    expect(form.exchangeRate.value).toBe(1)
    expect(form.exchangeRateSource.value).toBe('same')

    scope.stop()
  })

  it('應阻擋無效金額、同人互轉與缺少外幣匯率的送出請求', async () => {
    const project = ref<Project | null>(createProject({ baseCurrency: 'JPY' }))
    const scope = effectScope()
    const form = scope.run(() =>
      useSettlementPaymentForm({
        open: () => true,
        project: () => project.value,
        editingTx: () => null,
        initialFromId: () => 'm1',
        initialToId: () => 'm2',
        suggestedAmount: () => null,
        currency: () => 'TWD',
        onSaved: vi.fn(),
        onClose: vi.fn(),
        onDelete: vi.fn(),
      }),
    )!

    // 金額為 null / <= 0
    await form.handleSubmit()
    expect(form.errorText.value).toBe('validation.amountRequired')

    // 金額過大
    form.amount.value = 1e13
    await form.handleSubmit()
    expect(form.errorText.value).toBe('validation.amountTooLarge')

    // 同人互轉
    form.amount.value = 100
    form.toId.value = 'm1'
    await form.handleSubmit()
    expect(form.errorText.value).toBe('validation.sameMemberSettlement')

    // 外幣缺少有效匯率
    form.toId.value = 'm2'
    form.exchangeRate.value = 0
    await form.handleSubmit()
    expect(form.errorText.value).toBe('validation.exchangeRateRequired')
    expect(mockStore.recordSettlementPayment).not.toHaveBeenCalled()

    scope.stop()
  })

  it('送出新增與編輯還款時應正確正規化金額、記憶匯率並呼叫對應 store 動作', async () => {
    const project = ref<Project | null>(createProject({ baseCurrency: 'JPY' }))
    const editingTx = ref<Transaction | null>(null)
    const onSaved = vi.fn()
    const onClose = vi.fn()

    const scope = effectScope()
    const form = scope.run(() =>
      useSettlementPaymentForm({
        open: () => true,
        project: () => project.value,
        editingTx: () => editingTx.value,
        initialFromId: () => 'm1',
        initialToId: () => 'm2',
        suggestedAmount: () => 500.6,
        currency: () => 'TWD',
        onSaved,
        onClose,
        onDelete: vi.fn(),
      }),
    )!

    // 新增外幣還款（TWD 精度為整數，500.6 -> 501）
    form.note.value = '轉帳結清'
    await form.handleSubmit()

    expect(mockStore.rememberLastExpenseProject).toHaveBeenCalledWith('proj-1')
    expect(mockStore.rememberExchangeRate).toHaveBeenCalledWith(
      'TWD',
      'JPY',
      4.5455,
    )
    expect(mockStore.recordSettlementPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'proj-1',
        fromMemberId: 'm1',
        toMemberId: 'm2',
        amount: 501,
        currency: 'TWD',
        exchangeRateToBase: 4.5455,
        note: '轉帳結清',
      }),
    )
    expect(onSaved).toHaveBeenCalledWith('settle.paymentRecordedToast')
    expect(onClose).toHaveBeenCalledTimes(1)

    // 編輯還款
    editingTx.value = createEditingTx({
      id: 'tx-edit-1',
      amount: 800,
      currency: 'TWD',
      exchangeRateToBase: 4.5,
    })
    await nextTick()
    form.amount.value = 850
    await form.handleSubmit()

    expect(mockStore.updateTransaction).toHaveBeenCalledWith(
      'tx-edit-1',
      expect.objectContaining({
        type: 'transfer',
        amount: 850,
        currency: 'TWD',
        exchangeRateToBase: 4.5,
        categoryKey: 'cat_settlement',
      }),
    )
    expect(onSaved).toHaveBeenCalledWith('daily.updatedToast')

    scope.stop()
  })

  it('刷新即時匯率、未儲存關閉確認與刪除確認皆應正確運作', async () => {
    const project = ref<Project | null>(createProject({ baseCurrency: 'JPY' }))
    const editingTx = ref<Transaction | null>(null)
    const onClose = vi.fn()
    const onDelete = vi.fn()

    const scope = effectScope()
    const form = scope.run(() =>
      useSettlementPaymentForm({
        open: () => true,
        project: () => project.value,
        editingTx: () => editingTx.value,
        initialFromId: () => 'm1',
        initialToId: () => 'm2',
        suggestedAmount: () => 1000,
        currency: () => 'TWD',
        onSaved: vi.fn(),
        onClose,
        onDelete,
      }),
    )!

    // 刷新即時匯率
    await form.handleRefreshRate()
    expect(mockStore.refreshExchangeRates).toHaveBeenCalledWith(true)
    expect(form.exchangeRate.value).toBe(4.6)
    expect(form.exchangeRateSource.value).toBe('live')

    // 未修改時直接關閉不跳確認框
    await form.requestClose()
    expect(mockAskConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    // 填寫備註後變為 dirty -> 取消確認時不關閉
    form.note.value = '有未儲存內容'
    mockAskConfirm.mockResolvedValueOnce(false)
    await form.requestClose()
    expect(mockAskConfirm).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)

    // 編輯狀態下確認刪除 -> 觸發 onDelete 與 onClose
    editingTx.value = createEditingTx({ id: 'tx-del-9' })
    await nextTick()
    mockAskConfirm.mockResolvedValueOnce(true)
    await form.handleDeleteEditingTx()
    expect(onDelete).toHaveBeenCalledWith('tx-del-9')
    expect(onClose).toHaveBeenCalledTimes(2)

    scope.stop()
  })
})
