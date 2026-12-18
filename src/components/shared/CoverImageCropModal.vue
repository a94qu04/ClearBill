<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next'
import { useModalLayer } from '@/composables/useModalLayer'
import { cropImageElementToCoverDataUrl } from '@/platform/imageCompressor'

interface Props {
  open: boolean
  imageSrc: string
  aspectRatio?: number
  outputWidth?: number
  outputHeight?: number
}

const props = withDefaults(defineProps<Props>(), {
  aspectRatio: 16 / 9,
  outputWidth: 800,
  outputHeight: 450,
})

const emit = defineEmits<{
  (e: 'cancel'): void
  (e: 'confirm', croppedDataUrl: string): void
}>()

const { t } = useI18n()
const dialogRef = ref<HTMLElement | null>(null)
const frameRef = ref<HTMLElement | null>(null)
const imgRef = ref<HTMLImageElement | null>(null)

useModalLayer(
  () => props.open,
  () => emit('cancel'),
  dialogRef,
)

const MIN_ZOOM = 1
const MAX_ZOOM = 3

const frameWidth = ref(320)
const frameHeight = ref(180)
const naturalWidth = ref(0)
const naturalHeight = ref(0)
const zoom = ref(1)
const offsetX = ref(0)
const offsetY = ref(0)
const isDragging = ref(false)
const imageReady = ref(false)

// 追蹤多指觸控（單指拖曳 / 雙指縮放）
const activePointers = new Map<number, { x: number; y: number }>()
let dragStartX = 0
let dragStartY = 0
let dragStartOffsetX = 0
let dragStartOffsetY = 0
let pinchStartDist = 0
let pinchStartZoom = 1

let resizeObserver: ResizeObserver | null = null

function updateFrameSize() {
  const el = frameRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    frameWidth.value = rect.width
    frameHeight.value = rect.height
    clampOffsets()
  }
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => updateFrameSize())
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  activePointers.clear()
})

watch(frameRef, (el, prev) => {
  if (prev && resizeObserver) resizeObserver.unobserve(prev)
  if (el && resizeObserver) {
    resizeObserver.observe(el)
    updateFrameSize()
  }
})

watch(
  () => [props.open, props.imageSrc] as const,
  ([isOpen]) => {
    if (isOpen) {
      zoom.value = 1
      offsetX.value = 0
      offsetY.value = 0
      imageReady.value = false
      activePointers.clear()
      isDragging.value = false
    }
  },
)

/** 剛好填滿裁切框的基礎倍率 */
const baseScale = computed(() => {
  if (naturalWidth.value <= 0 || naturalHeight.value <= 0) return 1
  return Math.max(
    frameWidth.value / naturalWidth.value,
    frameHeight.value / naturalHeight.value,
  )
})

const effectiveScale = computed(() => baseScale.value * zoom.value)

function clampOffsets(nextX = offsetX.value, nextY = offsetY.value) {
  if (naturalWidth.value <= 0 || naturalHeight.value <= 0) {
    offsetX.value = 0
    offsetY.value = 0
    return
  }
  const scaledW = naturalWidth.value * effectiveScale.value
  const scaledH = naturalHeight.value * effectiveScale.value
  const maxX = Math.max(0, (scaledW - frameWidth.value) / 2)
  const maxY = Math.max(0, (scaledH - frameHeight.value) / 2)
  offsetX.value = Math.min(maxX, Math.max(-maxX, nextX))
  offsetY.value = Math.min(maxY, Math.max(-maxY, nextY))
}

function setZoomClamped(nextZoom: number) {
  const prevZoom = zoom.value
  const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
  const ratio = prevZoom > 0 ? clamped / prevZoom : 1
  zoom.value = clamped
  clampOffsets(offsetX.value * ratio, offsetY.value * ratio)
}

function handleImageLoad(event: Event) {
  const img = event.target as HTMLImageElement
  naturalWidth.value = img.naturalWidth
  naturalHeight.value = img.naturalHeight
  imageReady.value = true
  updateFrameSize()
  zoom.value = 1
  offsetX.value = 0
  offsetY.value = 0
}

function getPointerDistance(): number {
  const pts = Array.from(activePointers.values())
  if (pts.length < 2) return 0
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
}

function onPointerDown(event: PointerEvent) {
  if (!imageReady.value) return
  const target = event.currentTarget as HTMLElement | null
  target?.setPointerCapture?.(event.pointerId)
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

  if (activePointers.size === 1) {
    isDragging.value = true
    dragStartX = event.clientX
    dragStartY = event.clientY
    dragStartOffsetX = offsetX.value
    dragStartOffsetY = offsetY.value
  } else if (activePointers.size === 2) {
    isDragging.value = false
    pinchStartDist = getPointerDistance()
    pinchStartZoom = zoom.value
  }
}

function onPointerMove(event: PointerEvent) {
  if (!activePointers.has(event.pointerId)) return
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

  if (activePointers.size === 2 && pinchStartDist > 0) {
    const dist = getPointerDistance()
    if (dist > 0) {
      setZoomClamped(pinchStartZoom * (dist / pinchStartDist))
    }
    return
  }

  if (activePointers.size === 1 && isDragging.value) {
    const dx = event.clientX - dragStartX
    const dy = event.clientY - dragStartY
    clampOffsets(dragStartOffsetX + dx, dragStartOffsetY + dy)
  }
}

function onPointerUpOrCancel(event: PointerEvent) {
  activePointers.delete(event.pointerId)
  if (activePointers.size === 1) {
    const remaining = Array.from(activePointers.values())[0]
    isDragging.value = true
    dragStartX = remaining.x
    dragStartY = remaining.y
    dragStartOffsetX = offsetX.value
    dragStartOffsetY = offsetY.value
  } else {
    isDragging.value = false
    pinchStartDist = 0
  }
}

function onWheelZoom(event: WheelEvent) {
  if (!imageReady.value) return
  const delta = event.deltaY < 0 ? 0.12 : -0.12
  setZoomClamped(zoom.value + delta)
}

function handleZoomSlider(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) {
    setZoomClamped(value)
  }
}

function handleReset() {
  zoom.value = 1
  offsetX.value = 0
  offsetY.value = 0
}

function handleConfirmCrop() {
  const img = imgRef.value
  if (!img || !imageReady.value || naturalWidth.value <= 0 || naturalHeight.value <= 0) {
    return
  }
  const scale = effectiveScale.value
  const sw = frameWidth.value / scale
  const sh = frameHeight.value / scale
  const centerX = naturalWidth.value / 2 - offsetX.value / scale
  const centerY = naturalHeight.value / 2 - offsetY.value / scale
  const sx = centerX - sw / 2
  const sy = centerY - sh / 2

  const dataUrl = cropImageElementToCoverDataUrl(
    img,
    { sx, sy, sw, sh },
    props.outputWidth,
    props.outputHeight,
    0.78,
  )
  emit('confirm', dataUrl)
}

const imageTransformStyle = computed(() => {
  if (!imageReady.value) return { opacity: '0' }
  return {
    width: `${naturalWidth.value * effectiveScale.value}px`,
    height: `${naturalHeight.value * effectiveScale.value}px`,
    transform: `translate(-50%, -50%) translate(${offsetX.value}px, ${offsetY.value}px)`,
    opacity: '1',
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open && imageSrc"
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-label="t('project.coverCropTitle')"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        @click.self="emit('cancel')"
      >
        <div
          class="flex w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#1C1C1E]"
        >
          <!-- 標題列 -->
          <div
            class="flex items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800"
          >
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">
                {{ t('project.coverCropTitle') }}
              </h3>
              <p class="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <Move class="h-3 w-3 shrink-0" />
                <span>{{ t('project.coverCropHint') }}</span>
              </p>
            </div>
            <button
              type="button"
              :aria-label="t('settings.close')"
              class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              @click="emit('cancel')"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <!-- 裁切預覽畫布 -->
          <div class="bg-slate-950 p-4 sm:p-5">
            <div
              ref="frameRef"
              class="relative mx-auto w-full select-none overflow-hidden rounded-2xl bg-slate-900 ring-2 ring-emerald-400/70 touch-none"
              :class="isDragging ? 'cursor-grabbing' : 'cursor-grab'"
              :style="{ aspectRatio: String(aspectRatio) }"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
              @pointerup="onPointerUpOrCancel"
              @pointercancel="onPointerUpOrCancel"
              @wheel.prevent="onWheelZoom"
            >
              <img
                ref="imgRef"
                :src="imageSrc"
                alt=""
                draggable="false"
                class="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                :style="imageTransformStyle"
                @load="handleImageLoad"
              />
              <!-- 三分構圖輔助格線 -->
              <div
                class="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35"
              >
                <div class="border-b border-r border-white/40" />
                <div class="border-b border-r border-white/40" />
                <div class="border-b border-white/40" />
                <div class="border-b border-r border-white/40" />
                <div class="border-b border-r border-white/40" />
                <div class="border-b border-white/40" />
                <div class="border-r border-white/40" />
                <div class="border-r border-white/40" />
                <div />
              </div>
            </div>
          </div>

          <!-- 縮放控制列 -->
          <div class="space-y-3 px-5 py-4">
            <div class="flex items-center gap-2.5">
              <button
                type="button"
                :aria-label="t('photo.zoomOut')"
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300"
                :disabled="zoom <= MIN_ZOOM"
                @click="setZoomClamped(zoom - 0.15)"
              >
                <ZoomOut class="h-4 w-4" />
              </button>
              <input
                type="range"
                :min="MIN_ZOOM"
                :max="MAX_ZOOM"
                step="0.02"
                :value="zoom"
                class="h-1.5 flex-1 cursor-pointer accent-emerald-500"
                @input="handleZoomSlider"
              />
              <button
                type="button"
                :aria-label="t('photo.zoomIn')"
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300"
                :disabled="zoom >= MAX_ZOOM"
                @click="setZoomClamped(zoom + 0.15)"
              >
                <ZoomIn class="h-4 w-4" />
              </button>
              <span class="w-10 text-right text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                {{ Math.round(zoom * 100) }}%
              </span>
            </div>

            <div class="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                @click="handleReset"
              >
                <RotateCcw class="h-3.5 w-3.5" />
                <span>{{ t('project.coverCropReset') }}</span>
              </button>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  @click="emit('cancel')"
                >
                  {{ t('profile.cancelChangesButton') }}
                </button>
                <button
                  type="button"
                  :disabled="!imageReady"
                  class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
                  @click="handleConfirmCrop"
                >
                  <Check class="h-3.5 w-3.5" />
                  <span>{{ t('project.coverCropApply') }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
