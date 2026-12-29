<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="worker" style="width: 420px; max-width: 94vw">
      <q-card-section class="bg-teal-9 text-white row items-center justify-between q-py-sm">
        <div class="row items-center q-gutter-xs">
          <q-icon name="qr_code_2" size="20px" />
          <span class="text-subtitle2 text-weight-bold">SafeSite 人員識別證預覽（可掃描 QR）</span>
        </div>
        <q-btn flat round dense icon="close" color="white" v-close-popup />
      </q-card-section>

      <q-card-section class="q-pa-md">
        <!-- Simplified Personnel ID Badge Preview -->
        <div class="ss-id-badge q-pa-md rounded-borders">
          <div class="row items-center justify-between q-mb-sm">
            <div>
              <div class="text-caption text-teal-9 text-weight-bold">SAFESITE 示範人員識別證</div>
              <div class="text-h6 text-weight-bold text-grey-9">{{ worker.name }}</div>
            </div>
            <q-badge color="teal-8" label="DEMO v1" />
          </div>

          <div class="text-caption text-grey-8 q-mb-xs">
            <b>人員編號：</b><span class="ss-mono">{{ worker.workerCode }}</span>
          </div>
          <div class="text-caption text-grey-8 q-mb-xs">
            <b>所屬承攬商：</b>{{ worker.contractorName }}
          </div>
          <div class="text-caption text-grey-8 q-mb-sm">
            <b>工種／工區：</b>{{ worker.trade }} · {{ worker.assignedZoneName }}
          </div>

          <div class="flex flex-center q-my-sm bg-white q-pa-sm rounded-borders" style="border: 1px solid #cbd5e1">
            <img
              v-if="qrDataUrl"
              :src="qrDataUrl"
              :alt="qrPayload"
              style="width: 210px; height: 210px; image-rendering: pixelated"
            />
            <q-spinner v-else color="primary" size="36px" />
          </div>

          <div class="text-center ss-mono text-caption text-weight-bold text-grey-9">
            {{ qrPayload }}
          </div>
          <div class="text-center text-caption text-grey-6 q-mt-xs">
            此 QR 僅用於人員識別（不含個資與證照），資格由後端即時查詢。
          </div>
        </div>
      </q-card-section>

      <q-separator />
      <q-card-actions align="between" class="q-px-md q-py-sm">
        <q-btn flat color="grey-7" label="關閉" v-close-popup />
        <div class="row q-gutter-xs">
          <q-btn
            outline
            color="primary"
            icon="download"
            label="下載 QR 圖片"
            :disable="!qrDataUrl"
            @click="downloadQrOnly"
          />
          <q-btn
            unelevated
            color="teal-8"
            icon="badge"
            label="下載識別證"
            :disable="!qrDataUrl"
            @click="downloadBadgePng"
          />
        </div>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import QRCode from 'qrcode';
import type { LiveWorkerItem } from '@/services/contractorWorkerApiService';

const props = defineProps<{
  modelValue: boolean;
  worker: LiveWorkerItem | null;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>();
const qrDataUrl = ref('');

const qrPayload = computed(() => {
  if (!props.worker) return '';
  return props.worker.qrPayload || `SAFESITE:v1:DEMO:${props.worker.id}`;
});

watch(
  [() => props.modelValue, qrPayload],
  async ([open, payload]) => {
    if (!open || !payload) return;
    qrDataUrl.value = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  },
  { immediate: true }
);

function triggerDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function downloadQrOnly() {
  if (!qrDataUrl.value || !props.worker) return;
  triggerDownload(qrDataUrl.value, `SafeSite_QR_${props.worker.workerCode}.png`);
}

async function downloadBadgePng() {
  if (!qrDataUrl.value || !props.worker) return;
  const w = props.worker;
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header band
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, canvas.width, 92);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('SafeSite 智慧工地示範識別證', 28, 44);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#CCFBF1';
  ctx.fillText('DEMO IDENTIFIER ONLY · 資格以伺服器即時查詢為準', 28, 72);

  // Worker info
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(w.name, 28, 146);

  ctx.fillStyle = '#334155';
  ctx.font = '18px monospace';
  ctx.fillText(`人員編號：${w.workerCode}`, 28, 180);
  ctx.font = '18px sans-serif';
  ctx.fillText(`承攬商：${w.contractorName}`, 28, 212);
  ctx.fillText(`工種／工區：${w.trade} · ${w.assignedZoneName}`, 28, 244);

  // QR Image
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = qrDataUrl.value;
  });
  ctx.drawImage(img, 100, 274, 320, 320);

  // Payload footer
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(qrPayload.value, canvas.width / 2, 622);
  ctx.fillStyle = '#64748B';
  ctx.font = '13px sans-serif';
  ctx.fillText('僅供行動 APP 掃描識別，不含個資與證照，不代表實際門禁授權', canvas.width / 2, 650);

  triggerDownload(canvas.toDataURL('image/png'), `SafeSite_Badge_${w.workerCode}.png`);
}
</script>

<style scoped>
.ss-id-badge {
  background: linear-gradient(180deg, #f0fdfa 0%, #ffffff 35%);
  border: 1.5px solid #99f6e4;
}
</style>
