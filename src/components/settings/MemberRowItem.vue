<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Check,
  Lock,
  LockOpen,
  MoreHorizontal,
  Pencil,
  Trash2,
  Wallet,
} from 'lucide-vue-next'
import MemberAvatar from '@/components/MemberAvatar.vue'
import SwipeableTxRow from '@/components/SwipeableTxRow.vue'
import { useLedgerStore } from '@/stores/ledgerStore'
import {
  snapWeightToHalfStep,
  stepWeightToHalfStep,
} from '@/core/ledgerHelpers'
import { isPoolMember } from '@/core/poolFund'
import type { Project, ProjectMember, SplitMode } from '@/schemas/ledgerSchema'

interface Props {
  project: Project
  member: ProjectMember
  defaultSplitMode: SplitMode
  weightValue: number
  percentValue: number | null
  isDefaultPayer: boolean
  hasBoundAnyMember: boolean
  isMenuOpen: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'toggleMenu', memberId: string): void
  (e: 'edit', member: ProjectMember): void
  (e: 'remove', member: ProjectMember): void
  (e: 'bind', member: ProjectMember): void
  (e: 'unbind', member: ProjectMember): void
  (e: 'toggleDefaultPayer', memberId: string): void
  (e: 'updateWeight', payload: { key: string; value: number }): void
  (e: 'updatePercent', payload: { key: string; value: number | null }): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const isBoundByMe = computed(() =>
  store.isProjectMemberBoundByMe(props.member),
)
const isBoundByOther = computed(() =>
  store.isProjectMemberBoundByOther(props.member),
)
const canEdit = computed(() => store.canEditProjectMember(props.member))
const canUnbind = computed(() =>
  store.canUnbindProjectMember(props.project, props.member),
)

function parseSplitNumber(raw: string): number | null {
  if (raw.trim() === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

function stepEditWeight(delta: number) {
  const next = stepWeightToHalfStep(props.weightValue, delta)
  emit('updateWeight', { key: props.member.id, value: next })
}

function handleCommitEditWeight(inputEl: HTMLInputElement) {
  const parsed = parseSplitNumber(inputEl.value)
  const raw = parsed ?? 0
  const { value: snapped, adjusted } = snapWeightToHalfStep(raw)
  emit('updateWeight', { key: props.member.id, value: snapped })
  inputEl.value = String(snapped)
  if (adjusted) {
    emit('toast', t('split.weightSnappedToast', { value: snapped }))
  }
}
</script>

<template>
  <SwipeableTxRow
    allow-overflow-when-idle
    :disabled="isBoundByOther"
    @edit="emit('edit', member)"
    @delete="emit('remove', member)"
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
                v-if="!member.isPool && isBoundByMe"
                type="button"
                :title="t('memberBinding.unbindButton')"
                class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-400/25 dark:text-amber-200 dark:hover:bg-amber-400/35"
                @click="emit('unbind', member)"
              >
                <LockOpen class="h-3 w-3" />
                <span>{{ t('memberBinding.boundByMeBadge') }}</span>
              </button>
              <button
                v-else-if="!member.isPool && isBoundByOther && canUnbind"
                type="button"
                :title="t('memberBinding.unbindButton')"
                class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-400/25 dark:text-amber-200 dark:hover:bg-amber-400/35"
                @click="emit('unbind', member)"
              >
                <LockOpen class="h-3 w-3" />
                <span>{{ t('memberBinding.boundByOtherBadge') }}</span>
              </button>
              <span
                v-else-if="!member.isPool && isBoundByOther"
                :title="t('memberBinding.boundByOtherTooltip')"
                class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-400/25 dark:text-amber-200"
              >
                <Lock class="h-3 w-3" />
                <span>{{ t('memberBinding.boundByOtherBadge') }}</span>
              </span>
              <button
                v-else-if="
                  !member.isPool && !member.boundBy && !hasBoundAnyMember
                "
                type="button"
                :title="t('memberBinding.bindButton')"
                class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-emerald-500/15 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-emerald-300"
                @click="emit('bind', member)"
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
            @click="stepEditWeight(-0.5)"
          >
            −
          </button>
          <input
            :value="weightValue"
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
                    parseSplitNumber(($event.target as HTMLInputElement).value) ??
                      0,
                  ),
                ),
              })
            "
            @change="handleCommitEditWeight($event.target as HTMLInputElement)"
            @blur="handleCommitEditWeight($event.target as HTMLInputElement)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <button
            type="button"
            class="px-1.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="stepEditWeight(0.5)"
          >
            +
          </button>
        </div>

        <div
          v-else-if="!member.isPool && defaultSplitMode === 'percentage'"
          class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
        >
          <input
            :value="percentValue ?? ''"
            type="number"
            min="0"
            max="100"
            step="any"
            inputmode="decimal"
            class="w-14 bg-transparent px-1.5 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
            @input="
              emit('updatePercent', {
                key: member.id,
                value: parseSplitNumber(
                  ($event.target as HTMLInputElement).value,
                ),
              })
            "
          />
          <span class="pr-1.5 text-[10px] font-bold text-slate-400">%</span>
        </div>

        <!-- 後方放「預設墊付人」複選勾選 -->
        <button
          type="button"
          role="checkbox"
          :aria-checked="isDefaultPayer"
          class="touch-hit-expand inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          :class="
            isDefaultPayer
              ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
              : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-400'
          "
          @click="emit('toggleDefaultPayer', member.id)"
        >
          <span
            class="inline-flex h-3.5 w-3.5 items-center justify-center rounded border transition-colors"
            :class="
              isDefaultPayer
                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
                : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
            "
          >
            <Check v-if="isDefaultPayer" class="h-2.5 w-2.5" />
          </span>
          <span>{{ t('project.defaultPayerShort') }}</span>
        </button>

        <!-- 編輯、刪除收納進右側選單（…） -->
        <div class="relative" data-member-menu-root>
          <button
            type="button"
            :aria-label="t('memberBinding.memberActionsMenu')"
            :aria-expanded="isMenuOpen"
            aria-haspopup="menu"
            class="touch-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            @click.stop="emit('toggleMenu', member.id)"
          >
            <MoreHorizontal class="h-4 w-4" />
          </button>
          <div
            v-if="isMenuOpen"
            role="menu"
            class="absolute right-0 top-full z-20 mt-1 w-28 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              role="menuitem"
              :disabled="!canEdit"
              :title="
                !canEdit
                  ? t('memberBinding.lockedByOtherEditError')
                  : t('home.editTx')
              "
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
              @click="emit('edit', member)"
            >
              <Pencil class="h-3.5 w-3.5 shrink-0" />
              <span>{{ t('home.editTx') }}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              :disabled="isBoundByOther"
              :title="
                isBoundByOther
                  ? t('memberBinding.lockedByOtherEditError')
                  : t('home.deleteTx')
              "
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/60"
              @click="emit('remove', member)"
            >
              <Trash2 class="h-3.5 w-3.5 shrink-0" />
              <span>{{ t('home.deleteTx') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </SwipeableTxRow>
</template>
