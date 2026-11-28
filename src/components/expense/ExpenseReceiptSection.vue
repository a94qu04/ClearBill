<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Camera, X } from 'lucide-vue-next'

defineProps<{
  images: string[]
}>()

const emit = defineEmits<{
  (e: 'filesSelected', event: Event): void
  (e: 'remove', index: number): void
  (e: 'preview', payload: { photos: string[]; index: number }): void
}>()

const { t } = useI18n()
</script>

<template>
  <div class="space-y-2 rounded-2xl bg-white p-3 shadow-sm dark:bg-[#1C1C1E]">
    <div class="flex items-center justify-between">
      <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {{ t('photo.title') }}
      </span>
      <label
        v-if="images.length < 3"
        class="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
      >
        <Camera class="h-3.5 w-3.5" />
        <span>{{ t('photo.addButton') }}</span>
        <input
          type="file"
          accept="image/*"
          multiple
          class="hidden"
          @change="emit('filesSelected', $event)"
        />
      </label>
    </div>
    <div v-if="images.length > 0" class="flex gap-2">
      <div
        v-for="(img, idx) in images"
        :key="idx"
        class="relative h-16 w-16 overflow-hidden rounded-xl bg-slate-100 dark:bg-[#2C2C2E]"
      >
        <img
          :src="img"
          alt="receipt preview"
          class="h-full w-full cursor-pointer object-cover"
          @click="emit('preview', { photos: images, index: idx })"
        />
        <button
          type="button"
          :aria-label="t('photo.remove')"
          class="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-white"
          @click="emit('remove', idx)"
        >
          <X class="h-3 w-3" />
        </button>
      </div>
    </div>
  </div>
</template>
