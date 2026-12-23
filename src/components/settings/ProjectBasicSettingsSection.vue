<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ProjectCardAppearanceEditor from '@/components/settings/ProjectCardAppearanceEditor.vue'
import ProjectDateRangeInput from '@/components/settings/ProjectDateRangeInput.vue'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { resolveProjectDefaultPayerIds } from '@/composables/useProjectMemberPrefs'
import type { Project, ProjectMember } from '@/schemas/ledgerSchema'

interface Props {
  project: Project
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const editProjectName = ref(props.project.name)
const editProjectCurrency = ref(props.project.baseCurrency)
const editSettlementCurrency = ref(
  store.getProjectSettlementCurrency(props.project),
)
const editProjectStartDate = ref(props.project.startDate ?? '')
const editProjectEndDate = ref(props.project.endDate ?? '')
const editProjectCardColor = ref<string | undefined>(props.project.cardColor)
const editProjectCardCoverImage = ref<string | undefined>(
  props.project.cardCoverImage,
)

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
const lastSyncedBasicSnapshot = ref(captureBasicDraft())

const isDirty = computed(
  () => captureBasicDraft() !== lastSyncedBasicSnapshot.value,
)

function hydrateFromProject(proj: Project) {
  editProjectName.value = proj.name
  editProjectCurrency.value = proj.baseCurrency
  editSettlementCurrency.value = store.getProjectSettlementCurrency(proj)
  editProjectStartDate.value = proj.startDate ?? ''
  editProjectEndDate.value = proj.endDate ?? ''
  editProjectCardColor.value = proj.cardColor
  editProjectCardCoverImage.value = proj.cardCoverImage
  syncedProjectId = proj.id
  lastSyncedBasicSnapshot.value = captureBasicDraft()
}

// 多人協作推送遠端更新時，基本與外觀表單僅於切換專案或尚未修改時同步覆寫
watch(
  () => props.project,
  (proj) => {
    const switchedProject = proj.id !== syncedProjectId
    if (switchedProject || !isDirty.value) {
      hydrateFromProject(proj)
    }
  },
  { deep: true },
)

const previewDefaultPayers = computed<ProjectMember[]>(() => {
  const memberById = new Map(props.project.members.map((m) => [m.id, m]))
  const payerIds = resolveProjectDefaultPayerIds(props.project)
  const resolved = payerIds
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
      targetSettlement !==
        store.getProjectSettlementCurrency(saved ?? props.project)
    ) {
      await store.updateProjectSettlementCurrency(
        props.project.id,
        targetSettlement,
      )
    }

    hydrateFromProject(saved ?? props.project)
    emit('toast', t('project.projectUpdatedToast'))
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

function discardDraft() {
  hydrateFromProject(props.project)
}

defineExpose({
  isDirty,
  discardDraft,
})
</script>

<template>
  <section class="rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]">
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
            <option v-for="code in currencyOptions" :key="code" :value="code">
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
            <option v-for="code in currencyOptions" :key="code" :value="code">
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

      <!-- 單一儲存按鈕列（有未儲存變更時於左側顯示狀態提示） -->
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800"
      >
        <span
          v-if="isDirty"
          class="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
        >
          <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
          <span>{{ t('project.unsavedSettingsHint') }}</span>
        </span>
        <button
          type="submit"
          :disabled="isSaving"
          class="ml-auto rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        >
          {{ t('project.saveProjectSettings') }}
        </button>
      </div>
    </form>
  </section>
</template>
