<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-vue-next'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import BaseInput from '@/components/ui/BaseInput.vue'

export interface CategoryOption {
  key: string
  label: string
  color: string
  icon?: string
}

defineProps<{
  modelValue: string
  categories: CategoryOption[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', key: string): void
  (e: 'addCategory', name: string): void
}>()

const { t } = useI18n()

const categoryScrollRef = ref<HTMLElement | null>(null)
const isDraggingCategoryBar = ref(false)
const canScrollCatLeft = ref(false)
const canScrollCatRight = ref(false)
const inlineNewCategoryOpen = ref(false)
const inlineNewCategoryName = ref('')

let catDragStartX = 0
let catDragStartScrollLeft = 0
let catDragMoved = false
let catSuppressNextClick = false

function updateScrollButtons() {
  const el = categoryScrollRef.value
  if (!el) {
    canScrollCatLeft.value = false
    canScrollCatRight.value = false
    return
  }
  canScrollCatLeft.value = el.scrollLeft > 4
  canScrollCatRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
}

function resetInlineInput() {
  inlineNewCategoryOpen.value = false
  inlineNewCategoryName.value = ''
}

function handleCategoryPointerDown(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || event.button !== 0) return
  const el = categoryScrollRef.value
  if (!el) return
  isDraggingCategoryBar.value = true
  catDragStartX = event.clientX
  catDragStartScrollLeft = el.scrollLeft
  catDragMoved = false
  catSuppressNextClick = false
}

function handleCategoryPointerMove(event: PointerEvent) {
  if (!isDraggingCategoryBar.value) return
  const el = categoryScrollRef.value
  if (!el) return
  const dx = event.clientX - catDragStartX
  if (Math.abs(dx) > 5) {
    catDragMoved = true
    catSuppressNextClick = true
  }
  if (catDragMoved) {
    el.scrollLeft = catDragStartScrollLeft - dx
    updateScrollButtons()
  }
}

function handleCategoryPointerUp() {
  isDraggingCategoryBar.value = false
  catDragMoved = false
}

function handleCategoryClickCapture(event: MouseEvent) {
  if (catSuppressNextClick) {
    catSuppressNextClick = false
    event.preventDefault()
    event.stopPropagation()
  }
}

function handleCategoryWheel(event: WheelEvent) {
  const el = categoryScrollRef.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  // 僅支援左右橫向滑動，不將垂直滾動轉為分類滑動
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && event.deltaX !== 0) {
    event.preventDefault()
    el.scrollLeft += event.deltaX
    updateScrollButtons()
  }
}

function scrollCategoryBar(direction: 'left' | 'right') {
  const el = categoryScrollRef.value
  if (!el) return
  el.scrollBy({
    left: direction === 'right' ? 180 : -180,
    behavior: 'smooth',
  })
}

function confirmInlineAddCategory() {
  const trimmed = inlineNewCategoryName.value.trim()
  if (!trimmed) return
  emit('addCategory', trimmed)
  inlineNewCategoryName.value = ''
  inlineNewCategoryOpen.value = false
}

defineExpose({
  updateScrollButtons,
  resetInlineInput,
})
</script>

<template>
  <div class="space-y-2 px-3.5 py-1.5">
    <div class="relative flex items-center gap-1">
      <button
        v-if="canScrollCatLeft"
        type="button"
        :aria-label="t('photo.prev')"
        class="hidden h-8 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:bg-[var(--surface-elevated)] dark:text-slate-300 sm:inline-flex"
        @click="scrollCategoryBar('left')"
      >
        <ChevronLeft class="h-3.5 w-3.5" />
      </button>

      <div
        ref="categoryScrollRef"
        class="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x py-1.5 select-none"
        :class="isDraggingCategoryBar ? 'cursor-grabbing' : 'cursor-grab'"
        @pointerdown="handleCategoryPointerDown"
        @pointermove="handleCategoryPointerMove"
        @pointerup="handleCategoryPointerUp"
        @pointerleave="handleCategoryPointerUp"
        @pointercancel="handleCategoryPointerUp"
        @click.capture="handleCategoryClickCapture"
        @wheel="handleCategoryWheel"
        @scroll="updateScrollButtons"
      >
        <button
          v-for="cat in categories"
          :key="cat.key"
          type="button"
          :aria-pressed="modelValue === cat.key"
          class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          :style="
            modelValue === cat.key
              ? { backgroundColor: cat.color }
              : undefined
          "
          :class="
            modelValue === cat.key
              ? 'text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
          "
          @click="emit('update:modelValue', cat.key)"
        >
          <CategoryIconBadge
            v-if="modelValue === cat.key"
            :icon="cat.icon"
            :category-key="cat.key"
            size="xs"
            plain
          />
          <CategoryIconBadge
            v-else
            :icon="cat.icon"
            :category-key="cat.key"
            :color="cat.color"
            size="xs"
          />
          <span>{{ cat.label }}</span>
        </button>
        <button
          type="button"
          class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-500 transition-colors hover:border-emerald-500 hover:text-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:border-slate-600 dark:text-slate-300"
          @click="inlineNewCategoryOpen = !inlineNewCategoryOpen"
        >
          <Plus class="h-3.5 w-3.5" />
          <span>{{ t('search.addCategoryInline') }}</span>
        </button>
      </div>

      <button
        v-if="canScrollCatRight"
        type="button"
        :aria-label="t('photo.next')"
        class="hidden h-8 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:bg-[var(--surface-elevated)] dark:text-slate-300 sm:inline-flex"
        @click="scrollCategoryBar('right')"
      >
        <ChevronRight class="h-3.5 w-3.5" />
      </button>
    </div>

    <div v-if="inlineNewCategoryOpen" class="flex items-center gap-1.5">
      <BaseInput
        v-model="inlineNewCategoryName"
        size="sm"
        :maxlength="24"
        :placeholder="t('search.newCategoryPlaceholder')"
        class="min-w-0 flex-1"
        @keydown.enter.prevent.stop="confirmInlineAddCategory"
      />
      <BaseButton
        variant="primary"
        size="sm"
        @click="confirmInlineAddCategory"
      >
        {{ t('settings.add') }}
      </BaseButton>
    </div>
  </div>
</template>
