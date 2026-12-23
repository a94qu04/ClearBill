<script setup lang="ts">
import EntryTypeStyleSection from '@/components/settings/EntryTypeStyleSection.vue'
import CategoryListSection from '@/components/settings/CategoryListSection.vue'

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()
</script>

<template>
  <div class="space-y-4">
    <EntryTypeStyleSection @toast="(msg) => emit('toast', msg)" />
    <CategoryListSection @toast="(msg) => emit('toast', msg)" />
  </div>
</template>
