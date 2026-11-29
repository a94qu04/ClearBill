<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  ArchiveRestore,
  Camera,
  Check,
  ChevronDown,
  FileJson,
  ImagePlus,
  Info,
  Lock,
  LockOpen,
  MoreHorizontal,
  Palette,
  Pencil,
  RotateCcw,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-vue-next'
import MemberAvatar from '@/components/MemberAvatar.vue'
import {
  compressAvatarImageFileToDataUrl,
  compressCoverImageFileToDataUrl,
} from '@/platform/imageCompressor'
import {
  AVATAR_PALETTE,
  PROJECT_CARD_PALETTE,
  useLedgerStore,
} from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import {
  getTodayIso,
  sanitizeExportFilename,
  snapWeightToHalfStep,
  stepWeightToHalfStep,
} from '@/core/ledgerHelpers'
import { triggerTextFileDownload } from '@/platform/download'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

interface Props {
  project: Project
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'projectDeleted'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

function normalizeDefaultSplitMode(mode: SplitMode): SplitMode {
  return mode === 'custom_plus_equal' ? 'equal' : mode
}

const editProjectName = ref(props.project.name)
const editProjectCurrency = ref(props.project.baseCurrency)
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

const newMemberName = ref('')
const isCardColorPickerOpen = ref(false)
const openMemberMenuId = ref<string | null>(null)
const editingMemberId = ref<string | null>(null)
const editingMemberName = ref('')
const editingMemberColor = ref<string>(AVATAR_PALETTE[0])
const editingMemberAvatarText = ref('')
const editingMemberAvatarImage = ref<string | undefined>(undefined)
const editingMemberPaymentInfo = ref('')
const isMemberColorPickerOpen = ref(false)

const hasBoundAnyMember = computed(() =>
  props.project.members.some((m) => store.isProjectMemberBoundByMe(m)),
)

function toggleMemberMenu(memberId: string) {
  openMemberMenuId.value = openMemberMenuId.value === memberId ? null : memberId
}

function closeMemberMenu() {
  openMemberMenuId.value = null
}

function handleDocumentPointerDown(event: MouseEvent) {
  if (!openMemberMenuId.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest('[data-member-menu-root]')) return
  openMemberMenuId.value = null
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && openMemberMenuId.value) {
    openMemberMenuId.value = null
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})

const humanMembersForSplit = computed<Array<{ key: string; name: string; color?: string }>>(() => {
  const humans = props.project.members.filter((m) => !m.isPool)
  const list = humans.length > 0 ? humans : props.project.members
  return list.map((m) => ({
    key: m.id,
    name: m.name,
    color: m.avatarColor,
  }))
})

const totalEditWeight = computed(() =>
  Number(
    humanMembersForSplit.value
      .reduce((acc, m) => {
        const w = Number(editDefaultWeights.value[m.key] ?? 0)
        return acc + (Number.isFinite(w) && w > 0 ? w : 0)
      }, 0)
      .toFixed(2),
  ),
)

const totalEditPercent = computed(() =>
  Number(
    humanMembersForSplit.value
      .reduce((acc, m) => {
        const p = Number(editDefaultPercents.value[m.key] ?? 0)
        return acc + (Number.isFinite(p) && p > 0 ? p : 0)
      }, 0)
      .toFixed(2),
  ),
)

const isEditPercentValid = computed(
  () => Math.abs(totalEditPercent.value - 100) <= 0.01,
)

function parseSplitNumber(raw: string): number | null {
  if (raw.trim() === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

function stepEditWeight(memberId: string, delta: number) {
  const cur = Number(editDefaultWeights.value[memberId] ?? 0)
  const next = stepWeightToHalfStep(cur, delta)
  handleUpdateEditWeight({ key: memberId, value: next })
}

function handleCommitEditWeight(memberId: string, inputEl: HTMLInputElement) {
  const parsed = parseSplitNumber(inputEl.value)
  const raw = parsed ?? 0
  const { value: snapped, adjusted } = snapWeightToHalfStep(raw)
  handleUpdateEditWeight({ key: memberId, value: snapped })
  inputEl.value = String(snapped)
  if (adjusted) {
    emit('toast', t('split.weightSnappedToast', { value: snapped }))
  }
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

async function handleProjectCoverUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    editProjectCardCoverImage.value = await compressCoverImageFileToDataUrl(file)
  } catch {
    emit('toast', t('photo.uploadError'))
  } finally {
    input.value = ''
  }
}

function getPreviewCardStyle(): Record<string, string> | undefined {
  if (editProjectCardCoverImage.value) {
    return {
      backgroundImage: `url(${editProjectCardCoverImage.value})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  if (editProjectCardColor.value) {
    return {
      backgroundColor: editProjectCardColor.value,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.22) 100%)',
    }
  }
  return undefined
}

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

async function handleSaveProjectSettings() {
  if (!editProjectName.value.trim()) {
    emit('toast', t('validation.projectNameRequired'))
    return
  }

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

  try {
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
  }
}

async function handleAddMember() {
  const name = newMemberName.value.trim()
  if (!name) return
  if (store.hasDuplicateMemberName(props.project.id, name)) {
    emit('toast', t('validation.duplicateMemberName', { name }))
    return
  }
  try {
    const updated = await store.addProjectMember(props.project.id, name)
    if (updated) {
      newMemberName.value = ''
      emit('toast', t('project.memberAddedToast', { name }))
    }
  } catch {
    emit('toast', t('home.saveFailed'))
  }
}

function startEditMember(member: ProjectMember) {
  closeMemberMenu()
  if (!store.canEditProjectMember(member)) {
    emit('toast', t('memberBinding.lockedByOtherEditError'))
    return
  }
  editingMemberId.value = member.id
  editingMemberName.value = member.name
  editingMemberColor.value = member.avatarColor || AVATAR_PALETTE[0]
  editingMemberAvatarText.value = member.avatarText ?? ''
  editingMemberAvatarImage.value = member.avatarImage
  editingMemberPaymentInfo.value = member.paymentInfo ?? ''
  isMemberColorPickerOpen.value = false
}

async function handleBindMember(member: ProjectMember) {
  closeMemberMenu()
  const res = await store.bindProjectMember(props.project.id, member.id)
  if (!res.ok) {
    if (res.reason === 'already_bound_by_other') {
      emit('toast', t('memberBinding.alreadyBoundByOtherError'))
    } else if (res.reason === 'actor_already_bound_another') {
      const existingName =
        props.project.members.find((m) => m.id === res.existingMemberId)?.name ?? ''
      emit(
        'toast',
        t('memberBinding.actorAlreadyBoundAnotherError', { name: existingName }),
      )
    }
    return
  }
  const latestName =
    props.project.members.find((m) => m.id === member.id)?.name ?? member.name
  emit('toast', t('memberBinding.boundSuccessToast', { name: latestName }))
}

async function handleUnbindMember(member: ProjectMember) {
  const confirmed = await askConfirm({
    title: t('memberBinding.unbindConfirmTitle'),
    message: t('memberBinding.unbindConfirmMessage', { name: member.name }),
    confirmText: t('memberBinding.unbindButton'),
    tone: 'primary',
  })
  if (!confirmed) return
  const res = await store.unbindProjectMember(props.project.id, member.id)
  if (!res.ok) {
    emit('toast', t('memberBinding.unbindDeniedError'))
    return
  }
  emit('toast', t('memberBinding.unboundSuccessToast', { name: member.name }))
}

async function handleMemberAvatarUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    editingMemberAvatarImage.value = await compressAvatarImageFileToDataUrl(
      file,
      160,
      0.78,
    )
  } catch {
    emit('toast', t('photo.uploadError'))
  } finally {
    input.value = ''
  }
}

function handleApplyMyProfileToEditingMember(member: ProjectMember) {
  if (member.isPool) {
    if (store.userProfile.paymentInfo !== undefined) {
      editingMemberPaymentInfo.value = store.userProfile.paymentInfo
    }
    return
  }
  if (store.userProfile.displayName) {
    editingMemberName.value = store.userProfile.displayName
  }
  editingMemberColor.value =
    store.userProfile.avatarColor || editingMemberColor.value
  editingMemberAvatarImage.value = store.userProfile.avatarImage
  if (store.userProfile.paymentInfo !== undefined) {
    editingMemberPaymentInfo.value = store.userProfile.paymentInfo
  }
}

async function handleSaveMemberEdit() {
  if (!editingMemberId.value) return
  const trimmed = editingMemberName.value.trim()
  if (!trimmed) return
  if (store.hasDuplicateMemberName(props.project.id, trimmed, editingMemberId.value)) {
    emit('toast', t('validation.duplicateMemberName', { name: trimmed }))
    return
  }
  const updated = await store.updateProjectMember(props.project.id, editingMemberId.value, {
    name: trimmed,
    avatarColor: editingMemberColor.value,
    avatarText: editingMemberAvatarText.value.trim() || null,
    avatarImage: editingMemberAvatarImage.value ?? null,
    paymentInfo: editingMemberPaymentInfo.value.trim() || null,
  })
  if (!updated) {
    emit('toast', t('home.saveFailed'))
    return
  }
  editingMemberId.value = null
  isMemberColorPickerOpen.value = false
  emit('toast', t('project.memberUpdatedToast'))
}

async function handleRemoveMember(member: ProjectMember) {
  closeMemberMenu()
  if (store.isProjectMemberBoundByOther(member)) {
    emit('toast', t('memberBinding.lockedByOtherEditError'))
    return
  }
  const confirmed = await askConfirm({
    title: t('home.deleteTx'),
    message: `${t('home.deleteTx')}「${member.name}」？`,
    confirmText: t('home.deleteTx'),
    tone: 'danger',
  })
  if (!confirmed) return
  const res = await store.removeProjectMember(props.project.id, member.id)
  if (!res.ok) {
    if (res.reason === 'last_member') {
      emit('toast', t('project.memberDeleteLastError'))
    } else if (res.reason === 'in_use') {
      emit('toast', t('project.memberDeleteInUseError'))
    } else if (res.reason === 'bound_by_other') {
      emit('toast', t('memberBinding.lockedByOtherEditError'))
    }
    return
  }
  if (editingMemberId.value === member.id) {
    editingMemberId.value = null
  }
  emit('toast', t('project.memberDeletedToast'))
}

async function handleToggleArchive() {
  const updated = await store.toggleArchiveProject(props.project.id)
  if (!updated) return
  if (updated.isArchived) {
    emit('toast', t('project.archivedToast', { name: updated.name }))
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

const projectVisibleTransactions = computed(() =>
  store.visibleTransactions.filter((tx) => tx.projectId === props.project.id),
)

const isDeletingAllTx = ref(false)

async function handleDeleteAllTransactions() {
  const txs = projectVisibleTransactions.value
  if (txs.length === 0 || isDeletingAllTx.value) return
  const confirmed = await askConfirm({
    title: t('project.deleteAllTxTitle'),
    message: t('project.deleteAllTxConfirm', {
      name: props.project.name,
      count: txs.length,
    }),
    confirmText: t('project.deleteAllTxButton'),
    tone: 'danger',
  })
  if (!confirmed) return
  isDeletingAllTx.value = true
  try {
    const deletedIds = await store.softDeleteTransactionsBatch(
      txs.map((tx) => tx.id),
    )
    if (deletedIds.length > 0) {
      emit(
        'toast',
        t('project.deleteAllTxSuccessToast', { count: deletedIds.length }),
      )
    }
  } finally {
    isDeletingAllTx.value = false
  }
}

function handleExportProjectJson() {
  const backup = store.exportProjectBackup(props.project.id)
  if (!backup) return
  const safeName = sanitizeExportFilename(props.project.name)
  triggerTextFileDownload(
    JSON.stringify(backup, null, 2),
    `clearbill-${safeName}-${getTodayIso()}.json`,
    'application/json;charset=utf-8',
  )
  emit('toast', t('export.projectJsonExportedToast'))
}
</script>

<template>
  <div class="space-y-4">
    <!-- 1. 頂部：專案小卡背景 ＋ 專案名稱修改 ＋ 記帳幣別（整合單一主卡，選色改為膠囊按鈕） -->
    <section
      class="rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
    >
      <form class="space-y-3.5" @submit.prevent="handleSaveProjectSettings">
        <!-- 專案小卡即時預覽與背景控制（最上方） -->
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-bold text-slate-700 dark:text-slate-200">
              {{ t('project.cardBgLabel') }}
            </label>
            <button
              v-if="editProjectCardColor || editProjectCardCoverImage"
              type="button"
              class="text-[11px] font-semibold text-slate-400 transition hover:text-rose-500"
              @click="
                editProjectCardColor = undefined;
                editProjectCardCoverImage = undefined;
                isCardColorPickerOpen = false
              "
            >
              {{ t('project.cardBgReset') }}
            </button>
          </div>

          <!-- 即時專案小卡預覽 -->
          <div
            class="relative h-20 overflow-hidden rounded-2xl border border-white/15 bg-slate-900 px-4 py-3 text-white shadow-sm dark:bg-[#2C2C2E]"
            :style="getPreviewCardStyle()"
          >
            <div
              v-if="editProjectCardCoverImage"
              class="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/45 to-slate-950/30"
            />
            <div class="relative z-10 flex h-full flex-col justify-between">
              <div class="flex items-center justify-between gap-2 text-sm font-bold">
                <span class="truncate">{{ editProjectName || project.name }}</span>
                <span class="shrink-0 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold">
                  {{ editProjectCurrency }}
                </span>
              </div>
              <div class="text-[11px] font-semibold text-emerald-300">
                {{ t('project.cardBgPreviewHint') }}
              </div>
            </div>
          </div>

          <!-- 膠囊按鈕列：選色膠囊 ＋ 上傳封面照膠囊 -->
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition"
              :class="
                isCardColorPickerOpen
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              "
              @click="isCardColorPickerOpen = !isCardColorPickerOpen"
            >
              <span
                class="h-3 w-3 rounded-full ring-1 ring-black/15"
                :style="{ backgroundColor: editProjectCardColor || '#0f172a' }"
              />
              <span>{{ t('project.cardBgPickColor') }}</span>
              <ChevronDown
                class="h-3 w-3 transition-transform"
                :class="isCardColorPickerOpen ? 'rotate-180' : ''"
              />
            </button>

            <label
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <ImagePlus class="h-3.5 w-3.5" />
              <span>{{ t('project.cardBgUploadPhoto') }}</span>
              <input
                type="file"
                accept="image/*"
                class="hidden"
                @change="handleProjectCoverUpload"
              />
            </label>
          </div>

          <!-- 點擊「選色」膠囊後展開之色票列 -->
          <div
            v-if="isCardColorPickerOpen"
            class="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70"
          >
            <button
              v-for="color in PROJECT_CARD_PALETTE"
              :key="color"
              type="button"
              class="h-6 w-6 rounded-full transition"
              :style="{ backgroundColor: color }"
              :class="
                !editProjectCardCoverImage && editProjectCardColor === color
                  ? 'scale-110 ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900'
                  : 'opacity-80 hover:opacity-100'
              "
              @click="
                editProjectCardColor = color;
                editProjectCardCoverImage = undefined
              "
            />
          </div>
        </div>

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
            class="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            {{ t('project.saveProjectSettings') }}
          </button>
        </div>
      </form>
    </section>

    <!-- 2. 成員管理（整合：預設拆帳方式填入 ＋ 後方預設墊付人勾選） -->
    <section
      class="space-y-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-xs font-bold text-slate-700 dark:text-slate-200">
          {{ t('project.membersManageTitle') }}
        </h3>

        <!-- 整合：預設拆帳方式切換 -->
        <div class="flex items-center gap-1.5">
          <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {{ t('project.defaultSplitModeLabel') }}
          </span>
          <select
            v-model="editProjectDefaultSplitMode"
            :aria-label="t('project.defaultSplitModeLabel')"
            class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="equal">{{ t('split.tabEqualShort') }}</option>
            <option value="weight">{{ t('split.tabWeight') }}</option>
            <option value="percentage">{{ t('split.tabPercent') }}</option>
          </select>
        </div>
      </div>

      <!-- 份數／百分比模式合計與重設提示列 -->
      <div
        v-if="editProjectDefaultSplitMode === 'weight' || editProjectDefaultSplitMode === 'percentage'"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-800/60"
      >
        <span
          class="font-semibold"
          :class="
            (editProjectDefaultSplitMode === 'weight' && totalEditWeight <= 0) ||
            (editProjectDefaultSplitMode === 'percentage' && !isEditPercentValid)
              ? 'text-rose-500'
              : 'text-slate-600 dark:text-slate-300'
          "
        >
          {{
            editProjectDefaultSplitMode === 'weight'
              ? t('split.defaultWeightConfigLabel', { total: totalEditWeight })
              : t('split.defaultPercentConfigLabel', { total: totalEditPercent })
          }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
          @click="handleResetEditSplitEqual"
        >
          <RotateCcw class="h-3 w-3" />
          <span>{{ t('split.resetShares') }}</span>
        </button>
      </div>

      <div
        v-if="switchingFromPoolPayer"
        role="status"
        class="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
      >
        <Info class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          {{ t('pool.switchedFromPoolNotice', { name: switchingFromPoolPayer.name }) }}
        </span>
      </div>

      <ul class="divide-y divide-slate-100 dark:divide-white/10">
        <li
          v-for="member in project.members"
          :key="member.id"
          class="py-2.5"
        >
          <div
            v-if="editingMemberId === member.id"
            class="space-y-2.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70"
          >
            <div class="flex items-center gap-2.5">
              <span
                v-if="member.isPool"
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white"
              >
                <Wallet class="h-4 w-4" />
              </span>
              <div v-else class="relative shrink-0">
                <MemberAvatar
                  :name="editingMemberName || member.name"
                  :color="editingMemberColor"
                  :text="editingMemberAvatarText"
                  :image="editingMemberAvatarImage"
                  size="md"
                />
                <label
                  class="absolute -bottom-1 -right-1 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-slate-900 text-white shadow dark:bg-emerald-500 dark:text-slate-950"
                  :title="t('profile.uploadAvatar')"
                >
                  <Camera class="h-2.5 w-2.5" />
                  <input
                    type="file"
                    accept="image/*"
                    class="hidden"
                    @change="handleMemberAvatarUpload"
                  />
                </label>
              </div>
              <input
                v-model="editingMemberName"
                type="text"
                class="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                @keyup.enter="handleSaveMemberEdit"
              />
              <button
                type="button"
                class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                @click="handleSaveMemberEdit"
              >
                {{ t('daily.saveButton') }}
              </button>
              <button
                type="button"
                class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 dark:border-slate-700"
                @click="
                  editingMemberId = null;
                  isMemberColorPickerOpen = false
                "
              >
                <X class="h-3.5 w-3.5" />
              </button>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div v-if="!member.isPool" class="flex flex-wrap items-center gap-2">
                <input
                  v-model="editingMemberAvatarText"
                  type="text"
                  maxlength="16"
                  :placeholder="t('profile.avatarTextPlaceholder')"
                  :aria-label="t('profile.avatarTextLabel')"
                  class="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  @keyup.enter="handleSaveMemberEdit"
                />
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
                  :class="
                    isMemberColorPickerOpen
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  "
                  @click="isMemberColorPickerOpen = !isMemberColorPickerOpen"
                >
                  <span
                    class="h-3 w-3 rounded-full ring-1 ring-black/15"
                    :style="{ backgroundColor: editingMemberColor }"
                  />
                  <span>{{ t('settings.categoryColorLabel') }}</span>
                  <ChevronDown
                    class="h-3 w-3 transition-transform"
                    :class="isMemberColorPickerOpen ? 'rotate-180' : ''"
                  />
                </button>
              </div>
              <div class="flex items-center gap-2 text-[11px] font-semibold">
                <button
                  v-if="
                    member.isPool
                      ? Boolean(store.userProfile.paymentInfo)
                      : Boolean(
                          store.userProfile.displayName ||
                            store.userProfile.avatarImage ||
                            store.userProfile.paymentInfo,
                        )
                  "
                  type="button"
                  class="text-emerald-600 hover:underline dark:text-emerald-400"
                  @click="handleApplyMyProfileToEditingMember(member)"
                >
                  {{ t('profile.useMyProfile') }}
                </button>
                <button
                  v-if="!member.isPool && editingMemberAvatarImage"
                  type="button"
                  class="text-rose-500 hover:underline"
                  @click="editingMemberAvatarImage = undefined"
                >
                  {{ t('profile.removeAvatar') }}
                </button>
              </div>
            </div>
            <!-- 點擊「底色」膠囊後展開之色票與自訂調色盤 -->
            <div
              v-if="!member.isPool && isMemberColorPickerOpen"
              class="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
            >
              <button
                v-for="color in AVATAR_PALETTE"
                :key="color"
                type="button"
                class="h-6 w-6 rounded-full transition"
                :style="{ backgroundColor: color }"
                :class="
                  editingMemberColor.toLowerCase() === color.toLowerCase()
                    ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                    : 'opacity-80 hover:opacity-100'
                "
                @click="editingMemberColor = color"
              />
              <label
                class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
              >
                <Palette class="h-3 w-3" />
                <span>{{ t('settings.customColorPicker') }}</span>
                <input v-model="editingMemberColor" type="color" class="sr-only" />
              </label>
            </div>
            <input
              v-model="editingMemberPaymentInfo"
              type="text"
              maxlength="120"
              :placeholder="t('profile.paymentInfoPlaceholder')"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              @keyup.enter="handleSaveMemberEdit"
            />
          </div>

          <div v-else class="flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2.5">
                <span
                  v-if="member.isPool"
                  class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white"
                >
                  <Wallet class="h-4 w-4" />
                </span>
                <MemberAvatar
                  v-else
                  :name="member.name"
                  :color="member.avatarColor"
                  :text="member.avatarText"
                  :image="member.avatarImage"
                  size="md"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                      {{ member.name }}
                    </span>
                    <!-- 綁定狀態／操作按鈕（非公費袋成員，置於成員名字後方） -->
                    <button
                      v-if="!member.isPool && store.isProjectMemberBoundByMe(member)"
                      type="button"
                      :title="t('memberBinding.unbindButton')"
                      class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-400/25 dark:text-amber-200 dark:hover:bg-amber-400/35"
                      @click="handleUnbindMember(member)"
                    >
                      <Lock class="h-3 w-3" />
                      <span>{{ t('memberBinding.boundByMeBadge') }}</span>
                    </button>
                    <span
                      v-else-if="!member.isPool && store.isProjectMemberBoundByOther(member)"
                      :title="t('memberBinding.boundByOtherTooltip')"
                      class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-400/25 dark:text-amber-200"
                    >
                      <Lock class="h-3 w-3" />
                      <span>{{ t('memberBinding.boundByOtherBadge') }}</span>
                    </span>
                    <button
                      v-else-if="!member.isPool && !member.boundBy && !hasBoundAnyMember"
                      type="button"
                      :title="t('memberBinding.bindButton')"
                      class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-emerald-500/15 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-emerald-300"
                      @click="handleBindMember(member)"
                    >
                      <LockOpen class="h-3 w-3" />
                      <span>{{ t('memberBinding.bindButton') }}</span>
                    </button>
                    <span
                      v-if="member.isPool"
                      class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[9px] font-bold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300"
                    >
                      {{ t('pool.badgeLabel') }}
                    </span>
                  </div>
                  <div
                    v-if="member.paymentInfo"
                    class="truncate text-[10px] text-slate-400 dark:text-slate-500"
                  >
                    {{ member.paymentInfo }}
                  </div>
                </div>
              </div>
              <div
                v-if="member.boundBy?.googleEmail"
                class="mt-1 truncate text-xs text-slate-400 dark:text-slate-500"
              >
                {{ member.boundBy.googleEmail }}
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <!-- 拆帳方式整合填入（份數比例 / 百分比，僅真人成員顯示） -->
              <div
                v-if="!member.isPool && editProjectDefaultSplitMode === 'weight'"
                class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
              >
                <button
                  type="button"
                  class="px-1.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                  @click="stepEditWeight(member.id, -0.5)"
                >
                  −
                </button>
                <input
                  :value="editDefaultWeights[member.id] ?? 0"
                  type="number"
                  min="0"
                  step="0.5"
                  inputmode="decimal"
                  class="w-11 bg-white py-1 text-center text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                  @input="
                    handleUpdateEditWeight({
                      key: member.id,
                      value: Math.max(
                        0,
                        parseSplitNumber(($event.target as HTMLInputElement).value) ?? 0,
                      ),
                    })
                  "
                  @change="
                    handleCommitEditWeight(member.id, $event.target as HTMLInputElement)
                  "
                  @blur="
                    handleCommitEditWeight(member.id, $event.target as HTMLInputElement)
                  "
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
                <button
                  type="button"
                  class="px-1.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                  @click="stepEditWeight(member.id, 0.5)"
                >
                  +
                </button>
              </div>

              <div
                v-else-if="!member.isPool && editProjectDefaultSplitMode === 'percentage'"
                class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
              >
                <input
                  :value="editDefaultPercents[member.id] ?? ''"
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  inputmode="decimal"
                  class="w-14 bg-transparent px-1.5 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
                  @input="
                    handleUpdateEditPercent({
                      key: member.id,
                      value: parseSplitNumber(($event.target as HTMLInputElement).value),
                    })
                  "
                />
                <span class="pr-1.5 text-[10px] font-bold text-slate-400">%</span>
              </div>

              <!-- 後方放「預設墊付人」複選勾選 -->
              <button
                type="button"
                role="checkbox"
                :aria-checked="editProjectDefaultPayerIds.includes(member.id)"
                class="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition"
                :class="
                  editProjectDefaultPayerIds.includes(member.id)
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-400'
                "
                @click="toggleEditDefaultPayer(member.id)"
              >
                <span
                  class="inline-flex h-3.5 w-3.5 items-center justify-center rounded border transition"
                  :class="
                    editProjectDefaultPayerIds.includes(member.id)
                      ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                  "
                >
                  <Check
                    v-if="editProjectDefaultPayerIds.includes(member.id)"
                    class="h-2.5 w-2.5"
                  />
                </span>
                <span>{{ t('project.defaultPayerShort') }}</span>
              </button>

              <!-- 編輯、刪除收納進右側選單（…） -->
              <div class="relative" data-member-menu-root>
                <button
                  type="button"
                  :aria-label="t('memberBinding.memberActionsMenu')"
                  :aria-expanded="openMemberMenuId === member.id"
                  aria-haspopup="menu"
                  class="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  @click.stop="toggleMemberMenu(member.id)"
                >
                  <MoreHorizontal class="h-4 w-4" />
                </button>
                <div
                  v-if="openMemberMenuId === member.id"
                  role="menu"
                  class="absolute right-0 top-full z-20 mt-1 w-28 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    :disabled="!store.canEditProjectMember(member)"
                    :title="
                      !store.canEditProjectMember(member)
                        ? t('memberBinding.lockedByOtherEditError')
                        : t('home.editTx')
                    "
                    class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
                    @click="startEditMember(member)"
                  >
                    <Pencil class="h-3.5 w-3.5 shrink-0" />
                    <span>{{ t('home.editTx') }}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    :disabled="store.isProjectMemberBoundByOther(member)"
                    :title="
                      store.isProjectMemberBoundByOther(member)
                        ? t('memberBinding.lockedByOtherEditError')
                        : t('home.deleteTx')
                    "
                    class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                    @click="handleRemoveMember(member)"
                  >
                    <Trash2 class="h-3.5 w-3.5 shrink-0" />
                    <span>{{ t('home.deleteTx') }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </li>
      </ul>

      <p
        v-if="editProjectDefaultSplitMode === 'weight' && totalEditWeight <= 0"
        class="text-[11px] font-medium text-rose-500"
      >
        {{ t('split.errInvalidWeights') }}
      </p>
      <p
        v-else-if="editProjectDefaultSplitMode === 'percentage' && !isEditPercentValid"
        class="text-[11px] font-medium text-rose-500"
      >
        {{ t('split.errPercentTotal', { total: totalEditPercent }) }}
      </p>

      <div class="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <input
          v-model="newMemberName"
          type="text"
          :placeholder="t('project.addMemberPlaceholder')"
          class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          @keyup.enter="handleAddMember"
        />
        <button
          type="button"
          :disabled="!newMemberName.trim()"
          class="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40 dark:bg-emerald-500 dark:text-slate-950"
          @click="handleAddMember"
        >
          <UserPlus class="h-3.5 w-3.5" />
          <span>{{ t('project.addMemberButton') }}</span>
        </button>
        <button
          type="button"
          class="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          @click="handleSaveProjectSettings"
        >
          {{ t('project.saveProjectSettings') }}
        </button>
      </div>
    </section>

    <!-- 3. 單一專案本地 JSON 備份 ＋ 刪除全部明細 -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <!-- 單一專案本地 JSON 備份（報表 Excel 與長截圖統一收斂於「結算」分頁） -->
      <section
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
      >
        <div class="min-w-0 flex-1">
          <h3 class="text-xs font-bold text-slate-700 dark:text-slate-200">
            {{ t('export.projectBackupTitle') }}
          </h3>
          <p class="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {{ t('export.projectBackupDesc') }}
          </p>
        </div>
        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="handleExportProjectJson"
        >
          <FileJson class="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <span>{{ t('export.projectJsonButton') }}</span>
        </button>
      </section>

      <!-- 刪除全部明細（保留專案與成員設定，明細移至回收桶可復原） -->
      <section
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/70 bg-white p-4 shadow-sm dark:border-rose-900/40 dark:bg-[#1C1C1E]"
      >
        <div class="min-w-0 flex-1">
          <h3 class="text-xs font-bold text-rose-600 dark:text-rose-400">
            {{ t('project.deleteAllTxTitle') }}
          </h3>
          <p class="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {{
              projectVisibleTransactions.length > 0
                ? t('project.deleteAllTxDesc', {
                    count: projectVisibleTransactions.length,
                  })
                : t('project.deleteAllTxEmptyDesc')
            }}
          </p>
        </div>
        <button
          type="button"
          :disabled="projectVisibleTransactions.length === 0 || isDeletingAllTx"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
          @click="handleDeleteAllTransactions"
        >
          <Trash2 class="h-4 w-4" />
          <span>{{ t('project.deleteAllTxButton') }}</span>
        </button>
      </section>
    </div>
  </div>
</template>
