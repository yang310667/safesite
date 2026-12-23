<template>
  <div>
    <div class="row items-center justify-between q-mb-xs">
      <div class="text-caption text-weight-medium text-grey-8">
        {{ label }}
        <span class="text-grey-6">（儲存於 IndexedDB，不佔用 LocalStorage 容量）</span>
      </div>
      <q-btn
        v-if="!readonly"
        flat
        dense
        size="sm"
        color="primary"
        icon="add_a_photo"
        label="上傳照片"
        :loading="uploading"
        @click="triggerFileInput"
      />
      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        multiple
        style="display: none"
        @change="onFileSelected"
      />
    </div>

    <div v-if="mediaItems.length > 0" class="row q-gutter-sm">
      <div
        v-for="item in mediaItems"
        :key="item.id"
        class="ss-thumb-box relative-position"
      >
        <img
          :src="item.dataUrl"
          :alt="item.fileName"
          class="ss-thumb-img cursor-pointer"
          @click="previewItem = item"
        />
        <q-btn
          v-if="!readonly"
          round
          dense
          size="xs"
          color="negative"
          icon="close"
          class="absolute-top-right q-ma-xs"
          @click.stop="removePhoto(item.id)"
        />
      </div>
    </div>
    <div v-else class="ss-photo-empty text-caption text-grey-6">
      尚無上傳照片
    </div>

    <q-dialog v-model="previewOpen">
      <q-card style="min-width: 360px; max-width: 90vw">
        <q-card-section class="row items-center justify-between q-py-sm">
          <div class="text-subtitle2">{{ previewItem?.fileName }}</div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section class="q-pa-md text-center">
          <img
            v-if="previewItem"
            :src="previewItem.dataUrl"
            :alt="previewItem.fileName"
            style="max-width: 100%; max-height: 70vh; border-radius: 6px"
          />
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { mediaRepository, type StoredMedia } from '@/repositories/mediaRepository';

const props = defineProps<{
  modelValue: string[];
  label: string;
  readonly?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', ids: string[]): void;
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const mediaItems = ref<StoredMedia[]>([]);
const uploading = ref(false);
const previewItem = ref<StoredMedia | null>(null);

const previewOpen = computed({
  get: () => previewItem.value !== null,
  set: (v: boolean) => {
    if (!v) previewItem.value = null;
  },
});

async function loadMedia(ids: string[]) {
  if (!ids || ids.length === 0) {
    mediaItems.value = [];
    return;
  }
  mediaItems.value = await mediaRepository.getMany(ids);
}

watch(
  () => props.modelValue,
  (ids) => {
    void loadMedia(ids);
  },
  { immediate: true, deep: true }
);

function triggerFileInput() {
  fileInput.value?.click();
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.files || input.files.length === 0) return;
  uploading.value = true;
  try {
    const newIds: string[] = [];
    for (const file of Array.from(input.files)) {
      const saved = await mediaRepository.saveFile(file);
      newIds.push(saved.id);
    }
    emit('update:modelValue', [...props.modelValue, ...newIds]);
  } finally {
    uploading.value = false;
    input.value = '';
  }
}

async function removePhoto(id: string) {
  await mediaRepository.deleteMedia(id);
  emit(
    'update:modelValue',
    props.modelValue.filter((x) => x !== id)
  );
}
</script>

<style scoped>
.ss-thumb-box {
  width: 96px;
  height: 76px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
}
.ss-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ss-photo-empty {
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  padding: 12px;
  background: #f8fafc;
  text-align: center;
}
</style>
