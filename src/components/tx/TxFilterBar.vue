<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  Camera,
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
  selectedMemberFilter: string
  orderedFilterMembers: ProjectMember[]
  myMemberId?: string
  selectedMemberName?: string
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

withDefaults(defineProps<Props>(), {
  title: undefined,
  filterProjects: undefined,
  myMemberId: undefined,
  selectedMemberName: '',
  projectBaseCurrency: undefined,
})

const emit = defineEmits<{
  (e: 'update:searchQuery', value: string): void
  (e: 'update:homeSearchOpen', value: boolean): void
  (e: 'update:filterDrawerOpen', value: boolean): void
  (e: 'update:selectedProjectFilter', value: string): void
  (e: 'update:selectedMemberFilter', value: string): void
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

      <!-- 成員快速篩選 -->
      <div
        v-if="context === 'project' && orderedFilterMembers.length > 0"
        class="space-y-1.5"
      >
        <div class="flex items-center gap-2 pr-12">
          <span class="text-[11px] font-semibold text-slate-400">
            {{ t('project.membersLabel') }}
          </span>
          <FilterChip
            :selected="selectedMemberFilter === 'all'"
            tone="neutral"
            size="sm"
            @click="emit('update:selectedMemberFilter', 'all')"
          >
            {{ t('search.allMembers') }}
          </FilterChip>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <FilterChip
            v-for="m in orderedFilterMembers"
            :key="m.id"
            :selected="selectedMemberFilter === m.id"
            tone="primary"
            size="sm"
            class="pl-1.5"
            @click="
              emit(
                'update:selectedMemberFilter',
                selectedMemberFilter === m.id ? 'all' : m.id,
              )
            "
          >
            <Vault v-if="m.isPool" class="ml-0.5 h-3.5 w-3.5 shrink-0" />
            <MemberAvatar
              v-else
              :name="m.name"
              :color="m.avatarColor"
              :text="m.avatarText"
              :image="m.avatarImage"
              size="xxs"
              ring
            />
            <span>{{ m.name }}</span>
            <span
              v-if="myMemberId && !m.isPool && m.id === myMemberId"
              class="rounded-full bg-emerald-500/20 px-1 text-[9px] font-bold"
              :class="
                selectedMemberFilter === m.id
                  ? 'bg-white/25 text-white dark:bg-slate-950/20 dark:text-slate-950'
                  : 'text-emerald-700 dark:text-emerald-300'
              "
            >
              {{ t('settle.meBadge') }}
            </span>
          </FilterChip>
        </div>
      </div>

      <!-- 類別篩選（支援複選，不提供新增類別功能） -->
      <div class="space-y-1.5">
        <div class="flex items-center gap-2 pr-12">
          <span class="text-[11px] font-semibold text-slate-400">
            {{ t('export.csvCategory') }}
          </span>
          <FilterChip
            :selected="selectedCategoryFilters.length === 0"
            tone="neutral"
            size="sm"
            @click="emit('update:selectedCategoryFilters', [])"
          >
            {{ t('search.allCategories') }}
          </FilterChip>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="cat in categories"
            :key="cat.key"
            type="button"
            :aria-pressed="selectedCategoryFilters.includes(cat.key)"
            class="touch-hit-expand inline-flex min-h-[32px] items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            :style="
              selectedCategoryFilters.includes(cat.key)
                ? { backgroundColor: cat.color }
                : undefined
            "
            :class="
              selectedCategoryFilters.includes(cat.key)
                ? 'text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
            "
            @click="emit('toggleCategoryFilter', cat.key)"
          >
            <span
              v-if="selectedCategoryFilters.includes(cat.key)"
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

      <!-- 快捷條件 -->
      <div class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/10">
        <button
          v-for="opt in ENTRY_TYPE_FILTER_OPTIONS"
          :key="opt.key"
          type="button"
          :aria-pressed="selectedEntryTypeFilters.includes(opt.key)"
          class="touch-hit-expand inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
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
          v-if="selectedMemberFilter !== 'all'"
          class="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300"
        >
          {{ selectedMemberName }}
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
