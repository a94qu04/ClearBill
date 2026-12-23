<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ProjectCardAppearanceEditor from '@/components/settings/ProjectCardAppearanceEditor.vue'
import ProjectDataActionsSection from '@/components/settings/ProjectDataActionsSection.vue'
import ProjectDateRangeInput from '@/components/settings/ProjectDateRangeInput.vue'
import ProjectMemberManager from '@/components/settings/ProjectMemberManager.vue'
import SegmentedTabs, {
  type SegmentedTabOption,
} from '@/components/ui/SegmentedTabs.vue'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { snapWeightToHalfStep } from '@/core/ledgerHelpers'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

type ProjectSettingsSectionTab = 'basic' | 'members' | 'data'

interface Props {
  project: Project
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'projectDeleted'): void
  (e: 'projectArchived'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const activeTab = ref<ProjectSettingsSectionTab>('basic')

const settingsTabOptions = computed<
  SegmentedTabOption<ProjectSettingsSectionTab>[]
>(() => [
  { value: 'basic', label: t('project.settingsTabBasic') },
  { value: 'members', label: t('project.settingsTabMembers') },
  { value: 'data', label: t('project.settingsTabData') },
])

function normalizeDefaultSplitMode(mode: SplitMode): SplitMode {
  return mode === 'custom_plus_equal' ? 'equal' : mode
}

const editProjectName = ref(props.project.name)
const editProjectCurrency = ref(props.project.baseCurrency)
const editSettlementCurrency = ref(
  store.getProjectSettlementCurrency(props.project),
)
const editProjectStartDate = ref(props.project.startDate ?? '')
const editProjectEndDate = ref(props.project.endDate ?? '')
const editProjectDefaultSplitMode = ref<SplitMode>(
  normalizeDefaultSplitMode(props.project.defaultSplitMode),
)
const editDefaultWeights = ref<Record<string, number>>({})
const editDefaultPercents = ref<Record<string, number | null>>({})

function resolveProjectDefaultPayerIds(proj: Project): string[] {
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

const editProjectDefaultPayerIds = ref<string[]>(
  resolveProjectDefaultPayerIds(props.project),
)

const isUpdatingMemberPrefs = ref(false)

/** 切換預設墊付人（即時生效，不需另按儲存） */
async function toggleEditDefaultPayer(memberId: string) {
  if (isUpdatingMemberPrefs.value) return
  const prevIds = editProjectDefaultPayerIds.value
  let nextIds: string[]
  if (prevIds.includes(memberId)) {
    if (prevIds.length <= 1) return
    nextIds = prevIds.filter((id) => id !== memberId)
  } else {
    nextIds = [...prevIds, memberId]
  }

  const wasPoolOnly =
    prevIds.length === 1 &&
    Boolean(props.project.members.find((m) => m.id === prevIds[0])?.isPool)
  const nextHasPool = nextIds.some((id) =>
    Boolean(props.project.members.find((m) => m.id === id)?.isPool),
  )
  const switchedToMember =
    wasPoolOnly && !nextHasPool
      ? nextIds
          .map((id) => props.project.members.find((m) => m.id === id))
          .find((m): m is ProjectMember => Boolean(m && !m.isPool)) ?? null
      : null

  editProjectDefaultPayerIds.value = nextIds
  isUpdatingMemberPrefs.value = true
  try {
    await store.updateProject(props.project.id, {
      defaultPayerId: nextIds[0],
      defaultPayerIds: nextIds,
    })
    if (switchedToMember) {
      emit(
        'toast',
        t('pool.switchedFromPoolToast', { name: switchedToMember.name }),
      )
    }
  } catch {
    editProjectDefaultPayerIds.value = resolveProjectDefaultPayerIds(
      props.project,
    )
    emit('toast', t('home.saveFailed'))
  } finally {
    isUpdatingMemberPrefs.value = false
  }
}

const editProjectCardColor = ref<string | undefined>(props.project.cardColor)
const editProjectCardCoverImage = ref<string | undefined>(
  props.project.cardCoverImage,
)

const humanMembersForSplit = computed<
  Array<{ key: string; name: string; color?: string }>
>(() => {
  const humans = props.project.members.filter((m) => !m.isPool)
  const list = humans.length > 0 ? humans : props.project.members
  return list.map((m) => ({
    key: m.id,
    name: m.name,
    color: m.avatarColor,
  }))
})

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

function buildDefaultSplitDraftsFromProject(proj: Project) {
  const humans = proj.members.filter((m) => !m.isPool)
  const targets = humans.length > 0 ? humans : proj.members
  const nextWeights: Record<string, number> = {}
  for (const m of targets) {
    const saved = proj.defaultSplitWeights?.[m.id]
    nextWeights[m.id] =
      typeof saved === 'number' && Number.isFinite(saved) && saved >= 0 ? saved : 1
  }
  editDefaultWeights.value = nextWeights

  if (proj.defaultSplitPercents) {
    const nextPercents: Record<string, number | null> = {}
    let sum = 0
    for (const m of targets) {
      const saved = proj.defaultSplitPercents[m.id]
      const val =
        typeof saved === 'number' && Number.isFinite(saved) && saved >= 0 ? saved : 0
      nextPercents[m.id] = val
      sum += val
    }
    editDefaultPercents.value =
      Math.abs(sum - 100) <= 0.05
        ? nextPercents
        : buildEqualPercentsForMembers(proj.members)
  } else {
    editDefaultPercents.value = buildEqualPercentsForMembers(proj.members)
  }
}

buildDefaultSplitDraftsFromProject(props.project)

async function persistDefaultSplitIfValid() {
  const mode = editProjectDefaultSplitMode.value
  try {
    if (mode === 'equal') {
      await store.updateProject(props.project.id, {
        defaultSplitMode: 'equal',
      })
      return
    }
    if (mode === 'weight') {
      const map: Record<string, number> = {}
      let totalW = 0
      for (const m of humanMembersForSplit.value) {
        const val = Number(editDefaultWeights.value[m.key] ?? 0)
        const { value: snapped } = snapWeightToHalfStep(val)
        map[m.key] = snapped
        totalW += snapped
      }
      if (totalW <= 0) return
      await store.updateProject(props.project.id, {
        defaultSplitMode: 'weight',
        defaultSplitWeights: map,
      })
      return
    }
    if (mode === 'percentage') {
      const map: Record<string, number> = {}
      let totalPct = 0
      for (const m of humanMembersForSplit.value) {
        const val = Number(editDefaultPercents.value[m.key] ?? 0)
        const safe = Number.isFinite(val) && val >= 0 ? val : 0
        map[m.key] = safe
        totalPct += safe
      }
      if (Math.abs(Number(totalPct.toFixed(2)) - 100) > 0.01) return
      await store.updateProject(props.project.id, {
        defaultSplitMode: 'percentage',
        defaultSplitPercents: map,
      })
    }
  } catch {
    emit('toast', t('home.saveFailed'))
  }
}

function handleUpdateDefaultSplitMode(mode: SplitMode) {
  editProjectDefaultSplitMode.value = normalizeDefaultSplitMode(mode)
  void persistDefaultSplitIfValid()
}

function handleUpdateEditWeight(payload: { key: string; value: number }) {
  editDefaultWeights.value = {
    ...editDefaultWeights.value,
    [payload.key]: payload.value,
  }
  void persistDefaultSplitIfValid()
}

function handleUpdateEditPercent(payload: { key: string; value: number | null }) {
  editDefaultPercents.value = {
    ...editDefaultPercents.value,
    [payload.key]: payload.value,
  }
  void persistDefaultSplitIfValid()
}

function handleResetEditSplitEqual() {
  const nextW: Record<string, number> = {}
  for (const m of humanMembersForSplit.value) {
    nextW[m.key] = 1
  }
  editDefaultWeights.value = nextW
  editDefaultPercents.value = buildEqualPercentsForMembers(props.project.members)
  void persistDefaultSplitIfValid()
}

function captureBasicDraft(): string {
  return JSON.stringify({
    name: editProjectName.value,
    baseCurrency: editProjectCurrency.value,
    settlementCurrency: editSettlementCurrency.value,
    startDate: editProjectStartDate.value,
    endDate: editProjectEndDate.value,
    cardColor: editProjectCardColor.value ?? null,
    cardCoverImage: editProjectCardCoverImage.value ?? null,
  })
}

let syncedProjectId = props.project.id
let lastSyncedBasicSnapshot = captureBasicDraft()

function hydrateSettingsFromProject(proj: Project) {
  editProjectName.value = proj.name
  editProjectCurrency.value = proj.baseCurrency
  editSettlementCurrency.value = store.getProjectSettlementCurrency(proj)
  editProjectStartDate.value = proj.startDate ?? ''
  editProjectEndDate.value = proj.endDate ?? ''
  editProjectDefaultSplitMode.value = normalizeDefaultSplitMode(
    proj.defaultSplitMode,
  )
  buildDefaultSplitDraftsFromProject(proj)
  editProjectDefaultPayerIds.value = resolveProjectDefaultPayerIds(proj)
  editProjectCardColor.value = proj.cardColor
  editProjectCardCoverImage.value = proj.cardCoverImage
  syncedProjectId = proj.id
  lastSyncedBasicSnapshot = captureBasicDraft()
}

// 多人協作推送遠端更新時，基本與外觀表單僅於切換專案或尚未修改時同步覆寫；即時生效之成員／預設墊付則保持同步
watch(
  () => props.project,
  (proj) => {
    const switchedProject = proj.id !== syncedProjectId
    const isBasicClean = captureBasicDraft() === lastSyncedBasicSnapshot
    if (switchedProject || isBasicClean) {
      hydrateSettingsFromProject(proj)
      return
    }
    editProjectDefaultPayerIds.value = resolveProjectDefaultPayerIds(proj)
    editProjectDefaultSplitMode.value = normalizeDefaultSplitMode(
      proj.defaultSplitMode,
    )
    buildDefaultSplitDraftsFromProject(proj)
  },
  { deep: true },
)

const previewDefaultPayers = computed<ProjectMember[]>(() => {
  const memberById = new Map(props.project.members.map((m) => [m.id, m]))
  const resolved = editProjectDefaultPayerIds.value
    .map((id) => memberById.get(id))
    .filter((m): m is ProjectMember => Boolean(m))
  if (resolved.length > 0) return resolved
  const firstHuman =
    props.project.members.find((m) => !m.isPool) ?? props.project.members[0]
  return firstHuman ? [firstHuman] : []
})

const previewPreferPoolPayer = computed(
  () =>
    previewDefaultPayers.value.length === 1 &&
    Boolean(previewDefaultPayers.value[0]?.isPool),
)

/** 確保下拉選單一律包含專案目前記帳／結帳幣別（即使為非常用共享幣別也不空白） */
const currencyOptions = computed<string[]>(() => {
  const list = [...store.availableCurrencies]
  const currentBase = props.project.baseCurrency.trim().toUpperCase()
  const currentSettle = editSettlementCurrency.value.trim().toUpperCase()
  if (currentSettle && !list.includes(currentSettle)) {
    list.unshift(currentSettle)
  }
  if (currentBase && !list.includes(currentBase)) {
    list.unshift(currentBase)
  }
  return list
})

const isSaving = ref(false)

async function handleSaveProjectSettings() {
  if (isSaving.value) return
  if (!editProjectName.value.trim()) {
    emit('toast', t('validation.projectNameRequired'))
    return
  }

  if (
    editProjectStartDate.value &&
    editProjectEndDate.value &&
    editProjectEndDate.value < editProjectStartDate.value
  ) {
    emit('toast', t('validation.dateRangeInvalid'))
    return
  }

  isSaving.value = true
  try {
    const currencyChanged =
      editProjectCurrency.value.trim().toUpperCase() !==
      props.project.baseCurrency.trim().toUpperCase()
    const existingTxCount = store.getProjectTransactionCount(props.project.id)

    if (currencyChanged && existingTxCount > 0) {
      if (
        store.getLiveExchangeRate(
          props.project.baseCurrency,
          editProjectCurrency.value,
        ) === null
      ) {
        await store.refreshExchangeRates(false)
      }
      const rate = store.getEffectiveExchangeRate(
        props.project.baseCurrency,
        editProjectCurrency.value,
      )
      if (rate === null || !Number.isFinite(rate) || rate <= 0) {
        emit('toast', t('project.liveRateUnavailableToast'))
        editProjectCurrency.value = props.project.baseCurrency
        return
      }
      const confirmed = await askConfirm({
        title: t('project.currencyLabel'),
        message: t('project.changeCurrencyConfirm', {
          from: props.project.baseCurrency,
          to: editProjectCurrency.value,
          count: existingTxCount,
          rate,
        }),
        tone: 'primary',
      })
      if (!confirmed) {
        editProjectCurrency.value = props.project.baseCurrency
        return
      }
    }

    const saved = await store.updateProject(props.project.id, {
      name: editProjectName.value,
      baseCurrency: editProjectCurrency.value,
      startDate: editProjectStartDate.value || null,
      endDate: editProjectEndDate.value || null,
      cardColor: editProjectCardColor.value ?? null,
      cardCoverImage: editProjectCardCoverImage.value ?? null,
    })

    // 結帳幣別為本機裝置視角偏好，獨立儲存不覆蓋遠端共享專案
    const targetSettlement = editSettlementCurrency.value.trim().toUpperCase()
    if (
      targetSettlement &&
      targetSettlement !== store.getProjectSettlementCurrency(saved ?? props.project)
    ) {
      await store.updateProjectSettlementCurrency(
        props.project.id,
        targetSettlement,
      )
    }

    if (saved) {
      hydrateSettingsFromProject(saved)
    }
    emit('toast', t('project.projectUpdatedToast'))
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- 三大設定分頁：基本與外觀 / 成員管理 / 資料與管理 -->
    <SegmentedTabs
      v-model="activeTab"
      :options="settingsTabOptions"
      :aria-label="t('project.settingsTabsAria')"
      size="md"
      full-width
    />

    <!-- i. 基本與外觀 -->
    <section
      v-if="activeTab === 'basic'"
      class="rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
    >
      <form class="space-y-4" @submit.prevent="handleSaveProjectSettings">
        <!-- 專案名稱 -->
        <div>
          <label class="mb-1 block text-[11px] font-semibold text-slate-500">
            {{ t('project.nameLabel') }}
          </label>
          <input
            v-model="editProjectName"
            type="text"
            maxlength="100"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <!-- 記帳幣別、結帳幣別 -->
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="mb-1 block text-[11px] font-semibold text-slate-500">
              {{ t('project.currencyLabel') }}
            </label>
            <select
              v-model="editProjectCurrency"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option
                v-for="code in currencyOptions"
                :key="code"
                :value="code"
              >
                {{ code }}
              </option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-[11px] font-semibold text-slate-500">
              {{ t('project.settlementCurrencyLabel') }}
            </label>
            <select
              v-model="editSettlementCurrency"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option
                v-for="code in currencyOptions"
                :key="code"
                :value="code"
              >
                {{ code }}
              </option>
            </select>
            <p class="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
              {{ t('project.settlementCurrencyLocalHint') }}
            </p>
          </div>
        </div>

        <!-- 專案時間區段（選填：開始日、結束日） -->
        <ProjectDateRangeInput
          v-model:start-date="editProjectStartDate"
          v-model:end-date="editProjectEndDate"
          compact
        />

        <!-- 專案小卡背景預覽（1×1、2×1、內頁同列左右滑動檢視）與外觀控制 -->
        <div class="border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <ProjectCardAppearanceEditor
            v-model:card-color="editProjectCardColor"
            v-model:card-cover-image="editProjectCardCoverImage"
            :project="project"
            :project-name="editProjectName"
            :project-currency="editProjectCurrency"
            :start-date="editProjectStartDate"
            :end-date="editProjectEndDate"
            :total-expense="store.getProjectTotalExpense(project.id)"
            :pool-balance="store.getProjectPoolBalance(project.id)"
            :prefer-pool-payer="previewPreferPoolPayer"
            :default-payers="previewDefaultPayers"
            @toast="emit('toast', $event)"
          />
        </div>

        <!-- 單一儲存按鈕（統一放底部右下角） -->
        <div class="flex justify-end border-t border-slate-100 pt-3 dark:border-slate-800">
          <button
            type="submit"
            :disabled="isSaving"
            class="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            {{ t('project.saveProjectSettings') }}
          </button>
        </div>
      </form>
    </section>

    <!-- ii. 成員管理 -->
    <ProjectMemberManager
      v-else-if="activeTab === 'members'"
      :project="project"
      :default-split-mode="editProjectDefaultSplitMode"
      :default-weights="editDefaultWeights"
      :default-percents="editDefaultPercents"
      :default-payer-ids="editProjectDefaultPayerIds"
      @update:default-split-mode="handleUpdateDefaultSplitMode"
      @update-weight="handleUpdateEditWeight"
      @update-percent="handleUpdateEditPercent"
      @reset-split-equal="handleResetEditSplitEqual"
      @toggle-default-payer="toggleEditDefaultPayer"
      @toast="emit('toast', $event)"
    />

    <!-- iii. 資料與管理 -->
    <ProjectDataActionsSection
      v-else
      :project="project"
      @project-archived="emit('projectArchived')"
      @project-deleted="emit('projectDeleted')"
      @toast="emit('toast', $event)"
    />
  </div>
</template>
