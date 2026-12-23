<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, Cloud, GripVertical } from 'lucide-vue-next'
import CurrencyFlag from '@/components/shared/CurrencyFlag.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Project } from '@/schemas/ledgerSchema'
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
  isActive?: boolean
  showDragHandle?: boolean
  preview?: boolean
  /** 預覽模式覆寫欄位（尚未儲存時即時反映編輯草稿） */
  overrideName?: string
  overrideCurrency?: string
  overrideStartDate?: string
  overrideEndDate?: string
  overrideCardColor?: string
  overrideCardCoverImage?: string
  /** 是否使用覆寫外觀（讓清除封面／底色時也能即時預覽預設樣式） */
  useAppearanceOverrides?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isActive: false,
  showDragHandle: false,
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
  (e: 'click'): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()

// 動態偵測「累計支出」與「公費餘額」並排時是否會互相遮住，並同步封面高度為累計支出欄位高度的兩倍
const statsContainerRef = ref<HTMLElement | null>(null)
const expenseStatRef = ref<HTMLElement | null>(null)
const expenseIconRef = ref<HTMLElement | null>(null)
const expenseLabelRef = ref<HTMLElement | null>(null)
const expenseAmountRef = ref<HTMLElement | null>(null)
const poolStatRef = ref<HTMLElement | null>(null)
const poolIconRef = ref<HTMLElement | null>(null)
const poolLabelRef = ref<HTMLElement | null>(null)
const poolAmountRef = ref<HTMLElement | null>(null)

const isStatsSideBySide = ref(false)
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
    6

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
  <component
    :is="preview ? 'div' : 'button'"
    :type="preview ? undefined : 'button'"
    class="project-card group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-white text-left text-slate-900 shadow-sm transition dark:bg-[#141B26] dark:text-white"
    :class="[
      isActive
        ? 'border-emerald-500 ring-2 ring-emerald-400/45 dark:border-emerald-400/80'
        : 'border-slate-200/90 hover:border-emerald-400/70 dark:border-white/10 dark:hover:border-teal-400/55',
      preview ? 'pointer-events-none select-none' : 'cursor-pointer',
    ]"
    @click="!preview && emit('click')"
  >
    <div class="flex w-full flex-1 flex-col">
      <!-- 上半部：使用者上傳之封面圖片填滿（高度統一為累計支出欄位高度的兩倍；無圖時套用底色或預設漸層） -->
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
        <!-- 上下柔和漸層確保標題與國旗幣別膠囊清晰可讀 -->
        <div
          class="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/50 via-slate-950/15 to-slate-950/55 dark:from-slate-950/60 dark:via-slate-950/20 dark:to-[#141B26]/85"
        />

        <!-- 頂部資訊列：左側專案標題＋日期區段膠囊、右側國旗＋幣別膠囊（與專案內橫幅一致） -->
        <div class="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-1.5 p-2.5 sm:px-3.5 sm:py-3">
          <div class="min-w-0 space-y-1">
            <span class="flex min-w-0 items-center gap-1">
              <span
                v-if="showDragHandle && !preview"
                class="shrink-0 cursor-grab text-white/60 active:cursor-grabbing"
                :title="t('home.dragProjectHint')"
              >
                <GripVertical class="h-3.5 w-3.5" />
              </span>
              <Cloud
                v-if="project.syncMeta?.mode === 'firestore'"
                class="h-3 w-3 shrink-0 text-emerald-300 drop-shadow-sm"
              />
              <span class="truncate text-xs font-extrabold tracking-tight text-white drop-shadow-sm sm:text-sm">
                {{ displayName }}
              </span>
            </span>

            <div
              v-if="dateRangeLabel"
              class="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-900/55 px-2 py-0.5 text-[10px] font-medium tabular-nums text-slate-100 ring-1 ring-white/15 backdrop-blur-sm"
            >
              <CalendarDays class="h-2.5 w-2.5 shrink-0 text-emerald-300" />
              <span class="truncate">{{ dateRangeLabel }}</span>
            </div>
          </div>

          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white ring-1 ring-white/20 backdrop-blur-md sm:px-2"
          >
            <CurrencyFlag :currency="displayCurrency" size="xs" />
            <span>{{ displayCurrency }}</span>
          </span>
        </div>
      </div>

      <!-- 下半部：累計支出、公費餘額數據列（可並排時並排，會遮住時分排）＋ 頁尾成員列 -->
      <div class="project-card-body flex min-w-0 flex-1 flex-col justify-between gap-1.5 bg-white p-2.5 dark:bg-[#141B26] sm:gap-2 sm:p-3">
        <div
          ref="statsContainerRef"
          class="grid min-w-0 gap-1.5 sm:gap-2"
          :class="isStatsSideBySide ? 'grid-cols-2' : 'grid-cols-1'"
        >
          <!-- 累計支出列 -->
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

          <!-- 公費餘額列 -->
          <div
            ref="poolStatRef"
            class="project-card-stat flex min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.06] sm:px-2.5 sm:py-2"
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
          </div>
        </div>

        <!-- 頁尾：左側成員頭像與人數（與專案內橫幅一致） -->
        <div
          class="mt-auto flex items-center justify-between gap-1.5 border-t border-slate-200/80 pt-1.5 dark:border-white/10"
          :title="orderedMembers.map((m) => m.name).join('、')"
        >
          <div class="flex min-w-0 items-center gap-1.5">
            <div class="flex items-center -space-x-1">
              <MemberAvatar
                v-for="(m, mIdx) in orderedMembers.slice(0, 4)"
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
                v-if="orderedMembers.length > 4"
                class="inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-slate-200 px-1 text-[8px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900"
              >
                +{{ orderedMembers.length - 4 }}
              </span>
            </div>
            <span class="shrink-0 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {{ t('project.memberCount', { count: orderedMembers.length }) }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </component>
</template>
