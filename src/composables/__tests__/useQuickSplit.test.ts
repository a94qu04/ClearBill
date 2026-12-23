import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type {
  ProjectMember,
  ProjectSplitGroup,
  SplitConfig,
  SplitMode,
} from '@/schemas/ledgerSchema'
import {
  buildSplitHint,
  computeDistributedPayerAmounts,
  computeMultiPayerCheck,
  evaluateQuickSplit,
  hydrateQuickSplitState,
  initEqualPercents,
  normalizeTabMode,
  resolveDefaultPercents,
} from '@/composables/quickSplitHelpers'
import { useQuickSplit } from '@/composables/useQuickSplit'

const MEMBERS_3: ProjectMember[] = [
  { id: 'm1', name: '小明', avatarColor: '#10b981' },
  { id: 'm2', name: '小華', avatarColor: '#3b82f6' },
  { id: 'm3', name: '小美', avatarColor: '#f59e0b' },
]

const MEMBERS_WITH_POOL: ProjectMember[] = [
  ...MEMBERS_3,
  { id: 'pool_1', name: '公費袋', avatarColor: '#0f766e', isPool: true },
]

const mockT = (key: string, params?: Record<string, unknown>): string =>
  params ? `${key}:${JSON.stringify(params)}` : key

function setupComposable(overrides: {
  totalAmount?: number
  currency?: string
  members?: ProjectMember[]
  defaultPayerId?: string
  defaultPayerIds?: string[]
  initialMode?: SplitMode
  initialSplitConfig?: SplitConfig | null
  defaultSplitWeights?: Record<string, number>
  defaultSplitPercents?: Record<string, number>
  isRefund?: boolean
  resetKey?: number
} = {}) {
  const totalAmount = ref(overrides.totalAmount ?? 300)
  const currency = ref(overrides.currency ?? 'TWD')
  const members = ref<ProjectMember[]>(overrides.members ?? [...MEMBERS_3])
  const defaultPayerId = ref<string | undefined>(overrides.defaultPayerId ?? 'm1')
  const defaultPayerIds = ref<string[] | undefined>(overrides.defaultPayerIds)
  const initialMode = ref<SplitMode | undefined>(overrides.initialMode ?? 'equal')
  const initialSplitConfig = ref<SplitConfig | null | undefined>(
    overrides.initialSplitConfig ?? null,
  )
  const defaultSplitWeights = ref<Record<string, number> | undefined>(
    overrides.defaultSplitWeights,
  )
  const defaultSplitPercents = ref<Record<string, number> | undefined>(
    overrides.defaultSplitPercents,
  )
  const isRefund = ref(overrides.isRefund ?? false)
  const resetKey = ref(overrides.resetKey ?? 0)

  const onUpdateSplitConfig = vi.fn()
  const onUpdateSplitPreview = vi.fn()
  const onValidityChange = vi.fn()
  const onErrorChange = vi.fn()

  const api = useQuickSplit({
    getTotalAmount: () => totalAmount.value,
    getCurrency: () => currency.value,
    getMembers: () => members.value,
    getDefaultPayerId: () => defaultPayerId.value,
    getDefaultPayerIds: () => defaultPayerIds.value,
    getInitialMode: () => initialMode.value,
    getInitialSplitConfig: () => initialSplitConfig.value,
    getDefaultSplitWeights: () => defaultSplitWeights.value,
    getDefaultSplitPercents: () => defaultSplitPercents.value,
    getIsRefund: () => isRefund.value,
    getResetKey: () => resetKey.value,
    getLocale: () => 'zh-TW',
    t: mockT,
    onUpdateSplitConfig,
    onUpdateSplitPreview,
    onValidityChange,
    onErrorChange,
  })

  return {
    api,
    totalAmount,
    currency,
    members,
    defaultPayerId,
    defaultPayerIds,
    initialMode,
    initialSplitConfig,
    defaultSplitWeights,
    defaultSplitPercents,
    isRefund,
    resetKey,
    onUpdateSplitConfig,
    onUpdateSplitPreview,
    onValidityChange,
    onErrorChange,
  }
}

describe('quickSplitHelpers pure helpers', () => {
  it('normalizeTabMode 將 custom_plus_equal 與未定義皆歸入 equal 頁籤', () => {
    expect(normalizeTabMode('equal')).toBe('equal')
    expect(normalizeTabMode('custom_plus_equal')).toBe('equal')
    expect(normalizeTabMode('weight')).toBe('weight')
    expect(normalizeTabMode('percentage')).toBe('percentage')
    expect(normalizeTabMode(undefined)).toBe('equal')
  })

  it('initEqualPercents 與 resolveDefaultPercents 排除公費袋並確保總和精準等於 100%', () => {
    expect(initEqualPercents(MEMBERS_3)).toEqual([33.34, 33.33, 33.33])
    expect(initEqualPercents(MEMBERS_WITH_POOL)).toEqual([33.34, 33.33, 33.33, 0])

    // 全為公費袋時回退全成員均分
    const poolOnly: ProjectMember[] = [
      { id: 'pool_1', name: '公費1', avatarColor: '#0f766e', isPool: true },
      { id: 'pool_2', name: '公費2', avatarColor: '#0f766e', isPool: true },
    ]
    expect(initEqualPercents(poolOnly)).toEqual([50, 50])

    // 預設百分比總和合法時採用預設，無效時回退均分
    expect(
      resolveDefaultPercents(MEMBERS_3, { m1: 50, m2: 30, m3: 20 }),
    ).toEqual([50, 30, 20])
    expect(
      resolveDefaultPercents(MEMBERS_3, { m1: 50, m2: 20, m3: 10 }),
    ).toEqual([33.34, 33.33, 33.33])
  })

  it('computeDistributedPayerAmounts 依幣別最小單位精準分配多墊付人餘數', () => {
    // TWD 無小數：100 ÷ 3 → 34 / 33 / 33
    expect(
      computeDistributedPayerAmounts(MEMBERS_3, ['m1', 'm2', 'm3'], 100, 'TWD'),
    ).toEqual({ m1: 34, m2: 33, m3: 33 })

    // USD 兩位小數：10 ÷ 3 → 3.34 / 3.33 / 3.33
    expect(
      computeDistributedPayerAmounts(MEMBERS_3, ['m1', 'm2', 'm3'], 10, 'USD'),
    ).toEqual({ m1: 3.34, m2: 3.33, m3: 3.33 })

    // 總額歸零時清空
    expect(
      computeDistributedPayerAmounts(MEMBERS_3, ['m1', 'm2'], 0, 'TWD'),
    ).toEqual({ m1: null, m2: null, m3: null })
  })

  it('computeMultiPayerCheck 檢核少付、溢付與剛好吻合', () => {
    const short = computeMultiPayerCheck({
      isMultiPayer: true,
      payerId: 'm1',
      normalizedTotal: 100,
      currency: 'TWD',
      members: MEMBERS_3,
      multiPayerAmounts: { m1: 40, m2: 30, m3: null },
    })
    expect(short.isValid).toBe(false)
    expect(short.paidTotal).toBe(70)
    expect(short.diff).toBe(30)

    const exceed = computeMultiPayerCheck({
      isMultiPayer: true,
      payerId: 'm1',
      normalizedTotal: 100,
      currency: 'TWD',
      members: MEMBERS_3,
      multiPayerAmounts: { m1: 60, m2: 50, m3: null },
    })
    expect(exceed.isValid).toBe(false)
    expect(exceed.diff).toBe(-10)

    const exact = computeMultiPayerCheck({
      isMultiPayer: true,
      payerId: 'm1',
      normalizedTotal: 10,
      currency: 'USD',
      members: MEMBERS_3,
      multiPayerAmounts: { m1: 3.34, m2: 6.66, m3: null },
    })
    expect(exact.isValid).toBe(true)
    expect(exact.diff).toBe(0)
    expect(exact.payers).toEqual([
      { memberId: 'm1', amount: 3.34 },
      { memberId: 'm2', amount: 6.66 },
    ])
  })

  it('evaluateQuickSplit 攔截單人超過 100% 並回報正確錯誤碼', () => {
    const evalState = evaluateQuickSplit({
      members: MEMBERS_3,
      memberStateMap: {
        m1: { customAmount: null, isIncludedInRemainder: true, weight: 1, percent: 120 },
        m2: { customAmount: null, isIncludedInRemainder: false, weight: 0, percent: 0 },
        m3: { customAmount: null, isIncludedInRemainder: false, weight: 0, percent: 0 },
      },
      mode: 'percentage',
      effectiveSplitMode: 'percentage',
      normalizedTotal: 500,
      currency: 'TWD',
    })
    expect(evalState.result).toBeNull()
    expect(evalState.errorCode).toBe('ERR_PERCENT_TOTAL_INVALID')
  })

  it('hydrateQuickSplitState 正確還原編輯模式之多人墊付與四模式拆帳設定', () => {
    const savedConfig: SplitConfig = {
      payerId: 'm1',
      payers: [
        { memberId: 'm1', amount: 120 },
        { memberId: 'm2', amount: 180 },
      ],
      mode: 'custom_plus_equal',
      shares: [
        { memberId: 'm1', finalAmount: 100, customAmount: 100, isIncludedInRemainder: false },
        { memberId: 'm2', finalAmount: 100, customAmount: 0, isIncludedInRemainder: true },
        { memberId: 'm3', finalAmount: 100, customAmount: 0, isIncludedInRemainder: true },
      ],
    }

    const hydrated = hydrateQuickSplitState({
      members: MEMBERS_3,
      currency: 'TWD',
      totalAmount: 300,
      initialSplitConfig: savedConfig,
    })

    expect(hydrated.mode).toBe('equal')
    expect(hydrated.isMultiPayer).toBe(true)
    expect(hydrated.selectedMultiPayerIds).toEqual(['m1', 'm2'])
    expect(hydrated.multiPayerAmounts).toEqual({ m1: 120, m2: 180, m3: null })
    expect(hydrated.memberStates.m1.customAmount).toBe(100)
    expect(hydrated.memberStates.m1.isIncludedInRemainder).toBe(false)
    expect(hydrated.memberStates.m2.isIncludedInRemainder).toBe(true)
  })

  it('buildSplitHint 區分一般消費與退款之多人墊付少付／溢付文案', () => {
    const shortHint = buildSplitHint({
      normalizedTotal: 100,
      isMultiPayer: true,
      multiPayerCheck: { isValid: false, paidTotal: 80, diff: 20, payers: [] },
      evaluation: { result: null, errorCode: null, unallocatedRemainder: 0 },
      currentPercentTotal: 100,
      isRefund: true,
      currency: 'TWD',
      locale: 'zh-TW',
      t: mockT,
    })
    expect(shortHint?.tone).toBe('error')
    expect(shortHint?.text).toContain('split.errMultiReceiverShort')

    const exceedHint = buildSplitHint({
      normalizedTotal: 100,
      isMultiPayer: true,
      multiPayerCheck: { isValid: false, paidTotal: 120, diff: -20, payers: [] },
      evaluation: { result: null, errorCode: null, unallocatedRemainder: 0 },
      currentPercentTotal: 100,
      isRefund: false,
      currency: 'TWD',
      locale: 'zh-TW',
      t: mockT,
    })
    expect(exceedHint?.tone).toBe('error')
    expect(exceedHint?.text).toContain('split.errMultiPayerExceed')
  })
})

describe('useQuickSplit composable', () => {
  it('均攤無法整除時依最小單位分配餘數（TWD 與 USD）並守恆總額', async () => {
    const { api, totalAmount, currency } = setupComposable({
      totalAmount: 100,
      currency: 'TWD',
    })

    expect(api.effectiveSplitMode.value).toBe('equal')
    expect(api.shareByMemberId.value).toEqual({ m1: 34, m2: 33, m3: 33 })

    currency.value = 'USD'
    totalAmount.value = 10
    await nextTick()
    expect(api.shareByMemberId.value).toEqual({ m1: 3.34, m2: 3.33, m3: 3.33 })
  })

  it('大額外幣（999,999,999 JPY）拆帳總和 100% 守恆無精度遺失', () => {
    const { api } = setupComposable({
      totalAmount: 999_999_999,
      currency: 'JPY',
    })
    const sum = Object.values(api.shareByMemberId.value).reduce((a, b) => a + b, 0)
    expect(sum).toBe(999_999_999)
    expect(api.shareByMemberId.value).toEqual({
      m1: 333_333_333,
      m2: 333_333_333,
      m3: 333_333_333,
    })
  })

  it('均攤輸入指定金額自動轉為 custom_plus_equal，並檢核剛好吻合、超額與未分配餘額', async () => {
    const { api, onValidityChange, onErrorChange } = setupComposable({
      totalAmount: 300,
      currency: 'TWD',
    })

    // 1. m1 指定 120，其餘 m2/m3 均攤剩餘 180 → 各 90
    api.handleUpdateMemberCustomAmount({ memberId: 'm1', amount: 120 })
    api.handleToggleMemberRemainder({ memberId: 'm1', checked: false })
    await nextTick()
    expect(api.effectiveSplitMode.value).toBe('custom_plus_equal')
    expect(api.shareByMemberId.value).toEqual({ m1: 120, m2: 90, m3: 90 })
    expect(api.dynamicHint.value?.tone).toBe('success')
    expect(api.dynamicHint.value?.text).toContain('split.hintCustomRemaining')

    // 2. 指定金額剛好等於總額（無剩餘池）
    api.handleUpdateMemberCustomAmount({ memberId: 'm2', amount: 100 })
    api.handleUpdateMemberCustomAmount({ memberId: 'm3', amount: 80 })
    api.handleToggleMemberRemainder({ memberId: 'm2', checked: false })
    api.handleToggleMemberRemainder({ memberId: 'm3', checked: false })
    await nextTick()
    expect(api.dynamicHint.value?.text).toContain('split.hintCustomExact')
    expect(onValidityChange).toHaveBeenLastCalledWith(true)

    // 3. 指定金額未滿總額且無人勾選均攤剩餘 → ERR_UNALLOCATED_REMAINDER
    api.handleUpdateMemberCustomAmount({ memberId: 'm3', amount: 50 })
    await nextTick()
    expect(api.evaluation.value.errorCode).toBe('ERR_UNALLOCATED_REMAINDER')
    expect(api.evaluation.value.unallocatedRemainder).toBe(30)
    expect(onValidityChange).toHaveBeenLastCalledWith(false)
    expect(onErrorChange.mock.calls.at(-1)?.[0]).toContain(
      'split.errUnallocatedRemainder',
    )

    // 4. 指定金額超過總額 → ERR_CUSTOM_EXCEEDS_TOTAL
    api.handleUpdateMemberCustomAmount({ memberId: 'm3', amount: 200 })
    await nextTick()
    expect(api.evaluation.value.errorCode).toBe('ERR_CUSTOM_EXCEEDS_TOTAL')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)
  })

  it('份數模式支援小數步進與全員為 0 防呆，切換模式時自動回補預設值', async () => {
    const { api, onValidityChange } = setupComposable({
      totalAmount: 300,
      currency: 'TWD',
    })

    api.handleSwitchMode('weight')
    await nextTick()
    expect(api.mode.value).toBe('weight')
    expect(api.shareByMemberId.value).toEqual({ m1: 100, m2: 100, m3: 100 })

    // 步進 0.5 與小數權重（1.5 : 1 : 0.5 → 總份數 3 → 150 / 100 / 50）
    api.stepMemberWeight('m1', 0.5)
    api.stepMemberWeight('m3', -0.5)
    await nextTick()
    expect(api.memberStateMap.m1.weight).toBe(1.5)
    expect(api.memberStateMap.m3.weight).toBe(0.5)
    expect(api.shareByMemberId.value).toEqual({ m1: 150, m2: 100, m3: 50 })

    // 全員份數為 0 → ERR_INVALID_WEIGHTS
    api.selectNoneMembers()
    await nextTick()
    expect(api.evaluation.value.errorCode).toBe('ERR_INVALID_WEIGHTS')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)

    // 切回 equal 再切回 weight 時，因全為 0 會自動回補預設份數
    api.handleSwitchMode('equal')
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2', 'm3'])
    api.handleSwitchMode('weight')
    await nextTick()
    expect(api.evaluation.value.errorCode).toBeNull()
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })

  it('百分比模式檢核未滿 100%、超過 100% 與剛好 100%', async () => {
    const { api, onValidityChange } = setupComposable({
      totalAmount: 1000,
      currency: 'TWD',
    })

    api.handleSwitchMode('percentage')
    await nextTick()
    expect(api.currentPercentTotal.value).toBe(100)
    expect(onValidityChange).toHaveBeenLastCalledWith(true)

    // 未滿 100%
    api.handleUpdateMemberPercent({ memberId: 'm1', percent: 20 })
    await nextTick()
    expect(api.currentPercentTotal.value).toBe(86.66)
    expect(api.evaluation.value.errorCode).toBe('ERR_PERCENT_TOTAL_INVALID')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)

    // 超過 100%
    api.handleUpdateMemberPercent({ memberId: 'm1', percent: 50 })
    await nextTick()
    expect(api.currentPercentTotal.value).toBe(116.66)
    expect(api.evaluation.value.errorCode).toBe('ERR_PERCENT_TOTAL_INVALID')

    // 調整回 100%（50 / 30 / 20）
    api.handleUpdateMemberPercent({ memberId: 'm2', percent: 30 })
    api.handleUpdateMemberPercent({ memberId: 'm3', percent: 20 })
    await nextTick()
    expect(api.evaluation.value.errorCode).toBeNull()
    expect(api.shareByMemberId.value).toEqual({ m1: 500, m2: 300, m3: 200 })
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })

  it('公費袋預設排除分攤、成員勾選／全不選防呆、套用子群組與成員參考變更不洗掉勾選', async () => {
    const { api, members, onValidityChange } = setupComposable({
      totalAmount: 300,
      currency: 'TWD',
      members: [...MEMBERS_WITH_POOL],
    })

    // 預設排除公費袋
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2', 'm3'])

    // 取消勾選 m3
    api.toggleSplitMember('m3')
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2'])
    expect(api.shareByMemberId.value).toEqual({
      m1: 150,
      m2: 150,
      m3: 0,
      pool_1: 0,
    })

    // 模擬儲存子群組導致 members 陣列新參考但 ID 未變：不應洗掉使用者勾選
    members.value = MEMBERS_WITH_POOL.map((m) => ({ ...m }))
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2'])

    // 套用拆帳子群組
    const group: ProjectSplitGroup = {
      id: 'g1',
      name: '雙人組',
      memberIds: ['m2', 'm3'],
    }
    api.applySplitGroup(group)
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual(['m2', 'm3'])

    // 全不選（0 人防呆）
    api.selectNoneMembers()
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual([])
    expect(api.evaluation.value.errorCode).toBe('ERR_UNALLOCATED_REMAINDER')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)

    // 全選恢復（仍自動排除公費袋）
    api.selectAllMembers()
    await nextTick()
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2', 'm3'])
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })

  it('金額歸零時隱藏提示橫幅、輸出 splitConfig=null 與草稿 splitPreview', async () => {
    const { api, totalAmount, onUpdateSplitConfig, onUpdateSplitPreview, onValidityChange } =
      setupComposable({ totalAmount: 300, currency: 'TWD' })

    totalAmount.value = 0
    await nextTick()
    expect(api.dynamicHint.value).toBeNull()
    expect(onUpdateSplitConfig).toHaveBeenLastCalledWith(null)
    expect(onValidityChange).toHaveBeenLastCalledWith(false)
    const preview = onUpdateSplitPreview.mock.calls.at(-1)?.[0] as SplitConfig | null
    expect(preview).not.toBeNull()
    expect(preview?.payerId).toBe('m1')
    expect(preview?.shares.every((s) => s.finalAmount === 0)).toBe(true)
  })

  it('預設多墊付人隨總額自動均分，使用者手動編輯後不再自動覆寫', async () => {
    const { api, totalAmount } = setupComposable({
      totalAmount: 100,
      currency: 'TWD',
      defaultPayerIds: ['m1', 'm2'],
    })

    expect(api.isMultiPayer.value).toBe(true)
    expect(api.multiPayerAmounts.m1).toBe(50)
    expect(api.multiPayerAmounts.m2).toBe(50)

    // 總額變更 → 自動重分
    totalAmount.value = 101
    await nextTick()
    expect(api.multiPayerAmounts.m1).toBe(51)
    expect(api.multiPayerAmounts.m2).toBe(50)

    // 使用者手動編輯後，總額再變更不再自動覆寫
    api.handleUpdateMultiPayerAmount({ memberId: 'm1', amount: 80 })
    totalAmount.value = 200
    await nextTick()
    expect(api.multiPayerAmounts.m1).toBe(80)
    expect(api.multiPayerAmounts.m2).toBe(50)
    expect(api.multiPayerCheck.value.isValid).toBe(false)
    expect(api.multiPayerCheck.value.diff).toBe(70)
  })

  it('resetKey 變更時正確重置模式、墊付人與成員分攤狀態回專案預設', async () => {
    const { api, resetKey, onValidityChange } = setupComposable({
      totalAmount: 300,
      currency: 'TWD',
      defaultPayerId: 'm1',
      initialMode: 'equal',
      resetKey: 0,
    })

    // 使用者修改模式、墊付人與各成員比例
    api.handleSwitchMode('percentage')
    api.payerId.value = 'm2'
    api.handleUpdateMemberPercent({ memberId: 'm1', percent: 10 })
    await nextTick()
    expect(api.mode.value).toBe('percentage')
    expect(api.payerId.value).toBe('m2')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)

    // 觸發 resetKey 遞增（例如「存並續記」）
    resetKey.value += 1
    await nextTick()
    expect(api.mode.value).toBe('equal')
    expect(api.payerId.value).toBe('m1')
    expect(api.selectedSplitMemberIds.value).toEqual(['m1', 'm2', 'm3'])
    expect(api.shareByMemberId.value).toEqual({ m1: 100, m2: 100, m3: 100 })
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })
})
