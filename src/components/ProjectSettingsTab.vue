<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  ArchiveRestore,
  Trash2,
} from 'lucide-vue-next'
import ProjectCardAppearanceEditor from '@/components/settings/ProjectCardAppearanceEditor.vue'
import ProjectDataActionsSection from '@/components/settings/ProjectDataActionsSection.vue'
import ProjectDateRangeInput from '@/components/settings/ProjectDateRangeInput.vue'
import ProjectMemberManager from '@/components/settings/ProjectMemberManager.vue'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { snapWeightToHalfStep } from '@/core/ledgerHelpers'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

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

function normalizeDefaultSplitMode(mode: SplitMode): SplitMode {
  return mode === 'custom_plus_equal' ? 'equal' : mode
}

const editProjectName = ref(props.project.name)
const editProjectCurrency = ref(props.project.baseCurrency)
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

function toggleEditDefaultPayer(memberId: string) {
  const cur = editProjectDefaultPayerIds.value
  if (cur.includes(memberId)) {
    if (cur.length <= 1) return
    editProjectDefaultPayerIds.value = cur.filter((id) => id !== memberId)
  } else {
    editProjectDefaultPayerIds.value = [...cur, memberId]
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

function handleUpdateEditWeight(payload: { key: string; value: number }) {
  editDefaultWeights.value = {
    ...editDefaultWeights.value,
    [payload.key]: payload.value,
  }
}

function handleUpdateEditPercent(payload: { key: string; value: number | null }) {
  editDefaultPercents.value = {
    ...editDefaultPercents.value,
    [payload.key]: payload.value,
  }
}

function handleResetEditSplitEqual() {
  const nextW: Record<string, number> = {}
  for (const m of humanMembersForSplit.value) {
    nextW[m.key] = 1
  }
  editDefaultWeights.value = nextW
  editDefaultPercents.value = buildEqualPercentsForMembers(props.project.members)
}

function captureSettingsDraft(): string {
  return JSON.stringify({
    name: editProjectName.value,
    baseCurrency: editProjectCurrency.value,
    startDate: editProjectStartDate.value,
    endDate: editProjectEndDate.value,
    defaultSplitMode: editProjectDefaultSplitMode.value,
    defaultSplitWeights: editDefaultWeights.value,
    defaultSplitPercents: editDefaultPercents.value,
    defaultPayerIds: editProjectDefaultPayerIds.value,
    cardColor: editProjectCardColor.value ?? null,
    cardCoverImage: editProjectCardCoverImage.value ?? null,
  })
}

let syncedProjectId = props.project.id
let lastSyncedDraftSnapshot = captureSettingsDraft()

function hydrateSettingsFromProject(proj: Project) {
  editProjectName.value = proj.name
  editProjectCurrency.value = proj.baseCurrency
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
  lastSyncedDraftSnapshot = captureSettingsDraft()
}

// 多人協作推送遠端更新時，僅於切換專案或本機表單尚未修改（非 dirty）時才同步覆寫，避免輸入到一半被洗白
watch(
  () => props.project,
  (proj) => {
    const switchedProject = proj.id !== syncedProjectId
    const isFormClean = captureSettingsDraft() === lastSyncedDraftSnapshot
    if (switchedProject || isFormClean) {
      hydrateSettingsFromProject(proj)
      return
    }
    // 使用者正在編輯設定時保留草稿，僅在預設墊付人已被遠端刪除時安全回退
    const memberIds = new Set(proj.members.map((m) => m.id))
    const remaining = editProjectDefaultPayerIds.value.filter((id) =>
      memberIds.has(id),
    )
    if (remaining.length !== editProjectDefaultPayerIds.value.length) {
      editProjectDefaultPayerIds.value =
        remaining.length > 0 ? remaining : resolveProjectDefaultPayerIds(proj)
    }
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

/** 確保下拉選單一律包含專案目前主幣別（即使為非常用共享幣別也不空白） */
const currencyOptions = computed<string[]>(() => {
  const list = [...store.availableCurrencies]
  const currentBase = props.project.baseCurrency.trim().toUpperCase()
  if (currentBase && !list.includes(currentBase)) {
    list.unshift(currentBase)
  }
  return list
})

/** 偵測是否正從「公費優先墊付」切換為不含公費的指定真人成員 */
const switchingFromPoolPayer = computed<ProjectMember | null>(() => {
  const prevIds = resolveProjectDefaultPayerIds(props.project)
  const wasPoolOnly =
    prevIds.length === 1 &&
    Boolean(props.project.members.find((m) => m.id === prevIds[0])?.isPool)
  if (!wasPoolOnly) return null
  const nextHasPool = editProjectDefaultPayerIds.value.some((id) =>
    Boolean(props.project.members.find((m) => m.id === id)?.isPool),
  )
  if (nextHasPool) return null
  const firstHuman = editProjectDefaultPayerIds.value
    .map((id) => props.project.members.find((m) => m.id === id))
    .find((m): m is ProjectMember => Boolean(m && !m.isPool))
  return firstHuman ?? null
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
    const switchedToMember = switchingFromPoolPayer.value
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
      const confirmed = await askConfirm({
        title: t('project.currencyLabel'),
        message:
          rate !== null
            ? t('project.changeCurrencyConfirm', {
                from: props.project.baseCurrency,
                to: editProjectCurrency.value,
                count: existingTxCount,
                rate,
              })
            : t('project.changeCurrencyNoRateConfirm', {
                from: props.project.baseCurrency,
                to: editProjectCurrency.value,
                count: existingTxCount,
              }),
        tone: 'primary',
      })
      if (!confirmed) {
        editProjectCurrency.value = props.project.baseCurrency
        return
      }
    }

    let nextWeightsPayload: Record<string, number> | undefined
    let nextPercentsPayload: Record<string, number> | undefined

    if (editProjectDefaultSplitMode.value === 'weight') {
      const map: Record<string, number> = {}
      let totalW = 0
      for (const m of humanMembersForSplit.value) {
        const val = Number(editDefaultWeights.value[m.key] ?? 0)
        const { value: snapped } = snapWeightToHalfStep(val)
        map[m.key] = snapped
        totalW += snapped
      }
      if (totalW <= 0) {
        emit('toast', t('split.errInvalidWeights'))
        return
      }
      nextWeightsPayload = map
    } else if (editProjectDefaultSplitMode.value === 'percentage') {
      const map: Record<string, number> = {}
      let totalPct = 0
      for (const m of humanMembersForSplit.value) {
        const val = Number(editDefaultPercents.value[m.key] ?? 0)
        const safe = Number.isFinite(val) && val >= 0 ? val : 0
        map[m.key] = safe
        totalPct += safe
      }
      const roundedPct = Number(totalPct.toFixed(2))
      if (Math.abs(roundedPct - 100) > 0.01) {
        emit('toast', t('split.errPercentTotal', { total: roundedPct }))
        return
      }
      nextPercentsPayload = map
    }

    const nextPayerIds =
      editProjectDefaultPayerIds.value.length > 0
        ? [...editProjectDefaultPayerIds.value]
        : props.project.members[0]?.id
          ? [props.project.members[0].id]
          : []

    const saved = await store.updateProject(props.project.id, {
      name: editProjectName.value,
      baseCurrency: editProjectCurrency.value,
      defaultSplitMode: editProjectDefaultSplitMode.value,
      ...(nextWeightsPayload !== undefined
        ? { defaultSplitWeights: nextWeightsPayload }
        : {}),
      ...(nextPercentsPayload !== undefined
        ? { defaultSplitPercents: nextPercentsPayload }
        : {}),
      defaultPayerId: nextPayerIds[0],
      defaultPayerIds: nextPayerIds,
      startDate: editProjectStartDate.value || null,
      endDate: editProjectEndDate.value || null,
      cardColor: editProjectCardColor.value ?? null,
      cardCoverImage: editProjectCardCoverImage.value ?? null,
    })
    if (saved) {
      hydrateSettingsFromProject(saved)
    }
    emit(
      'toast',
      switchedToMember
        ? t('pool.switchedFromPoolToast', { name: switchedToMember.name })
        : t('project.projectUpdatedToast'),
    )
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

async function handleToggleArchive() {
  const updated = await store.toggleArchiveProject(props.project.id)
  if (!updated) return
  if (updated.isArchived) {
    emit('toast', t('project.archivedToast', { name: updated.name }))
    emit('projectArchived')
  } else {
    emit('toast', t('project.unarchivedToast', { name: updated.name }))
  }
}

async function handleDeleteProject() {
  const confirmed = await askConfirm({
    title: t('project.deleteProject'),
    message: t('project.deleteProjectConfirm', { name: props.project.name }),
    confirmText: t('home.deleteTx'),
    tone: 'danger',
  })
  if (!confirmed) return
  await store.softDeleteProject(props.project.id)
  emit('toast', t('project.projectDeletedToast'))
  emit('projectDeleted')
}
</script>

<template>
  <div class="space-y-4">
    <!-- 1. 頂部：專案小卡背景 ＋ 專案名稱修改 ＋ 記帳幣別（整合單一主卡，選色改為膠囊按鈕） -->
    <section
      class="rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
    >
      <form class="space-y-3.5" @submit.prevent="handleSaveProjectSettings">
        <!-- 專案小卡＋專案內頁 雙狀態依裝置比例並排預覽與背景控制 -->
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

        <!-- 整合：專案名稱修改 ＋ 記帳幣別 -->
        <div class="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-3">
          <div class="sm:col-span-2">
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
          <div>
            <label class="mb-1 block text-[11px] font-semibold text-slate-500">
              {{ t('project.currencyLabel') }}
            </label>
            <select
              v-model="editProjectCurrency"
              class="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
        </div>

        <!-- 專案時間區段（選填：開始日、結束日） -->
        <ProjectDateRangeInput
          v-model:start-date="editProjectStartDate"
          v-model:end-date="editProjectEndDate"
          compact
        />

        <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              class="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400"
              @click="handleToggleArchive"
            >
              <ArchiveRestore v-if="project.isArchived" class="h-3.5 w-3.5" />
              <Archive v-else class="h-3.5 w-3.5" />
              <span>{{
                project.isArchived
                  ? t('project.unarchiveButton')
                  : t('project.archiveButton')
              }}</span>
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
              @click="handleDeleteProject"
            >
              <Trash2 class="h-3.5 w-3.5" />
              <span>{{ t('project.deleteProject') }}</span>
            </button>
          </div>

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

    <!-- 2. 成員管理（整合：預設拆帳方式填入 ＋ 後方預設墊付人勾選） -->
    <ProjectMemberManager
      :project="project"
      :default-split-mode="editProjectDefaultSplitMode"
      :default-weights="editDefaultWeights"
      :default-percents="editDefaultPercents"
      :default-payer-ids="editProjectDefaultPayerIds"
      :switching-from-pool-payer="switchingFromPoolPayer"
      :is-saving="isSaving"
      @update:default-split-mode="editProjectDefaultSplitMode = $event"
      @update-weight="handleUpdateEditWeight"
      @update-percent="handleUpdateEditPercent"
      @reset-split-equal="handleResetEditSplitEqual"
      @toggle-default-payer="toggleEditDefaultPayer"
      @save-project-settings="handleSaveProjectSettings"
      @toast="emit('toast', $event)"
    />

    <!-- 3. 單一專案本地 JSON 備份 ＋ 刪除全部明細 -->
    <ProjectDataActionsSection
      :project="project"
      @toast="emit('toast', $event)"
    />
  </div>
</template>
