<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Search,
  SlidersHorizontal,
  Vault,
} from 'lucide-vue-next'
import { formatCurrencyAmount } from '@/core/currency'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import type { TxEntryTypeFilter } from '@/composables/useTxFilters'
import type { EntryTypeColors, EntryTypeIcons } from '@/stores/ledgerStore'
import type { ProjectMember } from '@/schemas/ledgerSchema'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'
import FilterChip from '@/components/ui/FilterChip.vue'

export interface TxFilterCategoryOption {
  key: string
  label: string
  color: string
  icon?: string
}

interface Props {
  context: 'home' | 'project'
  title?: string
  totalCount: number
  filteredCount: number
  searchQuery: string
  homeSearchOpen: boolean
  filterDrawerOpen: boolean
  activeFilterChipCount: number
  hasActiveFilter: boolean
  selectedProjectFilter: string
  filterProjects?: Array<{ id: string; name: string }>
  selectedMemberFilters: string[]
  orderedFilterMembers: ProjectMember[]
  myMemberId?: string
  selectedMemberNames?: string[]
  selectedCategoryFilters: string[]
  selectedEntryTypeFilters: TxEntryTypeFilter[]
  entryTypeColors: EntryTypeColors
  entryTypeIcons: EntryTypeIcons
  categories: TxFilterCategoryOption[]
  onlyWithPhotos: boolean
  projectBaseCurrency?: string
  filteredMemberShareSubtotal: number | null
  filteredMemberPaidSubtotal: number | null
}

const props = withDefaults(defineProps<Props>(), {
  title: undefined,
  filterProjects: undefined,
  myMemberId: undefined,
  selectedMemberNames: () => [],
  projectBaseCurrency: undefined,
})

const emit = defineEmits<{
  (e: 'update:searchQuery', value: string): void
  (e: 'update:homeSearchOpen', value: boolean): void
  (e: 'update:filterDrawerOpen', value: boolean): void
  (e: 'update:selectedProjectFilter', value: string): void
  (e: 'update:selectedMemberFilters', value: string[]): void
  (e: 'toggleMemberFilter', memberId: string): void
  (e: 'update:selectedCategoryFilters', value: string[]): void
  (e: 'toggleCategoryFilter', key: string): void
  (e: 'toggleEntryTypeFilter', type: TxEntryTypeFilter): void
  (e: 'update:onlyWithPhotos', value: boolean): void
  (e: 'resetFilters'): void
}>()

const ENTRY_TYPE_FILTER_OPTIONS: Array<{
  key: TxEntryTypeFilter
  labelKey: string
}> = [
  { key: 'expense', labelKey: 'project.entryTypeExpense' },
  { key: 'refund', labelKey: 'search.filterRefundsOnly' },
  { key: 'transfer', labelKey: 'project.entryTypeTransfer' },
  { key: 'pool', labelKey: 'search.filterPoolOnly' },
]

const { t, locale } = useI18n()

const isMembersCollapsed = ref(false)

const isAllMembersSelected = computed(
  () => props.selectedMemberFilters.length === 0,
)

const isAllCategoriesSelected = computed(
  () => props.selectedCategoryFilters.length === 0,
)

const selectedMemberSet = computed(() => new Set(props.selectedMemberFilters))
const selectedCategorySet = computed(
  () => new Set(props.selectedCategoryFilters),
)

const displayedFilterMembers = computed<ProjectMember[]>(() => {
  if (isAllMembersSelected.value) return props.orderedFilterMembers
  const selected: ProjectMember[] = []
  const unselected: ProjectMember[] = []
  for (const member of props.orderedFilterMembers) {
    if (selectedMemberSet.value.has(member.id)) {
      selected.push(member)
    } else {
      unselected.push(member)
    }
  }
  return [...selected, ...unselected]
})

function isMemberSelected(memberId: string): boolean {
  return isAllMembersSelected.value || selectedMemberSet.value.has(memberId)
}

function isCategorySelected(categoryKey: string): boolean {
  return isAllCategoriesSelected.value || selectedCategorySet.value.has(categoryKey)
}

interface HorizontalDragState {
  active: boolean
  startX: number
  startScrollLeft: number
  moved: boolean
  suppressNextClick: boolean
}

function createHorizontalScrollHandlers() {
  const state: HorizontalDragState = {
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
    suppressNextClick: false,
  }
  const isDragging = ref(false)

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const el = event.currentTarget as HTMLElement | null
    if (!el) return
    state.active = true
    isDragging.value = true
    state.startX = event.clientX
    state.startScrollLeft = el.scrollLeft
    state.moved = false
    state.suppressNextClick = false
  }

  function onPointerMove(event: PointerEvent) {
    if (!state.active) return
    const el = event.currentTarget as HTMLElement | null
    if (!el) return
    const dx = event.clientX - state.startX
    if (Math.abs(dx) > 5) {
      state.moved = true
      state.suppressNextClick = true
    }
    if (state.moved) {
      el.scrollLeft = state.startScrollLeft - dx
    }
  }

  function onPointerUp() {
    state.active = false
    isDragging.value = false
    state.moved = false
  }

  function onClickCapture(event: MouseEvent) {
    if (state.suppressNextClick) {
      state.suppressNextClick = false
      event.preventDefault()
      event.stopPropagation()
    }
  }

  function onWheel(event: WheelEvent) {
    const el = event.currentTarget as HTMLElement | null
    if (!el || el.scrollWidth <= el.clientWidth) return
    // 僅處理橫向滾動，避免垂直滾輪干擾或造成上下滑動
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && event.deltaX !== 0) {
      event.preventDefault()
      el.scrollLeft += event.deltaX
    }
  }

  return {
    isDragging,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClickCapture,
    onWheel,
  }
}

const categoryRowScroll = createHorizontalScrollHandlers()
const entryTypeRowScroll = createHorizontalScrollHandlers()

function fmt(amount: number, currency: string): string {
  return formatCurrencyAmount(amount, currency, locale.value)
}

function isLightHexColor(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}
</script>

<template>
  <!-- 頂部標題與極簡搜尋／篩選列（Apple 錢包風格：不常駐堆疊多排膠囊，點「篩選」才展開條件） -->
  <div v-if="title" class="flex items-center justify-between gap-2 px-1">
    <h2 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
      {{ title }}
    </h2>
    <FilterChip
      v-if="context === 'home' && totalCount > 0"
      :selected="homeSearchOpen || hasActiveFilter"
      tone="accent"
      size="sm"
      :count="activeFilterChipCount"
      @click="emit('update:homeSearchOpen', !homeSearchOpen)"
    >
      <Search class="h-3.5 w-3.5" />
      <span>{{ t('search.searchToggleShort') }}</span>
    </FilterChip>
  </div>

  <!-- 單行 Apple 圓角搜尋列 ＋ 單一篩選切換按鈕（首頁與專案皆點擊「搜尋」後展開） -->
  <div
    v-if="homeSearchOpen || hasActiveFilter"
    class="space-y-2"
  >
    <div class="flex items-center gap-2">
      <BaseInput
        :model-value="searchQuery"
        size="sm"
        clearable
        :placeholder="t('search.placeholder')"
        :clear-aria-label="t('settings.close')"
        class="min-w-0 flex-1"
        @update:model-value="emit('update:searchQuery', $event)"
      >
        <template #prefix>
          <Search class="h-4 w-4" />
        </template>
      </BaseInput>

      <BaseButton
        :variant="filterDrawerOpen || activeFilterChipCount > 0 ? 'primary' : 'secondary'"
        size="sm"
        class="shrink-0 shadow-sm"
        @click="emit('update:filterDrawerOpen', !filterDrawerOpen)"
      >
        <SlidersHorizontal class="h-3.5 w-3.5" />
        <span>{{ t('search.filterToggleShort') }}</span>
        <span
          v-if="activeFilterChipCount > 0"
          class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/25 px-1 text-[10px] font-bold leading-none dark:bg-slate-950/20"
        >
          {{ activeFilterChipCount }}
        </span>
      </BaseButton>
    </div>

    <!-- 按需展開之篩選卡片（專案 / 類別 / 成員 / 退款 / 收據照） -->
    <div
      v-if="filterDrawerOpen"
      class="relative space-y-3 rounded-2xl bg-[var(--surface-card)] p-3.5 shadow-sm"
    >
      <!-- 首頁專案篩選 -->
      <div
        v-if="context === 'home' && filterProjects && filterProjects.length > 1"
        class="space-y-1.5"
      >
        <div class="flex items-center gap-2 pr-12">
          <span class="text-[11px] font-semibold text-slate-400">
            {{ t('search.projectLabel') }}
          </span>
          <FilterChip
            :selected="selectedProjectFilter === 'all'"
            tone="neutral"
            size="sm"
            @click="emit('update:selectedProjectFilter', 'all')"
          >
            {{ t('search.allProjects') }}
          </FilterChip>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <FilterChip
            v-for="proj in filterProjects"
            :key="proj.id"
            :selected="selectedProjectFilter === proj.id"
            tone="primary"
            size="sm"
            class="max-w-[150px]"
            @click="
              emit(
                'update:selectedProjectFilter',
                selectedProjectFilter === proj.id ? 'all' : proj.id,
              )
            "
          >
            <span class="truncate">{{ proj.name }}</span>
          </FilterChip>
        </div>
      </div>

      <!-- 參與成員快速篩選（預設全選、同多人墊付選取模式、右側提供展開／收合鈕） -->
      <div
        v-if="context === 'project' && orderedFilterMembers.length > 0"
        class="space-y-1.5"
      >
        <div class="flex items-center gap-2 pr-12">
          <span class="text-[11px] font-semibold text-slate-400">
            {{ t('project.membersLabel') }}
          </span>
          <FilterChip
            :selected="isAllMembersSelected"
            tone="neutral"
            size="sm"
            @click="emit('update:selectedMemberFilters', [])"
          >
            {{ t('search.allMembers') }}
          </FilterChip>
        </div>
        <div class="flex items-start gap-1.5">
          <div
            class="min-w-0 flex-1 gap-1.5"
            :class="
              isMembersCollapsed
                ? 'no-scrollbar flex flex-nowrap items-center overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x py-0.5'
                : 'flex flex-wrap'
            "
          >
            <button
              v-for="m in displayedFilterMembers"
              :key="m.id"
              type="button"
              :aria-pressed="isMemberSelected(m.id)"
              class="touch-hit-expand inline-flex min-h-[32px] max-w-full min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              :class="
                isMemberSelected(m.id)
                  ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
              "
              @click="emit('toggleMemberFilter', m.id)"
            >
              <Vault v-if="m.isPool" class="ml-0.5 h-3.5 w-3.5 shrink-0" />
              <MemberAvatar
                v-else
                :name="m.name"
                :color="m.avatarColor"
                :text="m.avatarText"
                :image="m.avatarImage"
                size="xxs"
                class="shrink-0"
                ring
              />
              <span class="min-w-0 truncate">{{ m.name }}</span>
              <span
                v-if="myMemberId && !m.isPool && m.id === myMemberId"
                class="shrink-0 rounded-full px-1 text-[9px] font-bold"
                :class="
                  isMemberSelected(m.id)
                    ? 'bg-white/25 text-white dark:bg-slate-950/20 dark:text-slate-950'
                    : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                "
              >
                {{ t('settle.meBadge') }}
              </span>
            </button>
          </div>

          <button
            type="button"
            :aria-expanded="!isMembersCollapsed"
            :aria-label="
              isMembersCollapsed
                ? t('split.expandMembers')
                : t('split.collapseMembers')
            "
            :title="
              isMembersCollapsed
                ? t('split.expandMembers')
                : t('split.collapseMembers')
            "
            class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="isMembersCollapsed = !isMembersCollapsed"
          >
            <span>{{
              isMembersCollapsed
                ? t('split.expandMembers')
                : t('split.collapseMembers')
            }}</span>
            <ChevronDown v-if="isMembersCollapsed" class="h-3.5 w-3.5 shrink-0" />
            <ChevronUp v-else class="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>
      </div>

      <!-- 類別篩選（預設全選、同多人墊付選取模式、單列左右滑動檢視） -->
      <div class="space-y-1.5">
        <div class="flex items-center gap-2 pr-12">
          <span class="text-[11px] font-semibold text-slate-400">
            {{ t('export.csvCategory') }}
          </span>
          <FilterChip
            :selected="isAllCategoriesSelected"
            tone="neutral"
            size="sm"
            @click="emit('update:selectedCategoryFilters', [])"
          >
            {{ t('search.allCategories') }}
          </FilterChip>
        </div>
        <div
          class="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x py-0.5 select-none"
          :class="categoryRowScroll.isDragging.value ? 'cursor-grabbing' : 'cursor-grab'"
          @pointerdown="categoryRowScroll.onPointerDown"
          @pointermove="categoryRowScroll.onPointerMove"
          @pointerup="categoryRowScroll.onPointerUp"
          @pointerleave="categoryRowScroll.onPointerUp"
          @pointercancel="categoryRowScroll.onPointerUp"
          @click.capture="categoryRowScroll.onClickCapture"
          @wheel="categoryRowScroll.onWheel"
        >
          <button
            v-for="cat in categories"
            :key="cat.key"
            type="button"
            :aria-pressed="isCategorySelected(cat.key)"
            class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            :style="
              isCategorySelected(cat.key)
                ? { backgroundColor: cat.color }
                : undefined
            "
            :class="
              isCategorySelected(cat.key)
                ? 'text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
            "
            @click="emit('toggleCategoryFilter', cat.key)"
          >
            <span
              v-if="isCategorySelected(cat.key)"
              class="inline-flex h-5 w-5 shrink-0 items-center justify-center"
            >
              <CategoryIconBadge
                :icon="cat.icon"
                :category-key="cat.key"
                size="xs"
                plain
              />
            </span>
            <CategoryIconBadge
              v-else
              :icon="cat.icon"
              :category-key="cat.key"
              :color="cat.color"
              size="xs"
            />
            <span>{{ cat.label }}</span>
          </button>
        </div>
      </div>

      <!-- 帳務類別與快捷條件（單列左右滑動檢視） -->
      <div
        class="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x border-t border-slate-100 pt-2.5 pb-0.5 select-none dark:border-white/10"
        :class="entryTypeRowScroll.isDragging.value ? 'cursor-grabbing' : 'cursor-grab'"
        @pointerdown="entryTypeRowScroll.onPointerDown"
        @pointermove="entryTypeRowScroll.onPointerMove"
        @pointerup="entryTypeRowScroll.onPointerUp"
        @pointerleave="entryTypeRowScroll.onPointerUp"
        @pointercancel="entryTypeRowScroll.onPointerUp"
        @click.capture="entryTypeRowScroll.onClickCapture"
        @wheel="entryTypeRowScroll.onWheel"
      >
        <button
          v-for="opt in ENTRY_TYPE_FILTER_OPTIONS"
          :key="opt.key"
          type="button"
          :aria-pressed="selectedEntryTypeFilters.includes(opt.key)"
          class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          :style="
            selectedEntryTypeFilters.includes(opt.key)
              ? { backgroundColor: entryTypeColors[opt.key] }
              : undefined
          "
          :class="
            selectedEntryTypeFilters.includes(opt.key)
              ? isLightHexColor(entryTypeColors[opt.key])
                ? 'text-slate-900 shadow-sm ring-1 ring-slate-300'
                : 'text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
          "
          @click="emit('toggleEntryTypeFilter', opt.key)"
        >
          <component
            :is="resolveEntryTypeIconComponent(opt.key, entryTypeIcons[opt.key])"
            class="h-3.5 w-3.5 shrink-0"
          />
          <span>{{ t(opt.labelKey) }}</span>
        </button>
        <FilterChip
          :selected="onlyWithPhotos"
          tone="primary"
          size="sm"
          class="shrink-0 whitespace-nowrap"
          @click="emit('update:onlyWithPhotos', !onlyWithPhotos)"
        >
          <Camera class="h-3.5 w-3.5 shrink-0" />
          <span>{{ t('search.filterWithPhotosOnly') }}</span>
        </FilterChip>
      </div>

      <button
        v-if="hasActiveFilter"
        type="button"
        class="touch-hit-expand absolute right-3.5 top-3.5 !mt-0 rounded-lg px-1 text-xs font-semibold text-rose-500 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
        @click="emit('resetFilters')"
      >
        {{ t('search.clearFiltersButton') }}
      </button>
    </div>

    <!-- 已啟用篩選時的一行精簡結果摘要條（含成員分攤與墊付小計） -->
    <div
      v-if="hasActiveFilter"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-card)] px-3 py-2 text-xs shadow-sm"
    >
      <div class="flex flex-wrap items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
        <span
          v-if="selectedMemberFilters.length > 0"
          class="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300"
        >
          {{ selectedMemberNames.join('、') }}
        </span>
        <span>{{ t('search.filteredCount', { count: filteredCount }) }}</span>
        <template
          v-if="filteredMemberShareSubtotal !== null && projectBaseCurrency"
        >
          ·
          <span class="font-semibold text-slate-900 dark:text-white">{{
            t('search.memberShareTotal', {
              amount: fmt(filteredMemberShareSubtotal, projectBaseCurrency),
            })
          }}</span>
        </template>
        <template
          v-if="filteredMemberPaidSubtotal !== null && projectBaseCurrency"
        >
          ·
          <span class="font-semibold text-emerald-700 dark:text-emerald-400">{{
            t('search.memberPaidTotal', {
              amount: fmt(filteredMemberPaidSubtotal, projectBaseCurrency),
            })
          }}</span>
        </template>
      </div>
      <button
        type="button"
        class="shrink-0 font-semibold text-slate-400 hover:text-rose-500"
        @click="emit('resetFilters')"
      >
        {{ t('search.clearFiltersButton') }}
      </button>
    </div>
  </div>
</template>
