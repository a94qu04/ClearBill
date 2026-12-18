<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  CalendarDays,
  Check,
  ChevronDown,
  CloudOff,
  MoreHorizontal,
  Users,
  Wallet,
} from 'lucide-vue-next'
import CurrencyFlag from '@/components/shared/CurrencyFlag.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Project, ProjectMember } from '@/schemas/ledgerSchema'
import {
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
} from '@/views/projectCardHelpers'

interface Props {
  project: Project
  totalExpense: number
  poolBalance: number
  preferPoolPayer: boolean
  defaultPayers: ProjectMember[]
  preview?: boolean
  /** 預覽模式覆寫欄位（尚未儲存時即時反映編輯草稿） */
  overrideName?: string
  overrideCurrency?: string
  overrideStartDate?: string
  overrideEndDate?: string
  overrideCardColor?: string
  overrideCardCoverImage?: string
  useAppearanceOverrides?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  preview: false,
  overrideName: undefined,
  overrideCurrency: undefined,
  overrideStartDate: undefined,
  overrideEndDate: undefined,
  overrideCardColor: undefined,
  overrideCardCoverImage: undefined,
  useAppearanceOverrides: false,
})

const emit = defineEmits<{
  (e: 'openShare'): void
  (e: 'openSettings'): void
  (e: 'openPoolCollect'): void
  (e: 'togglePreferPoolPayer'): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const displayName = computed(() =>
  props.overrideName !== undefined
    ? props.overrideName || props.project.name
    : props.project.name,
)

const displayCurrency = computed(
  () => props.overrideCurrency ?? props.project.baseCurrency,
)

const displayStartDate = computed(() =>
  props.overrideStartDate !== undefined
    ? props.overrideStartDate
    : props.project.startDate,
)

const displayEndDate = computed(() =>
  props.overrideEndDate !== undefined
    ? props.overrideEndDate
    : props.project.endDate,
)

const displayCoverImage = computed(() =>
  props.useAppearanceOverrides
    ? props.overrideCardCoverImage
    : props.project.cardCoverImage,
)

const displayCardColor = computed(() =>
  props.useAppearanceOverrides
    ? props.overrideCardColor
    : props.project.cardColor,
)

const dateRangeLabel = computed(() =>
  formatProjectDateRange(displayStartDate.value, displayEndDate.value),
)

const orderedMembers = computed(
  () => getOrderedHumanMembersForCard(props.project).members,
)

const expenseIconComponent = computed(() =>
  resolveEntryTypeIconComponent('expense', store.entryTypeIcons.expense),
)

const poolIconComponent = computed(() =>
  resolveEntryTypeIconComponent('pool', store.entryTypeIcons.pool),
)

const expenseColor = computed(() => store.entryTypeColors.expense || '#10b981')
const poolColor = computed(() => store.entryTypeColors.pool || '#f59e0b')

function isLightHex(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}

const headerBgStyle = computed<Record<string, string> | undefined>(() => {
  if (displayCoverImage.value) return undefined
  if (displayCardColor.value) {
    return {
      backgroundColor: displayCardColor.value,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(16,24,36,0.45) 100%)',
    }
  }
  return undefined
})
</script>

<template>
  <section
    class="overflow-hidden rounded-2xl border border-teal-400/30 bg-[#101824] text-white shadow-sm sm:rounded-3xl"
    :class="preview ? 'pointer-events-none select-none' : ''"
  >
    <!-- 上半部：專案封面橫幅區（圖片填滿，依比例呈現） -->
    <div
      class="relative min-h-[84px] w-full overflow-hidden sm:min-h-[104px]"
      :class="
        !displayCoverImage && !displayCardColor
          ? 'bg-gradient-to-br from-slate-700 via-teal-900/90 to-slate-900'
          : ''
      "
      :style="headerBgStyle"
    >
      <img
        v-if="displayCoverImage"
        :src="displayCoverImage"
        alt=""
        class="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/20 to-[#101824]/90"
      />

      <div class="relative z-10 flex items-start justify-between gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5">
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <h2 class="truncate text-base font-extrabold tracking-tight text-white drop-shadow-sm sm:text-lg">
              {{ displayName }}
            </h2>
            <span
              v-if="project.isArchived"
              class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-200 backdrop-blur-sm"
            >
              <Archive class="h-3 w-3" />
              <span>{{ t('project.archivedBadge') }}</span>
            </span>
          </div>

          <div
            v-if="dateRangeLabel"
            class="inline-flex items-center gap-1 rounded-full bg-slate-900/55 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-200 ring-1 ring-white/15 backdrop-blur-sm"
          >
            <CalendarDays class="h-3 w-3 shrink-0 text-emerald-300" />
            <span>{{ dateRangeLabel }}</span>
          </div>
        </div>

        <div class="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <!-- 國旗＋幣別膠囊 -->
          <span
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-900/70 px-2.5 py-1 text-xs font-bold tracking-wide text-white ring-1 ring-white/20 backdrop-blur-md"
          >
            <CurrencyFlag :currency="displayCurrency" size="sm" />
            <span>{{ displayCurrency }}</span>
          </span>

          <!-- 即時同步 / 邀請膠囊按鈕 -->
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md transition"
            :class="
              project.syncMeta?.mode === 'firestore'
                ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/35'
                : 'bg-slate-900/65 text-slate-100 ring-1 ring-white/20 hover:bg-slate-900/80'
            "
            @click="!preview && emit('openShare')"
          >
            <template v-if="project.syncMeta?.mode === 'firestore'">
              <CloudOff
                v-if="store.syncStatusByProject[project.id] === 'offline'"
                class="h-3 w-3 text-amber-300"
              />
              <span
                v-else
                class="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
              />
              <span>
                {{
                  (store.outboxCountByProject[project.id] ?? 0) > 0
                    ? t('realtime.entryOfflineBadge', {
                        count: store.outboxCountByProject[project.id],
                      })
                    : t('realtime.entrySyncedBadge')
                }}
              </span>
            </template>
            <template v-else>
              <Users class="h-3 w-3 text-emerald-300" />
              <span>{{ t('realtime.entryInviteButton') }}</span>
            </template>
          </button>
        </div>
      </div>
    </div>

    <!-- 下半部：累計支出與公費餘額並排數據卡 ＋ 頁尾成員與操作列 -->
    <div class="space-y-2.5 bg-[#101824] px-3.5 py-3 sm:px-5 sm:py-3.5">
      <div class="grid grid-cols-2 gap-2 sm:gap-3">
        <!-- 累計支出數據卡 -->
        <div
          class="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 sm:px-3.5 sm:py-2.5"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ring-white/15 sm:h-9 sm:w-9"
            :class="isLightHex(expenseColor) ? 'text-slate-800' : 'text-white'"
            :style="{ backgroundColor: expenseColor }"
          >
            <component :is="expenseIconComponent" class="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="truncate text-[11px] font-medium text-slate-300/90">
              {{ t('project.totalSpent') }}
            </div>
            <div class="truncate text-right text-sm font-extrabold tabular-nums text-emerald-300 sm:text-lg">
              <MoneyText :amount="totalExpense" :currency="displayCurrency" />
            </div>
          </div>
        </div>

        <!-- 公費餘額數據卡（可點擊開啟批次收公費） -->
        <button
          type="button"
          class="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.1] active:scale-[0.99] sm:px-3.5 sm:py-2.5"
          @click="!preview && emit('openPoolCollect')"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ring-white/15 sm:h-9 sm:w-9"
            :class="isLightHex(poolColor) ? 'text-slate-800' : 'text-white'"
            :style="{ backgroundColor: poolColor }"
          >
            <component :is="poolIconComponent" class="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="truncate text-[11px] font-medium text-slate-300/90">
              {{ t('pool.balanceShort') }}
            </div>
            <div
              class="truncate text-right text-sm font-extrabold tabular-nums sm:text-lg"
              :class="
                poolBalance > 0
                  ? 'text-rose-300'
                  : poolBalance < 0
                    ? 'text-amber-300'
                    : 'text-slate-300'
              "
            >
              <MoneyText
                :amount="Math.abs(poolBalance)"
                :currency="displayCurrency"
                :prefix="poolBalance > 0 ? '-' : ''"
              />
            </div>
          </div>
        </button>
      </div>

      <!-- 頁尾：成員圓圈列 ＋ 優先墊付切換 ＋ 成員與設定（⋯） -->
      <div class="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
        <button
          type="button"
          :title="orderedMembers.map((m) => m.name).join('、')"
          class="inline-flex min-w-0 items-center gap-1.5 rounded-full text-[11px] font-medium text-emerald-300 transition hover:opacity-90"
          @click="!preview && emit('openSettings')"
        >
          <span class="inline-flex items-center -space-x-1">
            <MemberAvatar
              v-for="(m, mIdx) in orderedMembers.slice(0, 6)"
              :key="m.id"
              :name="m.name"
              :color="m.avatarColor"
              :text="m.avatarText"
              :image="m.avatarImage"
              :size="mIdx === 0 ? 'sm' : 'xs'"
              :class="mIdx === 0 ? 'z-10' : ''"
              ring
            />
            <span
              v-if="orderedMembers.length > 6"
              class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-700 px-1 text-[9px] font-bold text-slate-100 ring-1 ring-slate-900"
            >
              +{{ orderedMembers.length - 6 }}
            </span>
          </span>
          <span class="shrink-0">
            {{ t('project.memberCount', { count: orderedMembers.length }) }}
          </span>
        </button>

        <div class="flex shrink-0 items-center gap-1.5">
          <!-- 公費優先墊付切換膠囊 -->
          <button
            type="button"
            :aria-pressed="preferPoolPayer"
            :title="defaultPayers.map((m) => m.name).join('、')"
            class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95"
            :class="
              preferPoolPayer
                ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50 hover:bg-emerald-500/35'
                : 'bg-white/10 text-slate-200 ring-1 ring-white/20 hover:bg-white/20'
            "
            @click="!preview && emit('togglePreferPoolPayer')"
          >
            <Check
              v-if="preferPoolPayer"
              class="h-3 w-3 shrink-0 text-emerald-300"
            />
            <span
              v-else-if="defaultPayers.length > 0"
              class="inline-flex shrink-0 items-center -space-x-1"
            >
              <template v-for="payer in defaultPayers.slice(0, 3)" :key="payer.id">
                <span
                  v-if="payer.isPool"
                  class="inline-flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white ring-1 ring-slate-900"
                >
                  <Wallet class="h-2.5 w-2.5" />
                </span>
                <MemberAvatar
                  v-else
                  :name="payer.name"
                  :color="payer.avatarColor"
                  :text="payer.avatarText"
                  :image="payer.avatarImage"
                  size="xxs"
                  ring
                />
              </template>
              <span
                v-if="defaultPayers.length > 3"
                class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-700 px-1 text-[9px] font-bold text-slate-100 ring-1 ring-slate-900"
              >
                +{{ defaultPayers.length - 3 }}
              </span>
            </span>
            <span>
              {{
                preferPoolPayer
                  ? t('pool.preferPayActive')
                  : t('pool.preferPayInactive')
              }}
            </span>
            <ChevronDown
              v-if="!preferPoolPayer"
              class="h-3 w-3 shrink-0 opacity-75"
            />
          </button>

          <!-- 小卡右下角「⋯」：另開成員與設定視窗 -->
          <button
            type="button"
            :aria-label="t('project.tabSettings')"
            :title="t('project.tabSettings')"
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-200 transition hover:bg-white/20 active:scale-95"
            @click="!preview && emit('openSettings')"
          >
            <MoreHorizontal class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
