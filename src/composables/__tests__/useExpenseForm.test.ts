import { describe, expect, it } from 'vitest'
import {
  buildContinueAddingFormPatch,
  buildInitialExpenseFormState,
  buildProjectSwitchFormPatch,
  cloneSplitConfig,
  computeSplitSummaryMeta,
  resolveExchangeRateForCurrency,
  serializeExpenseFormSnapshot,
  shouldClearExpenseFormError,
  validateAndBuildExpensePayload,
  type SplitSummaryLabels,
} from '@/composables/expenseFormHelpers'
import type { ParsedQuickIntakeResult } from '@/core/quickIntakeParser'
import type { Project, SplitConfig, Transaction } from '@/schemas/ledgerSchema'

const BASE_PROJECT: Project = {
  id: 'proj-1',
  schemaVersion: 1,
  name: '東京五日遊',
  baseCurrency: 'TWD',
  settlementCurrency: 'TWD',
  defaultSplitMode: 'equal',
  defaultPayerId: 'm1',
  members: [
    { id: 'm1', name: '小明', avatarColor: '#10b981' },
    { id: 'm2', name: '小華', avatarColor: '#3b82f6' },
    { id: 'm3', name: '小美', avatarColor: '#f59e0b' },
    { id: 'pool', name: '公費袋', avatarColor: '#14b8a6', isPool: true },
  ],
  splitGroups: [
    { id: 'g1', name: '男生組', memberIds: ['m1', 'm2'] },
  ],
  isActive: true,
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
}

const VALID_SPLIT: SplitConfig = {
  payerId: 'm1',
  mode: 'equal',
  shares: [
    { memberId: 'm1', isIncludedInRemainder: true, finalAmount: 150 },
    { memberId: 'm2', isIncludedInRemainder: true, finalAmount: 150 },
  ],
}

const SUMMARY_LABELS: SplitSummaryLabels = {
  multiReceiverBadge: (count) => `${count} 人收款`,
  multiPayerBadge: (count) => `${count} 人墊付`,
  tabWeightShort: '按份數',
  tabPercentShort: '按百分比',
  tabEqualShort: '平均',
  noMemberSelectedShort: '未選成員',
  allMembersTag: '全員',
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    schemaVersion: 1,
    projectId: 'proj-1',
    vaultLevel: 'normal',
    type: 'expense',
    amount: 1100,
    currency: 'JPY',
    exchangeRateToBase: 0.215,
    categoryKey: 'cat_food',
    date: '2026-05-01',
    time: '12:30',
    note: '一蘭拉麵',
    links: ['https://example.com'],
    receiptImages: ['data:image/jpeg;base64,abc'],
    feeBreakdown: {
      baseAmount: 1000,
      serviceFeePercent: 10,
    },
    splitConfig: VALID_SPLIT,
    updatedAt: 1700000000000,
    ...overrides,
  }
}

describe('expenseFormHelpers', () => {
  describe('resolveExchangeRateForCurrency', () => {
    it('同幣別一律回傳匯率 1', () => {
      expect(
        resolveExchangeRateForCurrency({
          fromCurrency: 'twd',
          baseCurrency: 'TWD',
          rememberedRate: 0.5,
          liveRate: 0.4,
          suggestedRate: 0.3,
        }),
      ).toEqual({ rate: 1, source: 'estimated' })
    })

    it('依優先序解析：remembered > live > estimated > missing', () => {
      expect(
        resolveExchangeRateForCurrency({
          fromCurrency: 'JPY',
          baseCurrency: 'TWD',
          rememberedRate: 0.22,
          liveRate: 0.21,
          suggestedRate: 0.2,
        }),
      ).toEqual({ rate: 0.22, source: 'remembered' })

      expect(
        resolveExchangeRateForCurrency({
          fromCurrency: 'JPY',
          baseCurrency: 'TWD',
          rememberedRate: null,
          liveRate: 0.21,
          suggestedRate: 0.2,
        }),
      ).toEqual({ rate: 0.21, source: 'live' })

      expect(
        resolveExchangeRateForCurrency({
          fromCurrency: 'JPY',
          baseCurrency: 'TWD',
          rememberedRate: null,
          liveRate: null,
          suggestedRate: 0.2,
        }),
      ).toEqual({ rate: 0.2, source: 'estimated' })

      expect(
        resolveExchangeRateForCurrency({
          fromCurrency: 'XYZ',
          baseCurrency: 'TWD',
          rememberedRate: null,
          liveRate: null,
          suggestedRate: null,
        }),
      ).toEqual({ rate: null, source: 'missing' })
    })
  })

  describe('buildInitialExpenseFormState（新增／編輯／複製／預填／退款）', () => {
    const stubResolve = (from: string, base: string) =>
      resolveExchangeRateForCurrency({
        fromCurrency: from,
        baseCurrency: base,
        rememberedRate: from === 'JPY' ? 0.218 : null,
        liveRate: from === 'USD' ? 32.1 : null,
        suggestedRate: from === 'UNKNOWN' ? null : 1,
      })

    it('新增模式（expense / refund）：帶入上次幣別與拆帳記憶並解析匯率', () => {
      const state = buildInitialExpenseFormState({
        project: BASE_PROJECT,
        editingTx: null,
        duplicateTx: null,
        prefill: null,
        initialTxType: 'refund',
        defaultCategoryKey: 'cat_food',
        lastProjectCurrency: 'JPY',
        lastProjectSplitConfig: VALID_SPLIT,
        resolveRate: stubResolve,
        todayIso: '2026-06-01',
      })

      expect(state.txType).toBe('refund')
      expect(state.amount).toBeNull()
      expect(state.feeBreakdown).toBeNull()
      expect(state.currency).toBe('JPY')
      expect(state.exchangeRate).toBe(0.218)
      expect(state.exchangeRateSource).toBe('remembered')
      expect(state.ratePanelExpanded).toBe(false)
      expect(state.date).toBe('2026-06-01')
      expect(state.splitPreset).toEqual(VALID_SPLIT)
      expect(state.splitPreset).not.toBe(VALID_SPLIT)
    })

    it('新增模式遇到未知幣別無匯率時自動展開匯率面板', () => {
      const state = buildInitialExpenseFormState({
        project: BASE_PROJECT,
        editingTx: null,
        duplicateTx: null,
        prefill: null,
        initialTxType: 'expense',
        defaultCategoryKey: 'cat_food',
        lastProjectCurrency: 'UNKNOWN',
        lastProjectSplitConfig: null,
        resolveRate: stubResolve,
        todayIso: '2026-06-01',
      })

      expect(state.exchangeRate).toBeNull()
      expect(state.exchangeRateSource).toBe('missing')
      expect(state.ratePanelExpanded).toBe(true)
    })

    it('編輯模式：保留歷史匯率（saved）、服務費明細與收據照片並展開收據區', () => {
      const tx = makeTx({ type: 'refund', time: '' })
      const state = buildInitialExpenseFormState({
        project: BASE_PROJECT,
        editingTx: tx,
        duplicateTx: null,
        prefill: null,
        initialTxType: 'expense',
        defaultCategoryKey: 'cat_food',
        lastProjectCurrency: 'TWD',
        lastProjectSplitConfig: null,
        resolveRate: stubResolve,
        todayIso: '2026-06-01',
      })

      expect(state.txType).toBe('refund')
      expect(state.amount).toBe(1100)
      expect(state.feeBreakdown).toEqual({ baseAmount: 1000, serviceFeePercent: 10 })
      expect(state.feeBreakdown).not.toBe(tx.feeBreakdown)
      expect(state.currency).toBe('JPY')
      expect(state.exchangeRate).toBe(0.215)
      expect(state.exchangeRateSource).toBe('saved')
      expect(state.date).toBe('2026-05-01')
      expect(state.time).toBe('00:00')
      expect(state.receiptImages).toEqual(['data:image/jpeg;base64,abc'])
      expect(state.photoPanelExpanded).toBe(true)
    })

    it('複製模式：保留歷史匯率與服務費明細，日期重設今天且不帶舊收據與連結', () => {
      const tx = makeTx()
      const state = buildInitialExpenseFormState({
        project: BASE_PROJECT,
        editingTx: null,
        duplicateTx: tx,
        prefill: null,
        initialTxType: 'expense',
        defaultCategoryKey: 'cat_food',
        lastProjectCurrency: 'TWD',
        lastProjectSplitConfig: null,
        resolveRate: stubResolve,
        todayIso: '2026-06-01',
      })

      expect(state.amount).toBe(1100)
      expect(state.feeBreakdown).toEqual({ baseAmount: 1000, serviceFeePercent: 10 })
      expect(state.exchangeRate).toBe(0.215)
      expect(state.exchangeRateSource).toBe('saved')
      expect(state.date).toBe('2026-06-01')
      expect(state.time).toBe('')
      expect(state.links).toEqual([])
      expect(state.receiptImages).toEqual([])
      expect(state.photoPanelExpanded).toBe(false)
    })

    it('快速入帳預填模式：正規化幣別並帶入商戶、連結與預設拆帳', () => {
      const prefill: ParsedQuickIntakeResult = {
        amount: 25.5,
        currency: ' usd ',
        merchant: 'Blue Bottle',
        sourceApp: 'shortcut',
        sanitizedNote: 'coffee',
        date: '2026-05-20',
        time: '09:15',
        links: ['https://shop.example'],
        defaultSplitConfig: VALID_SPLIT,
      }
      const state = buildInitialExpenseFormState({
        project: BASE_PROJECT,
        editingTx: null,
        duplicateTx: null,
        prefill,
        initialTxType: 'expense',
        defaultCategoryKey: 'cat_food',
        lastProjectCurrency: 'TWD',
        lastProjectSplitConfig: null,
        resolveRate: stubResolve,
        todayIso: '2026-06-01',
      })

      expect(state.currency).toBe('USD')
      expect(state.exchangeRate).toBe(32.1)
      expect(state.exchangeRateSource).toBe('live')
      expect(state.note).toBe('Blue Bottle')
      expect(state.time).toBe('09:15')
      expect(state.links).toEqual(['https://shop.example'])
    })
  })

  describe('切專案保留草稿與存並續記', () => {
    const stubResolve = (from: string, base: string) =>
      resolveExchangeRateForCurrency({
        fromCurrency: from,
        baseCurrency: base,
        rememberedRate: from === 'USD' && base === 'JPY' ? 150 : null,
        liveRate: null,
        suggestedRate: null,
      })

    it('未填金額時切專案改採新專案幣別；已填金額時保留原幣別並重算新專案匯率', () => {
      const jpyProject: Project = { ...BASE_PROJECT, id: 'proj-2', baseCurrency: 'JPY' }

      const emptyDraft = buildProjectSwitchFormPatch({
        project: jpyProject,
        currentAmount: null,
        currentCurrency: 'TWD',
        nextProjectLastCurrency: 'JPY',
        nextProjectLastSplitConfig: null,
        resolveRate: stubResolve,
      })
      expect(emptyDraft.currency).toBe('JPY')
      expect(emptyDraft.exchangeRate).toBe(1)

      const filledDraft = buildProjectSwitchFormPatch({
        project: jpyProject,
        currentAmount: 50,
        currentCurrency: 'USD',
        nextProjectLastCurrency: 'JPY',
        nextProjectLastSplitConfig: VALID_SPLIT,
        resolveRate: stubResolve,
      })
      expect(filledDraft.currency).toBe('USD')
      expect(filledDraft.exchangeRate).toBe(150)
      expect(filledDraft.splitPreset).toEqual(VALID_SPLIT)
    })

    it('存並續記清空金額、服務費明細、備註與收據，保留拆帳記憶拷貝', () => {
      const patch = buildContinueAddingFormPatch(VALID_SPLIT)
      expect(patch.amount).toBeNull()
      expect(patch.feeBreakdown).toBeNull()
      expect(patch.note).toBe('')
      expect(patch.receiptImages).toEqual([])
      expect(patch.splitPreset).toEqual(VALID_SPLIT)
      expect(patch.splitPreset).not.toBe(VALID_SPLIT)
    })
  })

  describe('validateAndBuildExpensePayload（送出阻擋與精度組裝）', () => {
    it('無效金額（null、0、負數、超大、minor unit 截斷為 0）皆阻擋送出', () => {
      const base = {
        projectId: 'proj-1',
        txType: 'expense' as const,
        currency: 'JPY',
        needsExchangeRate: false,
        exchangeRate: 1,
        categoryKey: 'cat_food',
        date: '2026-06-01',
        time: '',
        note: '',
        links: [],
        receiptImages: [],
        feeBreakdown: null,
        splitValid: true,
        splitConfig: VALID_SPLIT,
        splitErrorText: null,
      }

      expect(validateAndBuildExpensePayload({ ...base, amount: null })).toEqual({
        ok: false,
        errorKind: 'amount',
        errorKey: 'validation.amountRequired',
      })
      expect(validateAndBuildExpensePayload({ ...base, amount: 0 })).toEqual({
        ok: false,
        errorKind: 'amount',
        errorKey: 'validation.amountRequired',
      })
      expect(validateAndBuildExpensePayload({ ...base, amount: 1e13 })).toEqual({
        ok: false,
        errorKind: 'amount',
        errorKey: 'validation.amountTooLarge',
      })
      // JPY 為整數幣別，0.4 元四捨五入至 minor unit 後為 0，必須阻擋
      expect(validateAndBuildExpensePayload({ ...base, amount: 0.4 })).toEqual({
        ok: false,
        errorKind: 'amount',
        errorKey: 'validation.amountRequired',
      })
    })

    it('外幣無效匯率阻擋送出；分帳無效阻擋送出並指示展開拆帳面板', () => {
      const badRate = validateAndBuildExpensePayload({
        projectId: 'proj-1',
        txType: 'expense',
        amount: 500,
        currency: 'JPY',
        needsExchangeRate: true,
        exchangeRate: 0,
        categoryKey: 'cat_food',
        date: '2026-06-01',
        time: '',
        note: '',
        links: [],
        receiptImages: [],
        feeBreakdown: null,
        splitValid: true,
        splitConfig: VALID_SPLIT,
        splitErrorText: null,
      })
      expect(badRate).toEqual({
        ok: false,
        errorKind: 'exchangeRate',
        errorKey: 'validation.exchangeRateRequired',
      })

      const badSplit = validateAndBuildExpensePayload({
        projectId: 'proj-1',
        txType: 'expense',
        amount: 500,
        currency: 'TWD',
        needsExchangeRate: false,
        exchangeRate: 1,
        categoryKey: 'cat_food',
        date: '2026-06-01',
        time: '',
        note: '',
        links: [],
        receiptImages: [],
        feeBreakdown: null,
        splitValid: false,
        splitConfig: null,
        splitErrorText: '多人墊付總額與消費金額相差 NT$100',
      })
      expect(badSplit).toEqual({
        ok: false,
        errorKind: 'split',
        errorKey: 'split.errInvalidAmount',
        customErrorText: '多人墊付總額與消費金額相差 NT$100',
        shouldExpandSplit: true,
      })
    })

    it('維持備註選填設計、對齊幣別小數精度並保留服務費／手續費明細', () => {
      const res = validateAndBuildExpensePayload({
        projectId: 'proj-1',
        txType: 'expense',
        amount: 115.504,
        currency: 'USD',
        needsExchangeRate: true,
        exchangeRate: 32.15,
        categoryKey: 'cat_food',
        date: '',
        time: '  ',
        note: '',
        links: [],
        receiptImages: [],
        feeBreakdown: {
          baseAmount: 100,
          serviceFeePercent: 10,
          fxFeePercent: 1.5,
        },
        splitValid: true,
        splitConfig: VALID_SPLIT,
        splitErrorText: null,
        todayIso: '2026-06-01',
      })

      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.payload.amount).toBe(115.5)
        expect(res.payload.exchangeRateToBase).toBe(32.15)
        expect(res.payload.date).toBe('2026-06-01')
        expect(res.payload.time).toBe('00:00')
        expect(res.payload.note).toBe('')
        expect(res.payload.feeBreakdown).toEqual({
          baseAmount: 100,
          serviceFeePercent: 10,
          fxFeePercent: 1.5,
        })
      }
    })
  })

  describe('shouldClearExpenseFormError（UX 底部舊紅字自動清除修復）', () => {
    it('多人墊付差額觸發分帳錯誤後，切回單人墊付（splitValid 轉 true）立即自動清除', () => {
      expect(
        shouldClearExpenseFormError('split', {
          amount: 1000,
          currency: 'TWD',
          exchangeRate: 1,
          needsExchangeRate: false,
          splitValid: true,
          splitErrorText: null,
          displayedErrorText: '多人墊付總額與消費金額相差 NT$200',
        }),
      ).toBe(true)
    })

    it('分帳錯誤尚未修正且錯誤訊息相同時不誤清；錯誤訊息更新時清除舊殘留', () => {
      expect(
        shouldClearExpenseFormError('split', {
          amount: 1000,
          currency: 'TWD',
          exchangeRate: 1,
          needsExchangeRate: false,
          splitValid: false,
          splitErrorText: '多人墊付總額與消費金額相差 NT$200',
          displayedErrorText: '多人墊付總額與消費金額相差 NT$200',
        }),
      ).toBe(false)

      expect(
        shouldClearExpenseFormError('split', {
          amount: 1000,
          currency: 'TWD',
          exchangeRate: 1,
          needsExchangeRate: false,
          splitValid: false,
          splitErrorText: '多人墊付總額與消費金額相差 NT$50',
          displayedErrorText: '多人墊付總額與消費金額相差 NT$200',
        }),
      ).toBe(true)
    })

    it('金額修正為有效正數、或外幣匯率修正／切回同幣別時自動清除對應錯誤', () => {
      expect(
        shouldClearExpenseFormError('amount', {
          amount: 250,
          currency: 'TWD',
          exchangeRate: 1,
          needsExchangeRate: false,
          splitValid: true,
          splitErrorText: null,
          displayedErrorText: '請輸入大於 0 的金額',
        }),
      ).toBe(true)

      expect(
        shouldClearExpenseFormError('exchangeRate', {
          amount: 500,
          currency: 'TWD',
          exchangeRate: null,
          needsExchangeRate: false,
          splitValid: true,
          splitErrorText: null,
          displayedErrorText: '請輸入有效匯率',
        }),
      ).toBe(true)

      expect(
        shouldClearExpenseFormError('exchangeRate', {
          amount: 500,
          currency: 'JPY',
          exchangeRate: 0.21,
          needsExchangeRate: true,
          splitValid: true,
          splitErrorText: null,
          displayedErrorText: '請輸入有效匯率',
        }),
      ).toBe(true)
    })
  })

  describe('computeSplitSummaryMeta & serializeExpenseFormSnapshot', () => {
    it('正確計算多人墊付標籤、均攤每人金額與命中常用子群組徽章', () => {
      const multiPayerSplit: SplitConfig = {
        payerId: 'm1',
        payers: [
          { memberId: 'm1', amount: 200 },
          { memberId: 'm2', amount: 100 },
        ],
        mode: 'equal',
        shares: [
          { memberId: 'm1', isIncludedInRemainder: true, finalAmount: 150 },
          { memberId: 'm2', isIncludedInRemainder: true, finalAmount: 150 },
        ],
      }

      const meta = computeSplitSummaryMeta({
        project: BASE_PROJECT,
        txType: 'expense',
        amount: 300,
        currency: 'TWD',
        splitConfig: multiPayerSplit,
        splitDraftPreview: null,
        splitPreset: null,
        labels: SUMMARY_LABELS,
      })

      expect(meta.isSinglePayer).toBe(false)
      expect(meta.payerCapsuleText).toBe('2 人墊付')
      expect(meta.equalPerPersonAmount).toBe(150)
      expect(meta.groupBadgeLabel).toBe('男生組')
    })

    it('快照序列化偵測 feeBreakdown 與 note 變更且 cloneSplitConfig 隔離參考', () => {
      const cloned = cloneSplitConfig(VALID_SPLIT)
      expect(cloned).toEqual(VALID_SPLIT)
      expect(cloned?.shares[0]).not.toBe(VALID_SPLIT.shares[0])

      const snap1 = serializeExpenseFormSnapshot({
        txType: 'expense',
        amount: 1000,
        feeBreakdown: null,
        currency: 'TWD',
        exchangeRate: 1,
        categoryKey: 'cat_food',
        note: '午餐',
        date: '2026-06-01',
        time: '',
        links: [],
        receiptCount: 0,
        splitConfig: VALID_SPLIT,
      })
      const snap2 = serializeExpenseFormSnapshot({
        txType: 'expense',
        amount: 1100,
        feeBreakdown: { baseAmount: 1000, serviceFeePercent: 10 },
        currency: 'TWD',
        exchangeRate: 1,
        categoryKey: 'cat_food',
        note: '午餐',
        date: '2026-06-01',
        time: '',
        links: [],
        receiptCount: 0,
        splitConfig: VALID_SPLIT,
      })
      expect(snap1).not.toBe(snap2)
    })
  })
})
