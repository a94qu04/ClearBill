import { effectScope, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeProjectDefaultSplitMode,
  resolveProjectDefaultPayerIds,
  useProjectMemberPrefs,
} from '@/composables/useProjectMemberPrefs'
import type { Project } from '@/schemas/ledgerSchema'

const mockUpdateProject = vi.fn()

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}))

vi.mock('@/stores/ledgerStore', () => ({
  useLedgerStore: () => ({
    updateProject: mockUpdateProject,
  }),
}))

function createProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    schemaVersion: 1,
    name: '京都旅行',
    baseCurrency: 'TWD',
    defaultSplitMode: 'equal',
    defaultPayerId: 'm1',
    defaultPayerIds: ['m1'],
    isActive: true,
    members: [
      { id: 'm1', name: '小明' },
      { id: 'm2', name: '小華' },
      { id: 'm3', name: '小美' },
    ],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

function flushPromises() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('useProjectMemberPrefs 純函式輔助', () => {
  it('normalizeProjectDefaultSplitMode 應將 custom_plus_equal 轉為 equal，其餘保留', () => {
    expect(normalizeProjectDefaultSplitMode('custom_plus_equal')).toBe('equal')
    expect(normalizeProjectDefaultSplitMode('equal')).toBe('equal')
    expect(normalizeProjectDefaultSplitMode('weight')).toBe('weight')
    expect(normalizeProjectDefaultSplitMode('percentage')).toBe('percentage')
  })

  it('resolveProjectDefaultPayerIds 應依序過濾無效成員、回退 defaultPayerId 或首位成員，無成員時回傳空陣列', () => {
    expect(
      resolveProjectDefaultPayerIds(
        createProject({
          defaultPayerIds: ['m2', 'deleted', 'm2'],
          defaultPayerId: 'm1',
        }),
      ),
    ).toEqual(['m2'])

    expect(
      resolveProjectDefaultPayerIds(
        createProject({
          defaultPayerIds: ['deleted'],
          defaultPayerId: 'm3',
        }),
      ),
    ).toEqual(['m3'])

    expect(
      resolveProjectDefaultPayerIds(
        createProject({
          defaultPayerIds: ['deleted-a'],
          defaultPayerId: 'deleted-b',
        }),
      ),
    ).toEqual(['m1'])

    expect(
      resolveProjectDefaultPayerIds(
        createProject({
          members: [],
          defaultPayerIds: ['m1'],
          defaultPayerId: 'm1',
        }),
      ),
    ).toEqual([])
  })
})

describe('useProjectMemberPrefs 邊界情境', () => {
  beforeEach(() => {
    mockUpdateProject.mockReset()
    mockUpdateProject.mockResolvedValue(undefined)
  })

  describe('1. 切換預設拆帳模式：合計計算、重設與防呆', () => {
    it('初始化時應排除公費袋成員，且未儲存百分比時自動均分合計為 100%', () => {
      const project = ref(
        createProject({
          members: [
            { id: 'm1', name: '小明' },
            { id: 'm2', name: '小華' },
            { id: 'm3', name: '小美' },
            { id: 'pool', name: '公費袋', isPool: true },
          ],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()

      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      expect(prefs.defaultWeights.value).toEqual({ m1: 1, m2: 1, m3: 1 })
      expect(prefs.totalWeight.value).toBe(3)
      expect(prefs.defaultPercents.value).toEqual({
        m1: 33.34,
        m2: 33.33,
        m3: 33.33,
      })
      expect(prefs.totalPercent.value).toBe(100)
      expect(prefs.isPercentValid.value).toBe(true)

      scope.stop()
    })

    it('切換至百分比模式且合計不等於 100% 時應阻擋寫入；修正為 100% 或重設後才寫入', async () => {
      const project = ref(
        createProject({
          members: [
            { id: 'm1', name: '小明' },
            { id: 'm2', name: '小華' },
          ],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      // 切換為百分比模式：初始 50 / 50 合法，應寫入
      prefs.updateDefaultSplitMode('percentage')
      await flushPromises()
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'percentage',
        defaultSplitPercents: { m1: 50, m2: 50 },
      })

      mockUpdateProject.mockClear()

      // 修改 m1 為 60%，合計 110% -> 不合法，不得寫入
      prefs.updatePercent({ key: 'm1', value: 60 })
      await flushPromises()
      expect(prefs.totalPercent.value).toBe(110)
      expect(prefs.isPercentValid.value).toBe(false)
      expect(mockUpdateProject).not.toHaveBeenCalled()

      // 修改 m2 為 null，合計 60% -> 不合法，不得寫入
      prefs.updatePercent({ key: 'm2', value: null })
      await flushPromises()
      expect(prefs.totalPercent.value).toBe(60)
      expect(prefs.isPercentValid.value).toBe(false)
      expect(mockUpdateProject).not.toHaveBeenCalled()

      // 修改 m2 為 40%，合計 100% -> 合法，應寫入
      prefs.updatePercent({ key: 'm2', value: 40 })
      await flushPromises()
      expect(prefs.totalPercent.value).toBe(100)
      expect(prefs.isPercentValid.value).toBe(true)
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'percentage',
        defaultSplitPercents: { m1: 60, m2: 40 },
      })

      // 再次弄成不合法後呼叫 resetSplitEqual() -> 應重設為 50 / 50 並寫入
      mockUpdateProject.mockClear()
      prefs.updatePercent({ key: 'm1', value: 10 })
      expect(prefs.isPercentValid.value).toBe(false)
      expect(mockUpdateProject).not.toHaveBeenCalled()

      prefs.resetSplitEqual()
      await flushPromises()
      expect(prefs.defaultPercents.value).toEqual({ m1: 50, m2: 50 })
      expect(prefs.totalPercent.value).toBe(100)
      expect(prefs.isPercentValid.value).toBe(true)
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'percentage',
        defaultSplitPercents: { m1: 50, m2: 50 },
      })

      scope.stop()
    })

    it('切換至份數模式時，總份數為 0 應阻擋寫入；非 0 時應對齊 0.5 步階並寫入', async () => {
      const project = ref(
        createProject({
          members: [
            { id: 'm1', name: '小明' },
            { id: 'm2', name: '小華' },
          ],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      prefs.updateDefaultSplitMode('weight')
      await flushPromises()
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'weight',
        defaultSplitWeights: { m1: 1, m2: 1 },
      })

      mockUpdateProject.mockClear()
      // 將兩人都設為 0 -> 總份數 0 不得寫入
      prefs.updateWeight({ key: 'm1', value: 0 })
      await flushPromises()
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      mockUpdateProject.mockClear()

      prefs.updateWeight({ key: 'm2', value: 0 })
      await flushPromises()
      expect(prefs.totalWeight.value).toBe(0)
      expect(mockUpdateProject).not.toHaveBeenCalled()

      // 設為 1.3 -> snapWeightToHalfStep 對齊為 1.5
      prefs.updateWeight({ key: 'm1', value: 1.3 })
      await flushPromises()
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'weight',
        defaultSplitWeights: { m1: 1.5, m2: 0 },
      })

      // 重設回平均 -> 全員份數回到 1 並寫入
      mockUpdateProject.mockClear()
      prefs.resetSplitEqual()
      await flushPromises()
      expect(prefs.defaultWeights.value).toEqual({ m1: 1, m2: 1 })
      expect(prefs.totalWeight.value).toBe(2)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'weight',
        defaultSplitWeights: { m1: 1, m2: 1 },
      })

      scope.stop()
    })

    it('切換至均攤模式或 custom_plus_equal 時應正規化為 equal 並寫入', async () => {
      const project = ref(createProject({ defaultSplitMode: 'weight' }))
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      prefs.updateDefaultSplitMode('custom_plus_equal')
      await flushPromises()
      expect(prefs.defaultSplitMode.value).toBe('equal')
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'equal',
      })

      scope.stop()
    })
  })

  describe('2. 刪除目前被設為預設墊付人的成員時狀態回退或清空', () => {
    it('刪除單一預設墊付人後，應自動回退至剩餘第一位成員，並重算失效的百分比', async () => {
      const project = ref(
        createProject({
          defaultPayerId: 'm1',
          defaultPayerIds: ['m1'],
          defaultSplitMode: 'percentage',
          defaultSplitPercents: { m1: 50, m2: 30, m3: 20 },
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      expect(prefs.defaultPayerIds.value).toEqual(['m1'])
      expect(prefs.defaultPercents.value).toEqual({ m1: 50, m2: 30, m3: 20 })

      // 刪除 m1（目前預設墊付人）
      project.value = {
        ...project.value,
        members: [
          { id: 'm2', name: '小華' },
          { id: 'm3', name: '小美' },
        ],
      }
      await nextTick()

      // 預設墊付人應回退為剩餘第一位 m2
      expect(prefs.defaultPayerIds.value).toEqual(['m2'])
      // 原先 m2(30) + m3(20) = 50 != 100，應自動重算為均分 50 / 50
      expect(prefs.defaultPercents.value).toEqual({ m2: 50, m3: 50 })
      expect(prefs.totalPercent.value).toBe(100)
      expect(prefs.isPercentValid.value).toBe(true)

      scope.stop()
    })

    it('多人預設墊付情境下刪除其中一人，應保留其餘有效墊付人', async () => {
      const project = ref(
        createProject({
          defaultPayerId: 'm1',
          defaultPayerIds: ['m1', 'm2'],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      expect(prefs.defaultPayerIds.value).toEqual(['m1', 'm2'])

      project.value = {
        ...project.value,
        members: [
          { id: 'm2', name: '小華' },
          { id: 'm3', name: '小美' },
        ],
      }
      await nextTick()

      expect(prefs.defaultPayerIds.value).toEqual(['m2'])

      scope.stop()
    })

    it('所有成員皆被刪除時，預設墊付人應清空為空陣列', async () => {
      const project = ref(
        createProject({
          defaultPayerId: 'm1',
          defaultPayerIds: ['m1'],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      project.value = {
        ...project.value,
        members: [],
      }
      await nextTick()

      expect(prefs.defaultPayerIds.value).toEqual([])
      expect(prefs.defaultWeights.value).toEqual({})
      expect(prefs.defaultPercents.value).toEqual({})

      scope.stop()
    })
  })

  describe('3. 連續快速修改偏好設定時，狀態同步一致且無覆蓋或異常', () => {
    it('toggleDefaultPayer 寫入進行中時應鎖定防重入，避免併發覆蓋；完成後可再次切換', async () => {
      let resolveFirst!: () => void
      const firstPromise = new Promise<void>((resolve) => {
        resolveFirst = resolve
      })
      mockUpdateProject
        .mockImplementationOnce(() => firstPromise)
        .mockResolvedValueOnce(undefined)

      const project = ref(
        createProject({
          defaultPayerId: 'm1',
          defaultPayerIds: ['m1'],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      // 連續快速點擊 m2 與 m3
      const p1 = prefs.toggleDefaultPayer('m2')
      const p2 = prefs.toggleDefaultPayer('m3')
      await p2

      // 第二次應被 isUpdatingMemberPrefs 擋下，僅有一次寫入且狀態停在 ['m1', 'm2']
      expect(mockUpdateProject).toHaveBeenCalledTimes(1)
      expect(prefs.defaultPayerIds.value).toEqual(['m1', 'm2'])

      resolveFirst()
      await p1

      // 第一筆完成解鎖後，再點擊 m3 應正常加入
      await prefs.toggleDefaultPayer('m3')
      expect(mockUpdateProject).toHaveBeenCalledTimes(2)
      expect(prefs.defaultPayerIds.value).toEqual(['m1', 'm2', 'm3'])
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultPayerId: 'm1',
        defaultPayerIds: ['m1', 'm2', 'm3'],
      })

      scope.stop()
    })

    it('不可取消勾選最後一位預設墊付人；寫入失敗時應正確回滾並提示錯誤', async () => {
      const project = ref(
        createProject({
          defaultPayerId: 'm1',
          defaultPayerIds: ['m1'],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      // 僅剩一位預設墊付人時再次點擊不得取消
      await prefs.toggleDefaultPayer('m1')
      expect(mockUpdateProject).not.toHaveBeenCalled()
      expect(prefs.defaultPayerIds.value).toEqual(['m1'])

      // 模擬寫入失敗 -> 應回滾並觸發 toast，且解鎖後可再次操作
      mockUpdateProject.mockRejectedValueOnce(new Error('DB write failed'))
      await prefs.toggleDefaultPayer('m2')
      expect(prefs.defaultPayerIds.value).toEqual(['m1'])
      expect(onToast).toHaveBeenCalledWith('home.saveFailed')

      mockUpdateProject.mockResolvedValueOnce(undefined)
      await prefs.toggleDefaultPayer('m2')
      expect(prefs.defaultPayerIds.value).toEqual(['m1', 'm2'])

      scope.stop()
    })

    it('連續快速修改多位成員百分比與切換模式時，僅在合計合法時寫入且最終狀態一致', async () => {
      const project = ref(
        createProject({
          members: [
            { id: 'm1', name: '小明' },
            { id: 'm2', name: '小華' },
            { id: 'm3', name: '小美' },
          ],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      // 連續快速操作：切百分比 -> 依序改 m1=50, m2=30, m3=20
      prefs.updateDefaultSplitMode('percentage')
      prefs.updatePercent({ key: 'm1', value: 50 })
      prefs.updatePercent({ key: 'm2', value: 30 })
      prefs.updatePercent({ key: 'm3', value: 20 })
      await flushPromises()

      // 第一次切模式(100%) + 最後一次 m3=20(100%) 合計合法，中間兩次(116.66%, 113.33%)被阻擋
      expect(mockUpdateProject).toHaveBeenCalledTimes(2)
      expect(prefs.defaultPercents.value).toEqual({ m1: 50, m2: 30, m3: 20 })
      expect(prefs.totalPercent.value).toBe(100)
      expect(prefs.isPercentValid.value).toBe(true)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'percentage',
        defaultSplitPercents: { m1: 50, m2: 30, m3: 20 },
      })

      scope.stop()
    })

    it('連續快速修改份數且非同步寫入成功後，最後一筆 payload 應包含完整累積變更', async () => {
      const project = ref(
        createProject({
          defaultSplitMode: 'weight',
          members: [
            { id: 'm1', name: '小明' },
            { id: 'm2', name: '小華' },
          ],
        }),
      )
      const onToast = vi.fn()
      const scope = effectScope()
      const prefs = scope.run(() => useProjectMemberPrefs(project, onToast))!

      prefs.updateWeight({ key: 'm1', value: 2 })
      prefs.updateWeight({ key: 'm2', value: 3 })
      prefs.updateWeight({ key: 'm1', value: 2.5 })
      await flushPromises()

      expect(prefs.defaultWeights.value).toEqual({ m1: 2.5, m2: 3 })
      expect(prefs.totalWeight.value).toBe(5.5)
      expect(mockUpdateProject).toHaveBeenLastCalledWith('proj-1', {
        defaultSplitMode: 'weight',
        defaultSplitWeights: { m1: 2.5, m2: 3 },
      })

      // 寫入失敗時應透過 onToast 回報
      mockUpdateProject.mockRejectedValueOnce(new Error('quota exceeded'))
      prefs.updateWeight({ key: 'm2', value: 4 })
      await flushPromises()
      expect(onToast).toHaveBeenCalledWith('home.saveFailed')

      scope.stop()
    })
  })
})
