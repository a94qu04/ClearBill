<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  canProjectCardStatsFitSideBySide,
  computeProjectCardCoverHeight,
  DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX,
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
  getProjectCardCoverBgStyle,
  isLightHexColor,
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
  (e: 'openSettings', tab?: 'basic' | 'members' | 'data'): void
  (e: 'openPoolCollect'): void
  (e: 'togglePreferPoolPayer'): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()

// 與首頁專案小卡完全一致的動態偵測，並同步封面高度為累計支出欄位高度的兩倍
const statsContainerRef = ref<HTMLElement | null>(null)
const expenseStatRef = ref<HTMLElement | null>(null)
const expenseIconRef = ref<HTMLElement | null>(null)
const expenseLabelRef = ref<HTMLElement | null>(null)
const expenseAmountRef = ref<HTMLElement | null>(null)
const poolStatRef = ref<HTMLElement | null>(null)
const poolIconRef = ref<HTMLElement | null>(null)
const poolLabelRef = ref<HTMLElement | null>(null)
const poolAmountRef = ref<HTMLElement | null>(null)

const isStatsSideBySide = ref(true)
const coverHeightPx = ref(DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX)
let statsResizeObserver: ResizeObserver | null = null

function measureStatNeededWidth(
  statEl: HTMLElement | null,
  iconEl: HTMLElement | null,
  labelEl: HTMLElement | null,
  amountEl: HTMLElement | null,
): number {
  if (!statEl || typeof window === 'undefined') return 0
  const style = window.getComputedStyle(statEl)
  const padX =
    (parseFloat(style.paddingLeft) || 0) +
    (parseFloat(style.paddingRight) || 0)
  const borderX =
    (parseFloat(style.borderLeftWidth) || 0) +
    (parseFloat(style.borderRightWidth) || 0)
  const gapX = parseFloat(style.columnGap) || parseFloat(style.gap) || 8
  const iconWidth = iconEl?.offsetWidth ?? 0
  const textWidth = Math.max(
    labelEl?.offsetWidth ?? 0,
    amountEl?.offsetWidth ?? 0,
  )
  return Math.ceil(padX + borderX + iconWidth + gapX + textWidth)
}

function measureStatsLayout() {
  const containerEl = statsContainerRef.value
  if (!containerEl || typeof window === 'undefined') return
  const containerWidth = containerEl.clientWidth
  if (containerWidth <= 0) return

  const containerStyle = window.getComputedStyle(containerEl)
  const gridGap =
    parseFloat(containerStyle.columnGap) ||
    parseFloat(containerStyle.gap) ||
    8

  const expenseStatNeededWidth = measureStatNeededWidth(
    expenseStatRef.value,
    expenseIconRef.value,
    expenseLabelRef.value,
    expenseAmountRef.value,
  )
  const poolStatNeededWidth = measureStatNeededWidth(
    poolStatRef.value,
    poolIconRef.value,
    poolLabelRef.value,
    poolAmountRef.value,
  )

  isStatsSideBySide.value = canProjectCardStatsFitSideBySide({
    containerWidth,
    gap: gridGap,
    expenseStatNeededWidth,
    poolStatNeededWidth,
  })

  const expenseHeight = expenseStatRef.value?.offsetHeight ?? 0
  if (expenseHeight > 0) {
    coverHeightPx.value = computeProjectCardCoverHeight(expenseHeight)
  }
}

onMounted(() => {
  void nextTick(() => measureStatsLayout())
  if (typeof ResizeObserver !== 'undefined') {
    statsResizeObserver = new ResizeObserver(() => measureStatsLayout())
    if (statsContainerRef.value) {
      statsResizeObserver.observe(statsContainerRef.value)
    }
    if (expenseStatRef.value) {
      statsResizeObserver.observe(expenseStatRef.value)
    }
  }
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => measureStatsLayout())
  }
})

onBeforeUnmount(() => {
  statsResizeObserver?.disconnect()
  statsResizeObserver = null
})

const displayName = computed(() =>
  props.overrideName !== undefined
    ? props.overrideName || props.project.name
    : props.project.name,
)

const displayCurrency = computed(
  () => props.overrideCurrency ?? props.project.baseCurrency,
)

watch(
  () => [props.totalExpense, props.poolBalance, displayCurrency.value, locale.value],
  () => {
    void nextTick(() => measureStatsLayout())
  },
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

const headerBgStyle = computed<Record<string, string> | undefined>(() =>
  getProjectCardCoverBgStyle(displayCoverImage.value, displayCardColor.value),
)

const coverSectionStyle = computed<Record<string, string>>(() => ({
  ...(headerBgStyle.value ?? {}),
  height: `${coverHeightPx.value}px`,
}))
</script>

<template>
  <section
    class="project-hero-card flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-slate-900 shadow-sm dark:border-white/10 dark:bg-[#141B26] dark:text-white"
    :class="preview ? 'pointer-events-none select-none' : ''"
  >
    <div class="flex w-full flex-1 flex-col">
      <!-- 上半部：專案封面橫幅區（高度統一為累計支出欄位高度的兩倍） -->
      <div
        class="project-card-cover relative w-full shrink-0 overflow-hidden"
        :class="
          !displayCoverImage && !displayCardColor
            ? 'bg-gradient-to-br from-teal-500 via-emerald-600 to-cyan-700 dark:from-slate-700 dark:via-teal-900/90 dark:to-slate-900'
            : ''
        "
        :style="coverSectionStyle"
      >
        <img
          v-if="displayCoverImage"
          :src="displayCoverImage"
          alt=""
          class="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          class="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/50 via-slate-950/15 to-slate-950/55 dark:from-slate-950/60 dark:via-slate-950/20 dark:to-[#141B26]/85"
        />

        <!-- 頂部資訊列：左側專案標題＋日期區段膠囊、右側國旗＋幣別與同步膠囊（與首頁小卡版型一致） -->
        <div class="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2.5 sm:px-3.5 sm:py-3">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <h2 class="truncate text-sm font-extrabold tracking-tight text-white drop-shadow-sm sm:text-base">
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
              class="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-900/55 px-2 py-0.5 text-[10px] font-medium tabular-nums text-slate-100 ring-1 ring-white/15 backdrop-blur-sm"
            >
              <CalendarDays class="h-2.5 w-2.5 shrink-0 text-emerald-300" />
              <span class="truncate">{{ dateRangeLabel }}</span>
            </div>
          </div>

          <div class="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            <!-- 國旗＋幣別膠囊 -->
            <span
              class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white ring-1 ring-white/20 backdrop-blur-md sm:px-2.5 sm:py-1 sm:text-xs"
            >
              <CurrencyFlag :currency="displayCurrency" size="xs" />
              <span>{{ displayCurrency }}</span>
            </span>

            <!-- 即時同步 / 邀請膠囊按鈕 -->
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md transition sm:px-2.5 sm:py-1 sm:text-[11px]"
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

      <!-- 下半部：累計支出與公費餘額數據列（與首頁小卡相同之動態並排／分排）＋ 頁尾成員與操作列 -->
      <div class="project-card-body flex min-w-0 flex-1 flex-col justify-between gap-2 bg-white p-2.5 dark:bg-[#141B26] sm:gap-2.5 sm:p-3.5">
        <div
          ref="statsContainerRef"
          class="grid min-w-0 gap-1.5 sm:gap-2"
          :class="isStatsSideBySide ? 'grid-cols-2' : 'grid-cols-1'"
        >
          <!-- 累計支出數據卡 -->
          <div
            ref="expenseStatRef"
            class="project-card-stat flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.06] sm:px-2.5 sm:py-2"
          >
            <span
              ref="expenseIconRef"
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm sm:h-8 sm:w-8"
              :class="
                isLightHexColor(expenseColor)
                  ? 'text-slate-800 ring-1 ring-slate-300/80 dark:ring-white/20'
                  : 'text-white ring-1 ring-black/5 dark:ring-white/15'
              "
              :style="{ backgroundColor: expenseColor }"
            >
              <component :is="expenseIconComponent" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
            <div class="min-w-0 flex-1 overflow-hidden">
              <div class="truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300/90">
                <span ref="expenseLabelRef" class="inline-block whitespace-nowrap">
                  {{ t('project.totalSpent') }}
                </span>
              </div>
              <div class="truncate text-right text-xs font-extrabold leading-tight tabular-nums text-emerald-700 dark:text-emerald-300 sm:text-sm">
                <span ref="expenseAmountRef" class="inline-block whitespace-nowrap">
                  <MoneyText :amount="totalExpense" :currency="displayCurrency" />
                </span>
              </div>
            </div>
          </div>

          <!-- 公費餘額數據卡（可點擊開啟批次收公費） -->
          <button
            ref="poolStatRef"
            type="button"
            class="project-card-stat flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 text-left transition hover:border-slate-300 hover:bg-slate-100/90 active:scale-[0.99] dark:border-white/10 dark:bg-white/[0.06] dark:hover:border-white/25 dark:hover:bg-white/[0.1] sm:px-2.5 sm:py-2"
            @click="!preview && emit('openPoolCollect')"
          >
            <span
              ref="poolIconRef"
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm sm:h-8 sm:w-8"
              :class="
                isLightHexColor(poolColor)
                  ? 'text-slate-800 ring-1 ring-slate-300/80 dark:ring-white/20'
                  : 'text-white ring-1 ring-black/5 dark:ring-white/15'
              "
              :style="{ backgroundColor: poolColor }"
            >
              <component :is="poolIconComponent" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
            <div class="min-w-0 flex-1 overflow-hidden">
              <div class="truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300/90">
                <span ref="poolLabelRef" class="inline-block whitespace-nowrap">
                  {{ t('pool.balanceShort') }}
                </span>
              </div>
              <div
                class="truncate text-right text-xs font-extrabold leading-tight tabular-nums sm:text-sm"
                :class="
                  poolBalance > 0
                    ? 'text-rose-600 dark:text-rose-300'
                    : poolBalance < 0
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-300'
                "
              >
                <span ref="poolAmountRef" class="inline-block whitespace-nowrap">
                  <MoneyText
                    :amount="Math.abs(poolBalance)"
                    :currency="displayCurrency"
                    :prefix="poolBalance > 0 ? '-' : ''"
                  />
                </span>
              </div>
            </div>
          </button>
        </div>

        <!-- 頁尾：成員圓圈列 ＋ 優先墊付切換 ＋ 成員與設定（⋯） -->
        <div class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-1.5 dark:border-white/10">
          <button
            type="button"
            :title="orderedMembers.map((m) => m.name).join('、')"
            class="inline-flex min-w-0 items-center gap-1.5 overflow-hidden rounded-full text-[11px] font-semibold text-slate-600 transition hover:opacity-90 dark:text-slate-300"
            @click="!preview && emit('openSettings', 'members')"
          >
            <span class="inline-flex items-center -space-x-1">
              <MemberAvatar
                v-for="(m, mIdx) in orderedMembers.slice(0, 6)"
                :key="m.id"
                :name="m.name"
                :color="m.avatarColor"
                :text="m.avatarText"
                :image="m.avatarImage"
                :size="mIdx === 0 ? 'xs' : 'xxs'"
                :class="mIdx === 0 ? 'z-10' : ''"
                ring
              />
              <span
                v-if="orderedMembers.length > 6"
                class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-200 px-1 text-[9px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-100 dark:ring-slate-900"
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
                  ? 'bg-emerald-500/15 text-emerald-800 ring-1 ring-emerald-500/40 hover:bg-emerald-500/25 dark:bg-emerald-500/25 dark:text-emerald-200 dark:ring-emerald-400/50 dark:hover:bg-emerald-500/35'
                  : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/20 dark:hover:bg-white/20'
              "
              @click="!preview && emit('togglePreferPoolPayer')"
            >
              <Check
                v-if="preferPoolPayer"
                class="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-300"
              />
              <span
                v-else-if="defaultPayers.length > 0"
                class="inline-flex shrink-0 items-center -space-x-1"
              >
                <template v-for="payer in defaultPayers.slice(0, 3)" :key="payer.id">
                  <span
                    v-if="payer.isPool"
                    class="inline-flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white ring-1 ring-white dark:ring-slate-900"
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
                  class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-200 px-1 text-[9px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-100 dark:ring-slate-900"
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
              class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 active:scale-95 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20 sm:h-8 sm:w-8"
              @click="!preview && emit('openSettings', 'basic')"
            >
              <MoreHorizontal class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
