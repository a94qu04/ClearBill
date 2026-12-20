<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Camera,
  Check,
  ChevronDown,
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
import SwipeableTxRow from '@/components/SwipeableTxRow.vue'
import { compressAvatarImageFileToDataUrl } from '@/platform/imageCompressor'
import { AVATAR_PALETTE, useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import {
  snapWeightToHalfStep,
  stepWeightToHalfStep,
} from '@/core/ledgerHelpers'
import { isPoolMember, sortMembersWithPoolLast } from '@/core/poolFund'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

interface Props {
  project: Project
  defaultSplitMode: SplitMode
  defaultWeights: Record<string, number>
  defaultPercents: Record<string, number | null>
  defaultPayerIds: string[]
  switchingFromPoolPayer: ProjectMember | null
  isSaving?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:defaultSplitMode', mode: SplitMode): void
  (e: 'updateWeight', payload: { key: string; value: number }): void
  (e: 'updatePercent', payload: { key: string; value: number | null }): void
  (e: 'resetSplitEqual'): void
  (e: 'toggleDefaultPayer', memberId: string): void
  (e: 'saveProjectSettings'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const newMemberName = ref('')
const isBusy = ref(false)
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

const displayedMembers = computed(() =>
  sortMembersWithPoolLast(props.project.members),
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

const totalEditWeight = computed(() =>
  Number(
    humanMembersForSplit.value
      .reduce((acc, m) => {
        const w = Number(props.defaultWeights[m.key] ?? 0)
        return acc + (Number.isFinite(w) && w > 0 ? w : 0)
      }, 0)
      .toFixed(2),
  ),
)

const totalEditPercent = computed(() =>
  Number(
    humanMembersForSplit.value
      .reduce((acc, m) => {
        const p = Number(props.defaultPercents[m.key] ?? 0)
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
  const cur = Number(props.defaultWeights[memberId] ?? 0)
  const next = stepWeightToHalfStep(cur, delta)
  emit('updateWeight', { key: memberId, value: next })
}

function handleCommitEditWeight(memberId: string, inputEl: HTMLInputElement) {
  const parsed = parseSplitNumber(inputEl.value)
  const raw = parsed ?? 0
  const { value: snapped, adjusted } = snapWeightToHalfStep(raw)
  emit('updateWeight', { key: memberId, value: snapped })
  inputEl.value = String(snapped)
  if (adjusted) {
    emit('toast', t('split.weightSnappedToast', { value: snapped }))
  }
}

async function handleAddMember() {
  if (isBusy.value) return
  const name = newMemberName.value.trim()
  if (!name) return
  if (store.hasDuplicateMemberName(props.project.id, name)) {
    emit('toast', t('validation.duplicateMemberName', { name }))
    return
  }
  isBusy.value = true
  try {
    const updated = await store.addProjectMember(props.project.id, name)
    if (updated) {
      newMemberName.value = ''
      emit('toast', t('project.memberAddedToast', { name }))
    }
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isBusy.value = false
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
        props.project.members.find((m) => m.id === res.existingMemberId)?.name ??
        ''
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
  if (isBusy.value || !editingMemberId.value) return
  const trimmed = editingMemberName.value.trim()
  if (!trimmed) return
  if (
    store.hasDuplicateMemberName(props.project.id, trimmed, editingMemberId.value)
  ) {
    emit('toast', t('validation.duplicateMemberName', { name: trimmed }))
    return
  }
  isBusy.value = true
  try {
    const updated = await store.updateProjectMember(
      props.project.id,
      editingMemberId.value,
      {
        name: trimmed,
        avatarColor: editingMemberColor.value,
        avatarText: editingMemberAvatarText.value.trim() || null,
        avatarImage: editingMemberAvatarImage.value ?? null,
        paymentInfo: editingMemberPaymentInfo.value.trim() || null,
      },
    )
    if (!updated) {
      emit('toast', t('home.saveFailed'))
      return
    }
    editingMemberId.value = null
    isMemberColorPickerOpen.value = false
    emit('toast', t('project.memberUpdatedToast'))
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isBusy.value = false
  }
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
</script>

<template>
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
          :value="defaultSplitMode"
          :aria-label="t('project.defaultSplitModeLabel')"
          class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          @change="
            emit(
              'update:defaultSplitMode',
              ($event.target as HTMLSelectElement).value as SplitMode,
            )
          "
        >
          <option value="equal">{{ t('split.tabEqualShort') }}</option>
          <option value="weight">{{ t('split.tabWeight') }}</option>
          <option value="percentage">{{ t('split.tabPercent') }}</option>
        </select>
      </div>
    </div>

    <!-- 份數／百分比模式合計與重設提示列 -->
    <div
      v-if="defaultSplitMode === 'weight' || defaultSplitMode === 'percentage'"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-800/60"
    >
      <span
        class="font-semibold"
        :class="
          (defaultSplitMode === 'weight' && totalEditWeight <= 0) ||
          (defaultSplitMode === 'percentage' && !isEditPercentValid)
            ? 'text-rose-500'
            : 'text-slate-600 dark:text-slate-300'
        "
      >
        {{
          defaultSplitMode === 'weight'
            ? t('split.defaultWeightConfigLabel', { total: totalEditWeight })
            : t('split.defaultPercentConfigLabel', { total: totalEditPercent })
        }}
      </span>
      <button
        type="button"
        class="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
        @click="emit('resetSplitEqual')"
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
        v-for="member in displayedMembers"
        :key="member.id"
        class="relative py-2.5"
        :class="openMemberMenuId === member.id ? 'z-30' : 'z-0'"
      >
        <div
          v-if="editingMemberId === member.id"
          class="space-y-2.5 rounded-xl p-3"
          :class="
            isPoolMember(member)
              ? 'border border-teal-200/90 bg-teal-50/80 dark:border-teal-500/30 dark:bg-teal-950/40'
              : 'bg-slate-50 dark:bg-slate-800/70'
          "
        >
          <div class="flex items-center gap-2.5">
            <span
              v-if="isPoolMember(member)"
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
              maxlength="50"
              class="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              @keyup.enter="handleSaveMemberEdit"
            />
            <button
              type="button"
              :disabled="isBusy || !editingMemberName.trim()"
              class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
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

        <SwipeableTxRow
          v-else
          allow-overflow-when-idle
          @edit="startEditMember(member)"
          @delete="handleRemoveMember(member)"
        >
        <div
          class="flex flex-wrap items-center justify-between gap-2"
          :class="
            isPoolMember(member)
              ? 'rounded-xl border border-teal-200/90 bg-teal-50/80 px-2.5 py-2 dark:border-teal-500/30 dark:bg-teal-950/35'
              : ''
          "
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2.5">
              <span
                v-if="isPoolMember(member)"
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
                  <span
                    class="truncate text-sm"
                    :class="
                      isPoolMember(member)
                        ? 'font-semibold text-teal-900 dark:text-teal-200'
                        : 'font-medium text-slate-800 dark:text-slate-100'
                    "
                  >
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
                    <LockOpen class="h-3 w-3" />
                    <span>{{ t('memberBinding.boundByMeBadge') }}</span>
                  </button>
                  <button
                    v-else-if="
                      !member.isPool &&
                      store.isProjectMemberBoundByOther(member) &&
                      store.canUnbindProjectMember(project, member)
                    "
                    type="button"
                    :title="t('memberBinding.unbindButton')"
                    class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-400/25 dark:text-amber-200 dark:hover:bg-amber-400/35"
                    @click="handleUnbindMember(member)"
                  >
                    <LockOpen class="h-3 w-3" />
                    <span>{{ t('memberBinding.boundByOtherBadge') }}</span>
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
                    v-if="isPoolMember(member)"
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
              v-if="!member.isPool && defaultSplitMode === 'weight'"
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
                :value="defaultWeights[member.id] ?? 0"
                type="number"
                min="0"
                max="1000000"
                step="0.5"
                inputmode="decimal"
                class="w-11 bg-white py-1 text-center text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                @input="
                  emit('updateWeight', {
                    key: member.id,
                    value: Math.min(
                      1_000_000,
                      Math.max(
                        0,
                        parseSplitNumber(($event.target as HTMLInputElement).value) ?? 0,
                      ),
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
              v-else-if="!member.isPool && defaultSplitMode === 'percentage'"
              class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            >
              <input
                :value="defaultPercents[member.id] ?? ''"
                type="number"
                min="0"
                max="100"
                step="any"
                inputmode="decimal"
                class="w-14 bg-transparent px-1.5 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
                @input="
                  emit('updatePercent', {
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
              :aria-checked="defaultPayerIds.includes(member.id)"
              class="touch-hit-expand inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              :class="
                defaultPayerIds.includes(member.id)
                  ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-400'
              "
              @click="emit('toggleDefaultPayer', member.id)"
            >
              <span
                class="inline-flex h-3.5 w-3.5 items-center justify-center rounded border transition-colors"
                :class="
                  defaultPayerIds.includes(member.id)
                    ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
                    : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                "
              >
                <Check
                  v-if="defaultPayerIds.includes(member.id)"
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
                class="touch-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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
        </SwipeableTxRow>
      </li>
    </ul>

    <p
      v-if="defaultSplitMode === 'weight' && totalEditWeight <= 0"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errInvalidWeights') }}
    </p>
    <p
      v-else-if="defaultSplitMode === 'percentage' && !isEditPercentValid"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errPercentTotal', { total: totalEditPercent }) }}
    </p>

    <div class="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
      <input
        v-model="newMemberName"
        type="text"
        maxlength="50"
        :placeholder="t('project.addMemberPlaceholder')"
        class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        @keyup.enter="handleAddMember"
      />
      <button
        type="button"
        :disabled="isBusy || !newMemberName.trim()"
        class="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40 dark:bg-emerald-500 dark:text-slate-950"
        @click="handleAddMember"
      >
        <UserPlus class="h-3.5 w-3.5" />
        <span>{{ t('project.addMemberButton') }}</span>
      </button>
      <button
        type="button"
        :disabled="isSaving"
        class="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        @click="emit('saveProjectSettings')"
      >
        {{ t('project.saveProjectSettings') }}
      </button>
    </div>
  </section>
</template>
