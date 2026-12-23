<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ImagePlus, Palette } from 'lucide-vue-next'
import ProjectCard from '@/components/ProjectCard.vue'
import ProjectHeroCard from '@/components/ProjectHeroCard.vue'
import CoverImageCropModal from '@/components/shared/CoverImageCropModal.vue'
import { readImageFileAsDataUrl } from '@/platform/imageCompressor'
import { AVATAR_PALETTE } from '@/stores/ledgerStore'
import type { Project, ProjectMember } from '@/schemas/ledgerSchema'
import { computeDevicePreviewCardWidths } from '@/views/projectCardHelpers'

interface Props {
  project: Project
  projectName: string
  projectCurrency: string
  startDate: string
  endDate: string
  cardColor?: string
  cardCoverImage?: string
  totalExpense: number
  poolBalance: number
  preferPoolPayer: boolean
  defaultPayers: ProjectMember[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:cardColor', value: string | undefined): void
  (e: 'update:cardCoverImage', value: string | undefined): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()

const isCardColorPickerOpen = ref(false)
const cropModalOpen = ref(false)
const cropSourceDataUrl = ref('')

// 雙狀態並排預覽量測狀態（依目前裝置顯示比例縮放）
const previewRowRef = ref<HTMLElement | null>(null)
const homeInnerRef = ref<HTMLElement | null>(null)
const heroInnerRef = ref<HTMLElement | null>(null)

const viewportWidth = ref(
  typeof window !== 'undefined' ? window.innerWidth : 390,
)
const previewRowWidth = ref(560)
const homeInnerHeight = ref(240)
const heroInnerHeight = ref(200)

const PREVIEW_GAP = 12

const deviceWidths = computed(() =>
  computeDevicePreviewCardWidths(viewportWidth.value),
)

const previewScale = computed(() => {
  const available = Math.max(180, previewRowWidth.value - PREVIEW_GAP)
  const totalReal =
    deviceWidths.value.homeCardWidth + deviceWidths.value.projectHeroWidth
  if (totalReal <= 0) return 0.5
  return Math.min(1, available / totalReal)
})

const homeBoxStyle = computed(() => ({
  width: `${Math.round(deviceWidths.value.homeCardWidth * previewScale.value)}px`,
  height: `${Math.ceil(homeInnerHeight.value * previewScale.value)}px`,
}))

const heroBoxStyle = computed(() => ({
  width: `${Math.round(deviceWidths.value.projectHeroWidth * previewScale.value)}px`,
  height: `${Math.ceil(heroInnerHeight.value * previewScale.value)}px`,
}))

const homeInnerStyle = computed(() => ({
  width: `${deviceWidths.value.homeCardWidth}px`,
  transform: `scale(${previewScale.value})`,
  transformOrigin: 'top left',
}))

const heroInnerStyle = computed(() => ({
  width: `${deviceWidths.value.projectHeroWidth}px`,
  transform: `scale(${previewScale.value})`,
  transformOrigin: 'top left',
}))

let resizeObserver: ResizeObserver | null = null

function handleWindowResize() {
  if (typeof window !== 'undefined') {
    viewportWidth.value = window.innerWidth
  }
}

function measureAll() {
  if (previewRowRef.value) {
    const w = previewRowRef.value.getBoundingClientRect().width
    if (w > 0) previewRowWidth.value = w
  }
  if (homeInnerRef.value) {
    const h = homeInnerRef.value.offsetHeight
    if (h > 0) homeInnerHeight.value = h
  }
  if (heroInnerRef.value) {
    const h = heroInnerRef.value.offsetHeight
    if (h > 0) heroInnerHeight.value = h
  }
}

onMounted(() => {
  handleWindowResize()
  window.addEventListener('resize', handleWindowResize)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => measureAll())
    if (previewRowRef.value) resizeObserver.observe(previewRowRef.value)
    if (homeInnerRef.value) resizeObserver.observe(homeInnerRef.value)
    if (heroInnerRef.value) resizeObserver.observe(heroInnerRef.value)
  }
  measureAll()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleWindowResize)
  resizeObserver?.disconnect()
  resizeObserver = null
})

watch(
  () => [
    props.projectName,
    props.projectCurrency,
    props.startDate,
    props.endDate,
    props.cardColor,
    props.cardCoverImage,
    viewportWidth.value,
  ],
  () => {
    requestAnimationFrame(() => measureAll())
  },
)

async function handleProjectCoverSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    cropSourceDataUrl.value = await readImageFileAsDataUrl(file)
    cropModalOpen.value = true
  } catch {
    emit('toast', t('photo.uploadError'))
  } finally {
    input.value = ''
  }
}

function handleCropConfirm(croppedDataUrl: string) {
  emit('update:cardCoverImage', croppedDataUrl)
  cropModalOpen.value = false
  cropSourceDataUrl.value = ''
}

function handleCropCancel() {
  cropModalOpen.value = false
  cropSourceDataUrl.value = ''
}

function handleResetBg() {
  emit('update:cardColor', undefined)
  emit('update:cardCoverImage', undefined)
  isCardColorPickerOpen.value = false
}

function handleSelectColor(color: string) {
  emit('update:cardColor', color)
  emit('update:cardCoverImage', undefined)
}

function handleCustomColorInput(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.value) return
  handleSelectColor(input.value)
}
</script>

<template>
  <div class="space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <label class="text-xs font-bold text-slate-700 dark:text-slate-200">
        {{ t('project.cardBgLabel') }}
      </label>
      <button
        v-if="cardColor || cardCoverImage"
        type="button"
        class="text-[11px] font-semibold text-slate-400 transition hover:text-rose-500"
        @click="handleResetBg"
      >
        {{ t('project.cardBgReset') }}
      </button>
    </div>

    <!-- 雙狀態依目前裝置顯示比例並排預覽：左側首頁小卡 ＋ 右側專案內頁主卡 -->
    <div
      class="rounded-2xl border border-slate-200/80 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <div
        ref="previewRowRef"
        class="flex items-start justify-center"
        :style="{ gap: `${PREVIEW_GAP}px` }"
      >
        <!-- 左：首頁小卡狀態 -->
        <div class="flex shrink-0 flex-col items-start gap-1.5">
          <span
            class="inline-flex items-center rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
          >
            {{ t('project.previewHomeCardLabel') }}
          </span>
          <div class="relative overflow-hidden" :style="homeBoxStyle">
            <div ref="homeInnerRef" :style="homeInnerStyle">
              <ProjectCard
                :project="project"
                :total-expense="totalExpense"
                :pool-balance="poolBalance"
                :override-name="projectName"
                :override-currency="projectCurrency"
                :override-start-date="startDate"
                :override-end-date="endDate"
                :override-card-color="cardColor"
                :override-card-cover-image="cardCoverImage"
                use-appearance-overrides
                preview
              />
            </div>
          </div>
        </div>

        <!-- 右：專案內狀態 -->
        <div class="flex shrink-0 flex-col items-start gap-1.5">
          <span
            class="inline-flex items-center rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
          >
            {{ t('project.previewProjectViewLabel') }}
          </span>
          <div class="relative overflow-hidden" :style="heroBoxStyle">
            <div ref="heroInnerRef" :style="heroInnerStyle">
              <ProjectHeroCard
                :project="project"
                :total-expense="totalExpense"
                :pool-balance="poolBalance"
                :prefer-pool-payer="preferPoolPayer"
                :default-payers="defaultPayers"
                :override-name="projectName"
                :override-currency="projectCurrency"
                :override-start-date="startDate"
                :override-end-date="endDate"
                :override-card-color="cardColor"
                :override-card-cover-image="cardCoverImage"
                use-appearance-overrides
                preview
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 膠囊按鈕列：選色膠囊 ＋ 上傳封面照膠囊（上傳後開啟縮放裁切視窗） -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition"
        :class="
          isCardColorPickerOpen
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
        "
        @click="isCardColorPickerOpen = !isCardColorPickerOpen"
      >
        <span
          class="h-3 w-3 rounded-full ring-1 ring-black/15"
          :style="{ backgroundColor: cardColor || AVATAR_PALETTE[0] }"
        />
        <span>{{ t('project.cardBgPickColor') }}</span>
        <ChevronDown
          class="h-3 w-3 transition-transform"
          :class="isCardColorPickerOpen ? 'rotate-180' : ''"
        />
      </button>

      <label
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        <ImagePlus class="h-3.5 w-3.5" />
        <span>{{ t('project.cardBgUploadPhoto') }}</span>
        <input
          type="file"
          accept="image/*"
          class="hidden"
          @change="handleProjectCoverSelect"
        />
      </label>
    </div>

    <!-- 點擊「選色」膠囊後展開之色票與自訂調色盤（與設定→分類選色方式一致） -->
    <div
      v-if="isCardColorPickerOpen"
      class="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70"
    >
      <button
        v-for="color in AVATAR_PALETTE"
        :key="color"
        type="button"
        class="h-6 w-6 rounded-full transition"
        :style="{ backgroundColor: color }"
        :class="
          !cardCoverImage && cardColor?.toLowerCase() === color.toLowerCase()
            ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
            : 'opacity-80 hover:opacity-100'
        "
        @click="handleSelectColor(color)"
      />
      <label
        class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
      >
        <Palette class="h-3 w-3" />
        <span>{{ t('settings.customColorPicker') }}</span>
        <input
          :value="cardColor || AVATAR_PALETTE[0]"
          type="color"
          class="sr-only"
          @input="handleCustomColorInput"
        />
      </label>
    </div>

    <!-- 封面圖片縮放裁切彈窗 -->
    <CoverImageCropModal
      :open="cropModalOpen"
      :image-src="cropSourceDataUrl"
      @cancel="handleCropCancel"
      @confirm="handleCropConfirm"
    />
  </div>
</template>
