<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserPlus } from 'lucide-vue-next'
import MemberDefaultSplitBar from '@/components/settings/MemberDefaultSplitBar.vue'
import MemberInlineEditor, {
  type MemberEditSubmitPayload,
} from '@/components/settings/MemberInlineEditor.vue'
import MemberRowItem from '@/components/settings/MemberRowItem.vue'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { useProjectMemberPrefs } from '@/composables/useProjectMemberPrefs'
import { sortMembersWithPoolLast } from '@/core/poolFund'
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

const {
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
} = useProjectMemberPrefs(
  () => props.project,
  (message) => emit('toast', message),
)

const newMemberName = ref('')
const isBusy = ref(false)
const openMemberMenuId = ref<string | null>(null)
const editingMemberId = ref<string | null>(null)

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

async function handleSaveMemberEdit(payload: MemberEditSubmitPayload) {
  if (isBusy.value) return
  if (
    store.hasDuplicateMemberName(
      props.project.id,
      payload.name,
      payload.memberId,
    )
  ) {
    emit('toast', t('validation.duplicateMemberName', { name: payload.name }))
    return
  }
  isBusy.value = true
  try {
    const updated = await store.updateProjectMember(
      props.project.id,
      payload.memberId,
      {
        name: payload.name,
        avatarColor: payload.avatarColor,
        avatarText: payload.avatarText,
        avatarImage: payload.avatarImage,
        paymentInfo: payload.paymentInfo,
      },
    )
    if (!updated) {
      emit('toast', t('home.saveFailed'))
      return
    }
    editingMemberId.value = null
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
    <MemberDefaultSplitBar
      :default-split-mode="defaultSplitMode"
      :total-weight="totalWeight"
      :total-percent="totalPercent"
      :is-percent-valid="isPercentValid"
      @update:default-split-mode="updateDefaultSplitMode"
      @reset-split-equal="resetSplitEqual"
    />

    <ul class="divide-y divide-slate-100 dark:divide-white/10">
      <li
        v-for="member in displayedMembers"
        :key="member.id"
        class="relative py-2.5"
        :class="openMemberMenuId === member.id ? 'z-30' : 'z-0'"
      >
        <MemberInlineEditor
          v-if="editingMemberId === member.id"
          :member="member"
          :is-busy="isBusy"
          @save="handleSaveMemberEdit"
          @cancel="editingMemberId = null"
          @toast="emit('toast', $event)"
        />
        <MemberRowItem
          v-else
          :project="project"
          :member="member"
          :default-split-mode="defaultSplitMode"
          :weight-value="defaultWeights[member.id] ?? 0"
          :percent-value="defaultPercents[member.id] ?? null"
          :is-default-payer="defaultPayerIds.includes(member.id)"
          :has-bound-any-member="hasBoundAnyMember"
          :is-menu-open="openMemberMenuId === member.id"
          @toggle-menu="toggleMemberMenu"
          @edit="startEditMember"
          @remove="handleRemoveMember"
          @bind="handleBindMember"
          @unbind="handleUnbindMember"
          @toggle-default-payer="toggleDefaultPayer"
          @update-weight="updateWeight"
          @update-percent="updatePercent"
          @toast="emit('toast', $event)"
        />
      </li>
    </ul>

    <p
      v-if="defaultSplitMode === 'weight' && totalWeight <= 0"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errInvalidWeights') }}
    </p>
    <p
      v-else-if="defaultSplitMode === 'percentage' && !isPercentValid"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errPercentTotal', { total: totalPercent }) }}
    </p>

    <div class="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
      <div class="flex items-center gap-2">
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
          class="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-40 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          @click="handleAddMember"
        >
          <UserPlus class="h-3.5 w-3.5" />
          <span>{{ t('project.addMemberButton') }}</span>
        </button>
      </div>
      <p class="text-[11px] text-slate-400 dark:text-slate-500">
        {{ t('project.membersInstantSaveHint') }}
      </p>
    </div>
  </section>
</template>
