<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Copy,
  Link2,
  Lock,
  LockOpen,
  RefreshCw,
  Share2,
} from 'lucide-vue-next'
import type { Project, ProjectMember } from '@/schemas/ledgerSchema'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { useClipboardShare } from '@/composables/useClipboardShare'
import MemberAvatar from '@/components/MemberAvatar.vue'
import { buildShareInviteUrl } from '@/core/realtimeSyncEngine'

interface Props {
  project: Project
  humanMembers: ProjectMember[]
  selectedMyMemberId: string
  isBusy: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:selectedMyMemberId', memberId: string): void
  (e: 'rotateInviteLink'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()
const { copyText, shareOrCopyText } = useClipboardShare()

const inviteUrl = computed(() => {
  if (!props.project.syncMeta?.shareId || !props.project.syncMeta.accessKey) {
    return ''
  }
  const baseHref =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://clearbill.app/'
  return buildShareInviteUrl(
    baseHref,
    props.project.syncMeta.shareId,
    props.project.syncMeta.accessKey,
  )
})

async function copyInviteUrl() {
  if (!inviteUrl.value) return
  const copied = await copyText(inviteUrl.value)
  emit(
    'toast',
    copied ? t('realtime.inviteCopiedToast') : t('share.failedToast'),
  )
}

async function shareInviteUrl() {
  if (!inviteUrl.value) return
  const text = t('realtime.inviteShareMessage', {
    name: props.project.name,
    url: inviteUrl.value,
  })
  const result = await shareOrCopyText({
    title: `${t('app.name')} · ${props.project.name}`,
    text,
    url: inviteUrl.value,
    fallbackCopyText: inviteUrl.value,
  })
  if (result === 'shared') {
    emit('toast', t('share.sharedToast'))
  } else if (result === 'copied') {
    emit('toast', t('realtime.inviteCopiedToast'))
  } else if (result === 'failed') {
    emit('toast', t('share.failedToast'))
  }
}

async function handleSelectMyMember(memberId: string) {
  const target = props.project.members.find((m) => m.id === memberId)
  if (target && store.isProjectMemberBoundByMe(target)) {
    emit('update:selectedMyMemberId', memberId)
    return
  }
  const res = await store.setMyMemberForProject(props.project.id, memberId)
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
  emit('update:selectedMyMemberId', memberId)
  emit('toast', t('realtime.identityUpdatedToast'))
}

async function handleUnbindMyMember(memberId: string) {
  const member = props.project.members.find((m) => m.id === memberId)
  if (!member) return
  const confirmed = await askConfirm({
    title: t('memberBinding.unbindConfirmTitle'),
    message: t('memberBinding.unbindConfirmMessage', { name: member.name }),
    confirmText: t('memberBinding.unbindButton'),
    tone: 'primary',
  })
  if (!confirmed) return
  const res = await store.unbindProjectMember(props.project.id, memberId)
  if (!res.ok) {
    emit('toast', t('memberBinding.unbindDeniedError'))
    return
  }
  if (props.selectedMyMemberId === memberId) {
    emit('update:selectedMyMemberId', '')
  }
  emit('toast', t('memberBinding.unboundSuccessToast', { name: member.name }))
}
</script>

<template>
  <div class="space-y-4">
    <!-- 專屬邀請連結與分享按鈕 -->
    <div
      class="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
    >
      <div
        class="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
      >
        <Link2 class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{{ t('realtime.inviteLinkTitle') }}</span>
      </div>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        {{ t('realtime.inviteLinkHint') }}
      </p>
      <div class="flex items-center gap-1.5">
        <input
          :value="inviteUrl"
          type="text"
          readonly
          class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        />
        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          @click="copyInviteUrl"
        >
          <Copy class="h-3.5 w-3.5" />
          <span>{{ t('realtime.copyLinkButton') }}</span>
        </button>
      </div>
      <button
        type="button"
        class="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-slate-950"
        @click="shareInviteUrl"
      >
        <Share2 class="h-3.5 w-3.5" />
        <span>{{ t('realtime.shareInviteButton') }}</span>
      </button>
      <div v-if="project.syncMeta?.role === 'owner'" class="pt-1 text-right">
        <button
          type="button"
          :disabled="isBusy"
          class="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 hover:underline disabled:opacity-40 dark:text-amber-400"
          @click="emit('rotateInviteLink')"
        >
          <RefreshCw class="h-3 w-3" />
          <span>{{ t('realtime.rotateLinkButton') }}</span>
        </button>
      </div>
    </div>

    <!-- 切換本機認領成員身分（已綁定顯示鎖頭，支援解除綁定；同帳號／同 IP 限綁定 1 人） -->
    <div class="space-y-2">
      <div class="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {{ t('realtime.myIdentityLabel') }}
      </div>
      <div class="flex flex-wrap gap-1.5">
        <div
          v-for="m in humanMembers"
          :key="m.id"
          class="inline-flex items-center overflow-hidden rounded-full transition"
          :class="
            store.isProjectMemberBoundByMe(m)
              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
              : store.isProjectMemberBoundByOther(m)
                ? 'bg-slate-100/80 text-slate-400 dark:bg-slate-800/60 dark:text-slate-500'
                : selectedMyMemberId === m.id
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
          "
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 py-1 pl-1.5 pr-2.5 text-xs font-semibold"
            :class="store.isProjectMemberBoundByOther(m) ? 'cursor-not-allowed' : ''"
            @click="handleSelectMyMember(m.id)"
          >
            <MemberAvatar
              :name="m.name"
              :color="m.avatarColor"
              :text="m.avatarText"
              :image="m.avatarImage"
              size="xs"
              ring
            />
            <span>{{ m.name }}</span>
            <Lock
              v-if="m.boundBy && !store.canUnbindProjectMember(project, m)"
              class="h-3 w-3 shrink-0"
            />
          </button>
          <button
            v-if="store.canUnbindProjectMember(project, m)"
            type="button"
            :title="t('memberBinding.unbindButton')"
            :aria-label="t('memberBinding.unbindButton')"
            class="border-l px-2 py-1 text-[10px] font-bold transition hover:bg-black/10"
            :class="
              store.isProjectMemberBoundByMe(m)
                ? 'border-white/25 dark:border-slate-950/20'
                : 'border-slate-300/70 text-slate-600 hover:text-slate-900 dark:border-slate-700/80 dark:text-slate-300 dark:hover:text-white'
            "
            @click.stop="handleUnbindMyMember(m.id)"
          >
            <LockOpen class="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
