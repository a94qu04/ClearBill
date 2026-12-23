import { computed, ref, watch, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLedgerStore } from '@/stores/ledgerStore'
import { snapWeightToHalfStep } from '@/core/ledgerHelpers'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

export function normalizeProjectDefaultSplitMode(mode: SplitMode): SplitMode {
  return mode === 'custom_plus_equal' ? 'equal' : mode
}

export function resolveProjectDefaultPayerIds(proj: Project): string[] {
  const memberIds = new Set(proj.members.map((m) => m.id))
  if (proj.defaultPayerIds && proj.defaultPayerIds.length > 0) {
    const valid = Array.from(
      new Set(proj.defaultPayerIds.filter((id) => memberIds.has(id))),
    )
    if (valid.length > 0) return valid
  }
  if (proj.defaultPayerId && memberIds.has(proj.defaultPayerId)) {
    return [proj.defaultPayerId]
  }
  return proj.members[0]?.id ? [proj.members[0].id] : []
}

function buildEqualPercentsForMembers(
  members: ProjectMember[],
): Record<string, number | null> {
  const humans = members.filter((m) => !m.isPool)
  const targets = humans.length > 0 ? humans : members
  const n = targets.length
  const map: Record<string, number | null> = {}
  if (n <= 0) return map
  const base = Math.floor(10000 / n) / 100
  const sumOthers = Number((base * (n - 1)).toFixed(2))
  targets.forEach((m, idx) => {
    map[m.id] = idx === 0 ? Number((100 - sumOthers).toFixed(2)) : base
  })
  return map
}

/**
 * 管理單一專案的「預設拆帳方式（平均／份數／百分比）」與「預設墊付人」即時生效狀態。
 * 所有變更直接寫入 ledgerStore，並在遠端協作更新專案時自動與最新成員清單保持同步。
 */
export function useProjectMemberPrefs(
  projectSource: MaybeRefOrGetter<Project>,
  onToast: (message: string) => void,
) {
  const { t } = useI18n()
  const store = useLedgerStore()

  const currentProject = computed(() => toValue(projectSource))

  const defaultSplitMode = ref<SplitMode>(
    normalizeProjectDefaultSplitMode(currentProject.value.defaultSplitMode),
  )
  const defaultWeights = ref<Record<string, number>>({})
  const defaultPercents = ref<Record<string, number | null>>({})
  const defaultPayerIds = ref<string[]>(
    resolveProjectDefaultPayerIds(currentProject.value),
  )
  const isUpdatingMemberPrefs = ref(false)

  const humanMembersForSplit = computed<
    Array<{ key: string; name: string; color?: string }>
  >(() => {
    const proj = currentProject.value
    const humans = proj.members.filter((m) => !m.isPool)
    const list = humans.length > 0 ? humans : proj.members
    return list.map((m) => ({
      key: m.id,
      name: m.name,
      color: m.avatarColor,
    }))
  })

  function hydrateSplitDraftsFromProject(proj: Project) {
    const humans = proj.members.filter((m) => !m.isPool)
    const targets = humans.length > 0 ? humans : proj.members
    const nextWeights: Record<string, number> = {}
    for (const m of targets) {
      const saved = proj.defaultSplitWeights?.[m.id]
      nextWeights[m.id] =
        typeof saved === 'number' && Number.isFinite(saved) && saved >= 0
          ? saved
          : 1
    }
    defaultWeights.value = nextWeights

    if (proj.defaultSplitPercents) {
      const nextPercents: Record<string, number | null> = {}
      let sum = 0
      for (const m of targets) {
        const saved = proj.defaultSplitPercents[m.id]
        const val =
          typeof saved === 'number' && Number.isFinite(saved) && saved >= 0
            ? saved
            : 0
        nextPercents[m.id] = val
        sum += val
      }
      defaultPercents.value =
        Math.abs(sum - 100) <= 0.05
          ? nextPercents
          : buildEqualPercentsForMembers(proj.members)
    } else {
      defaultPercents.value = buildEqualPercentsForMembers(proj.members)
    }
  }

  hydrateSplitDraftsFromProject(currentProject.value)

  watch(
    currentProject,
    (proj) => {
      defaultPayerIds.value = resolveProjectDefaultPayerIds(proj)
      defaultSplitMode.value = normalizeProjectDefaultSplitMode(
        proj.defaultSplitMode,
      )
      hydrateSplitDraftsFromProject(proj)
    },
    { deep: true },
  )

  const totalWeight = computed(() =>
    Number(
      humanMembersForSplit.value
        .reduce((acc, m) => {
          const w = Number(defaultWeights.value[m.key] ?? 0)
          return acc + (Number.isFinite(w) && w > 0 ? w : 0)
        }, 0)
        .toFixed(2),
    ),
  )

  const totalPercent = computed(() =>
    Number(
      humanMembersForSplit.value
        .reduce((acc, m) => {
          const p = Number(defaultPercents.value[m.key] ?? 0)
          return acc + (Number.isFinite(p) && p > 0 ? p : 0)
        }, 0)
        .toFixed(2),
    ),
  )

  const isPercentValid = computed(
    () => Math.abs(totalPercent.value - 100) <= 0.01,
  )

  async function persistDefaultSplitIfValid() {
    const proj = currentProject.value
    const mode = defaultSplitMode.value
    try {
      if (mode === 'equal') {
        await store.updateProject(proj.id, {
          defaultSplitMode: 'equal',
        })
        return
      }
      if (mode === 'weight') {
        const map: Record<string, number> = {}
        let totalW = 0
        for (const m of humanMembersForSplit.value) {
          const val = Number(defaultWeights.value[m.key] ?? 0)
          const { value: snapped } = snapWeightToHalfStep(val)
          map[m.key] = snapped
          totalW += snapped
        }
        if (totalW <= 0) return
        await store.updateProject(proj.id, {
          defaultSplitMode: 'weight',
          defaultSplitWeights: map,
        })
        return
      }
      if (mode === 'percentage') {
        const map: Record<string, number> = {}
        let totalPct = 0
        for (const m of humanMembersForSplit.value) {
          const val = Number(defaultPercents.value[m.key] ?? 0)
          const safe = Number.isFinite(val) && val >= 0 ? val : 0
          map[m.key] = safe
          totalPct += safe
        }
        if (Math.abs(Number(totalPct.toFixed(2)) - 100) > 0.01) return
        await store.updateProject(proj.id, {
          defaultSplitMode: 'percentage',
          defaultSplitPercents: map,
        })
      }
    } catch {
      onToast(t('home.saveFailed'))
    }
  }

  function updateDefaultSplitMode(mode: SplitMode) {
    defaultSplitMode.value = normalizeProjectDefaultSplitMode(mode)
    void persistDefaultSplitIfValid()
  }

  function updateWeight(payload: { key: string; value: number }) {
    defaultWeights.value = {
      ...defaultWeights.value,
      [payload.key]: payload.value,
    }
    void persistDefaultSplitIfValid()
  }

  function updatePercent(payload: { key: string; value: number | null }) {
    defaultPercents.value = {
      ...defaultPercents.value,
      [payload.key]: payload.value,
    }
    void persistDefaultSplitIfValid()
  }

  function resetSplitEqual() {
    const nextW: Record<string, number> = {}
    for (const m of humanMembersForSplit.value) {
      nextW[m.key] = 1
    }
    defaultWeights.value = nextW
    defaultPercents.value = buildEqualPercentsForMembers(
      currentProject.value.members,
    )
    void persistDefaultSplitIfValid()
  }

  /** 切換預設墊付人（即時生效，不需另按儲存） */
  async function toggleDefaultPayer(memberId: string) {
    if (isUpdatingMemberPrefs.value) return
    const proj = currentProject.value
    const prevIds = defaultPayerIds.value
    let nextIds: string[]
    if (prevIds.includes(memberId)) {
      if (prevIds.length <= 1) return
      nextIds = prevIds.filter((id) => id !== memberId)
    } else {
      nextIds = [...prevIds, memberId]
    }

    const wasPoolOnly =
      prevIds.length === 1 &&
      Boolean(proj.members.find((m) => m.id === prevIds[0])?.isPool)
    const nextHasPool = nextIds.some((id) =>
      Boolean(proj.members.find((m) => m.id === id)?.isPool),
    )
    const switchedToMember =
      wasPoolOnly && !nextHasPool
        ? nextIds
            .map((id) => proj.members.find((m) => m.id === id))
            .find((m): m is ProjectMember => Boolean(m && !m.isPool)) ?? null
        : null

    defaultPayerIds.value = nextIds
    isUpdatingMemberPrefs.value = true
    try {
      await store.updateProject(proj.id, {
        defaultPayerId: nextIds[0],
        defaultPayerIds: nextIds,
      })
      if (switchedToMember) {
        onToast(
          t('pool.switchedFromPoolToast', { name: switchedToMember.name }),
        )
      }
    } catch {
      defaultPayerIds.value = resolveProjectDefaultPayerIds(proj)
      onToast(t('home.saveFailed'))
    } finally {
      isUpdatingMemberPrefs.value = false
    }
  }

  return {
    defaultSplitMode,
    defaultWeights,
    defaultPercents,
    defaultPayerIds,
    totalWeight,
    totalPercent,
    isPercentValid,
    updateDefaultSplitMode,
    updateWeight,
    updatePercent,
    resetSplitEqual,
    toggleDefaultPayer,
  }
}
