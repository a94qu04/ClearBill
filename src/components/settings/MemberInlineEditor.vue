<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Camera, ChevronDown, Palette, Wallet, X } from 'lucide-vue-next'
import MemberAvatar from '@/components/MemberAvatar.vue'
import { compressAvatarImageFileToDataUrl } from '@/platform/imageCompressor'
import { AVATAR_PALETTE, useLedgerStore } from '@/stores/ledgerStore'
import { isPoolMember } from '@/core/poolFund'
import type { ProjectMember } from '@/schemas/ledgerSchema'

export interface MemberEditSubmitPayload {
  memberId: string
  name: string
  avatarColor: string
  avatarText: string | null
  avatarImage: string | null
  paymentInfo: string | null
}

interface Props {
  member: ProjectMember
  isBusy: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'save', payload: MemberEditSubmitPayload): void
  (e: 'cancel'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const name = ref(props.member.name)
const avatarColor = ref<string>(props.member.avatarColor || AVATAR_PALETTE[0])
const avatarText = ref(props.member.avatarText ?? '')
const avatarImage = ref<string | undefined>(props.member.avatarImage)
const paymentInfo = ref(props.member.paymentInfo ?? '')
const isColorPickerOpen = ref(false)

async function handleAvatarUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    avatarImage.value = await compressAvatarImageFileToDataUrl(file, 160, 0.78)
  } catch {
    emit('toast', t('photo.uploadError'))
  } finally {
    input.value = ''
  }
}

function handleApplyMyProfile() {
  if (props.member.isPool) {
    if (store.userProfile.paymentInfo !== undefined) {
      paymentInfo.value = store.userProfile.paymentInfo
    }
    return
  }
  if (store.userProfile.displayName) {
    name.value = store.userProfile.displayName
  }
  avatarColor.value = store.userProfile.avatarColor || avatarColor.value
  avatarImage.value = store.userProfile.avatarImage
  if (store.userProfile.paymentInfo !== undefined) {
    paymentInfo.value = store.userProfile.paymentInfo
  }
}

function handleSubmit() {
  const trimmed = name.value.trim()
  if (!trimmed || props.isBusy) return
  emit('save', {
    memberId: props.member.id,
    name: trimmed,
    avatarColor: avatarColor.value,
    avatarText: avatarText.value.trim() || null,
    avatarImage: avatarImage.value ?? null,
    paymentInfo: paymentInfo.value.trim() || null,
  })
}
</script>

<template>
  <div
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
          :name="name || member.name"
          :color="avatarColor"
          :text="avatarText"
          :image="avatarImage"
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
            @change="handleAvatarUpload"
          />
        </label>
      </div>
      <input
        v-model="name"
        type="text"
        maxlength="50"
        class="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        @keyup.enter="handleSubmit"
      />
      <button
        type="button"
        :disabled="isBusy || !name.trim()"
        class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
        @click="handleSubmit"
      >
        {{ t('daily.saveButton') }}
      </button>
      <button
        type="button"
        class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 dark:border-slate-700"
        @click="emit('cancel')"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div v-if="!member.isPool" class="flex flex-wrap items-center gap-2">
        <input
          v-model="avatarText"
          type="text"
          maxlength="16"
          :placeholder="t('profile.avatarTextPlaceholder')"
          :aria-label="t('profile.avatarTextLabel')"
          class="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          @keyup.enter="handleSubmit"
        />
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
          :class="
            isColorPickerOpen
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          "
          @click="isColorPickerOpen = !isColorPickerOpen"
        >
          <span
            class="h-3 w-3 rounded-full ring-1 ring-black/15"
            :style="{ backgroundColor: avatarColor }"
          />
          <span>{{ t('settings.categoryColorLabel') }}</span>
          <ChevronDown
            class="h-3 w-3 transition-transform"
            :class="isColorPickerOpen ? 'rotate-180' : ''"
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
          @click="handleApplyMyProfile"
        >
          {{ t('profile.useMyProfile') }}
        </button>
        <button
          v-if="!member.isPool && avatarImage"
          type="button"
          class="text-rose-500 hover:underline"
          @click="avatarImage = undefined"
        >
          {{ t('profile.removeAvatar') }}
        </button>
      </div>
    </div>

    <!-- 點擊「底色」膠囊後展開之色票與自訂調色盤 -->
    <div
      v-if="!member.isPool && isColorPickerOpen"
      class="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
    >
      <button
        v-for="color in AVATAR_PALETTE"
        :key="color"
        type="button"
        class="h-6 w-6 rounded-full transition"
        :style="{ backgroundColor: color }"
        :class="
          avatarColor.toLowerCase() === color.toLowerCase()
            ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
            : 'opacity-80 hover:opacity-100'
        "
        @click="avatarColor = color"
      />
      <label
        class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
      >
        <Palette class="h-3 w-3" />
        <span>{{ t('settings.customColorPicker') }}</span>
        <input v-model="avatarColor" type="color" class="sr-only" />
      </label>
    </div>

    <input
      v-model="paymentInfo"
      type="text"
      maxlength="120"
      :placeholder="t('profile.paymentInfoPlaceholder')"
      class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      @keyup.enter="handleSubmit"
    />
  </div>
</template>
