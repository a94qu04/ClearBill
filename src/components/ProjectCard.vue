<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, Cloud, GripVertical } from 'lucide-vue-next'
import CurrencyFlag from '@/components/shared/CurrencyFlag.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Project } from '@/schemas/ledgerSchema'
import {
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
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
    <!-- 上半部：使用者上傳之封面圖片填滿（16:9 比例，無圖時套用底色或預設漸層） -->
    <div
      class="project-card-cover relative aspect-[16/9] w-full overflow-hidden"
      :class="
        !displayCoverImage && !displayCardColor
          ? 'bg-gradient-to-br from-teal-500 via-emerald-600 to-cyan-700 dark:from-slate-700 dark:via-teal-900/90 dark:to-slate-900'
          : ''
      "
      :style="headerBgStyle"
    >
      <img
        v-if="displayCoverImage"
        :src="displayCoverImage"
        alt=""
        class="h-full w-full object-cover object-center"
      />
      <!-- 上下柔和漸層確保標題與國旗幣別膠囊清晰可讀 -->
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/50 via-slate-950/15 to-slate-950/55 dark:from-slate-950/60 dark:via-slate-950/20 dark:to-[#141B26]/85"
      />

      <!-- 頂部資訊列：左側專案標題、右側國旗＋幣別膠囊 -->
      <div class="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-1.5 p-2.5">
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

        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white ring-1 ring-white/20 backdrop-blur-md sm:px-2"
        >
          <CurrencyFlag :currency="displayCurrency" size="xs" />
          <span>{{ displayCurrency }}</span>
        </span>
      </div>
    </div>

    <!-- 下半部：累計支出、公費餘額數據列 ＋ 頁尾日期與成員 -->
    <div class="project-card-body flex flex-1 flex-col gap-1.5 bg-white p-2.5 dark:bg-[#141B26] sm:gap-2 sm:p-3">
      <!-- 累計支出列 -->
      <div
        class="project-card-stat flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.06] sm:px-2.5 sm:py-2"
      >
        <span
          class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm sm:h-8 sm:w-8"
          :class="
            isLightHex(expenseColor)
              ? 'text-slate-800 ring-1 ring-slate-300/80 dark:ring-white/20'
              : 'text-white ring-1 ring-black/5 dark:ring-white/15'
          "
          :style="{ backgroundColor: expenseColor }"
        >
          <component :is="expenseIconComponent" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300/90">
            {{ t('project.totalSpent') }}
          </div>
          <div class="truncate text-right text-xs font-extrabold leading-tight tabular-nums text-emerald-700 dark:text-emerald-300 sm:text-sm">
            <MoneyText :amount="totalExpense" :currency="displayCurrency" />
          </div>
        </div>
      </div>

      <!-- 公費餘額列 -->
      <div
        class="project-card-stat flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.06] sm:px-2.5 sm:py-2"
      >
        <span
          class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm sm:h-8 sm:w-8"
          :class="
            isLightHex(poolColor)
              ? 'text-slate-800 ring-1 ring-slate-300/80 dark:ring-white/20'
              : 'text-white ring-1 ring-black/5 dark:ring-white/15'
          "
          :style="{ backgroundColor: poolColor }"
        >
          <component :is="poolIconComponent" class="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300/90">
            {{ t('pool.balanceShort') }}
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
            <MoneyText
              :amount="Math.abs(poolBalance)"
              :currency="displayCurrency"
              :prefix="poolBalance > 0 ? '-' : ''"
            />
          </div>
        </div>
      </div>

      <!-- 頁尾：日期區段 ＋ 成員頭像與人數 -->
      <div
        class="mt-auto flex items-center justify-between gap-1.5 pt-0.5"
        :title="orderedMembers.map((m) => m.name).join('、')"
      >
        <div
          v-if="dateRangeLabel"
          class="inline-flex min-w-0 items-center gap-1 truncate text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
        >
          <CalendarDays class="h-2.5 w-2.5 shrink-0 text-slate-400" />
          <span class="truncate">{{ dateRangeLabel }}</span>
        </div>
        <div v-else />

        <div class="flex shrink-0 items-center gap-1">
          <div class="flex items-center -space-x-1">
            <MemberAvatar
              v-for="(m, mIdx) in orderedMembers.slice(0, 3)"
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
              v-if="orderedMembers.length > 3"
              class="inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-slate-200 px-1 text-[8px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900"
            >
              +{{ orderedMembers.length - 3 }}
            </span>
          </div>
          <span class="shrink-0 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            {{ t('project.memberCount', { count: orderedMembers.length }) }}
          </span>
        </div>
      </div>
    </div>
  </component>
</template>
