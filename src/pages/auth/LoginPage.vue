<template>
  <div class="ss-login-page row items-center justify-center q-pa-md">
    <div class="ss-login-shell">
      <div class="ss-login-card q-pa-lg">
        <!-- Brand Header -->
        <div class="row items-center justify-between q-mb-md">
          <div class="row items-center no-wrap">
            <div class="ss-login-logo row items-center justify-center">
              <q-icon name="shield" size="24px" color="white" />
            </div>
            <div class="q-ml-sm">
              <div class="text-h6 text-weight-bold text-grey-10" style="line-height: 1.15">
                SafeSite
              </div>
              <div class="text-caption text-grey-7">智慧工安管理平台</div>
            </div>
          </div>
          <q-badge
            :color="loginMode === 'demo' ? 'teal-8' : 'blue-grey-8'"
            :label="loginMode === 'demo' ? '示範體驗模式' : '正式帳號驗證'"
          />
        </div>

        <!-- Mode Switch: Demo (Default) vs Formal Login -->
        <q-btn-toggle
          v-model="loginMode"
          spread
          no-caps
          unelevated
          toggle-color="primary"
          color="grey-2"
          text-color="grey-8"
          class="q-mb-md"
          :options="[
            { label: '示範登入（一鍵進入）', value: 'demo' },
            { label: '正式登入', value: 'formal' },
          ]"
          @update:model-value="onModeChange"
        />

        <!-- 3 Region Selection Cards: NORTH / CENTRAL / SOUTH -->
        <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">
          {{ loginMode === 'demo' ? '選擇示範區域（自動帶入該區示範帳密）' : '選擇登入區域' }}
        </div>
        <div class="row q-col-gutter-sm q-mb-md">
          <div v-for="reg in regions" :key="reg.id" class="col-4">
            <div
              class="ss-region-card q-pa-sm cursor-pointer"
              :class="{ 'ss-region-card--active': selectedRegion === reg.id }"
              @click="selectRegion(reg.id)"
            >
              <div class="row items-center justify-between no-wrap q-mb-xs">
                <span class="text-body2 text-weight-bold text-grey-10">{{ reg.name }}</span>
                <q-icon
                  :name="selectedRegion === reg.id ? 'check_circle' : 'radio_button_unchecked'"
                  size="16px"
                  :color="selectedRegion === reg.id ? 'primary' : 'grey-5'"
                />
              </div>
              <div class="text-caption text-grey-7 ss-region-site">
                {{ shortSiteName(reg.siteName) }}
              </div>
            </div>
          </div>
        </div>

        <!-- Credentials Form -->
        <q-form @submit.prevent="handleSubmit" class="q-gutter-sm">
          <q-input
            v-model="username"
            outlined
            dense
            label="帳號"
            autocomplete="username"
            :readonly="loginMode === 'demo'"
            :bg-color="loginMode === 'demo' ? 'teal-1' : 'white'"
            :rules="[(v) => Boolean(v && v.trim()) || '請輸入帳號']"
          >
            <template #prepend>
              <q-icon name="person" color="primary" size="18px" />
            </template>
          </q-input>

          <q-input
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            outlined
            dense
            label="密碼"
            autocomplete="current-password"
            :readonly="loginMode === 'demo'"
            :bg-color="loginMode === 'demo' ? 'teal-1' : 'white'"
            :rules="[(v) => Boolean(v) || '請輸入密碼']"
          >
            <template #prepend>
              <q-icon name="lock" color="primary" size="18px" />
            </template>
            <template #append>
              <q-icon
                :name="showPassword ? 'visibility_off' : 'visibility'"
                class="cursor-pointer text-grey-7"
                size="18px"
                @click="showPassword = !showPassword"
              />
            </template>
          </q-input>

          <q-banner v-if="errorMsg" dense rounded class="bg-red-1 text-negative text-caption q-mt-xs">
            <template #avatar>
              <q-icon name="error_outline" color="negative" size="18px" />
            </template>
            {{ errorMsg }}
          </q-banner>

          <q-btn
            type="submit"
            unelevated
            color="primary"
            class="full-width q-mt-sm ss-login-btn"
            :loading="submitting"
            :icon="loginMode === 'demo' ? 'login' : 'verified_user'"
            :label="loginMode === 'demo' ? '進入示範平台' : '登入平台'"
          />

          <div v-if="loginMode === 'formal'" class="text-right q-mt-xs">
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              label="持有管理員一次性重設代碼？點此設定新密碼"
              @click="resetModalOpen = true"
            />
          </div>
        </q-form>

        <!-- One-Time Password Reset Redemption Dialog -->
        <q-dialog v-model="resetModalOpen">
          <q-card style="width: 440px; max-width: 95vw">
            <q-card-section class="bg-grey-1 row items-center justify-between">
              <div class="text-subtitle1 text-weight-bold text-grey-9">使用一次性重設代碼設定新密碼</div>
              <q-btn flat round dense icon="close" v-close-popup />
            </q-card-section>
            <q-card-section class="q-gutter-sm">
              <q-input
                v-model="resetCodeInput"
                outlined
                dense
                label="管理員提供的一次性重設代碼 *"
                placeholder="SS-RST-..."
              />
              <q-input
                v-model="resetNewPwdInput"
                type="password"
                outlined
                dense
                label="設定新密碼（至少 8 碼）*"
              />
              <q-banner v-if="resetModalMsg" dense rounded :class="resetModalOk ? 'bg-green-1 text-positive' : 'bg-red-1 text-negative'">
                {{ resetModalMsg }}
              </q-banner>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn flat color="grey-7" label="關閉" v-close-popup />
              <q-btn
                unelevated
                color="primary"
                label="確認設定新密碼"
                :loading="resetSubmitting"
                @click="submitOneTimePasswordRedeem"
              />
            </q-card-actions>
          </q-card>
        </q-dialog>

        <!-- Compact Security Footer -->
        <div class="row items-center justify-between text-caption text-grey-6 q-mt-md q-pt-sm ss-login-footer">
          <span>
            {{ loginMode === 'demo' ? '示範帳號僅具隔離沙盒權限，非平台管理員' : '正式帳號由管理員統一配發，採 PBKDF2 雜湊驗證' }}
          </span>
          <span class="ss-mono">{{ selectedRegion }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  DEMO_REGION_CREDENTIALS,
  REGION_FALLBACK_LIST,
  type RegionCode,
  type RegionInfo,
} from '@/types/auth';
import { authApiService } from '@/services/authApiService';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const platform = usePlatformStore();
const riskStore = useRiskAssessmentStore();

const regions = ref<RegionInfo[]>(REGION_FALLBACK_LIST);
const loginMode = ref<'demo' | 'formal'>('demo');
const selectedRegion = ref<RegionCode>('NORTH');
const username = ref<string>(DEMO_REGION_CREDENTIALS.NORTH.username);
const password = ref<string>(DEMO_REGION_CREDENTIALS.NORTH.password);
const showPassword = ref(false);
const submitting = ref(false);
const errorMsg = ref<string | null>(null);

function shortSiteName(full: string): string {
  return full.replace(/\s*\([^)]+\)/, '').slice(0, 12);
}

function applyDemoCredentials(regionId: RegionCode) {
  const cred = DEMO_REGION_CREDENTIALS[regionId];
  username.value = cred.username;
  password.value = cred.password;
}

function selectRegion(regionId: RegionCode) {
  selectedRegion.value = regionId;
  errorMsg.value = null;
  if (loginMode.value === 'demo') {
    applyDemoCredentials(regionId);
  }
}

function onModeChange(mode: 'demo' | 'formal') {
  errorMsg.value = null;
  showPassword.value = false;
  if (mode === 'demo') {
    applyDemoCredentials(selectedRegion.value);
  } else {
    // Formal mode MUST NEVER auto-fill any credentials!
    username.value = '';
    password.value = '';
  }
}

async function handleSubmit() {
  errorMsg.value = null;
  if (!username.value.trim() || !password.value) {
    errorMsg.value = '請輸入帳號與密碼。';
    return;
  }
  submitting.value = true;
  try {
    await auth.loginWithCredentials({
      username: username.value.trim(),
      password: password.value,
      regionId: selectedRegion.value,
    });
    // Reload region-scoped business & risk datasets immediately after login
    await Promise.all([platform.hydrate(), riskStore.hydrate(true)]);

    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
      ? route.query.redirect
      : '/dashboard';
    await router.replace(redirect === '/login' ? '/dashboard' : redirect);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '登入失敗，請確認帳號、密碼與區域權限。';
  } finally {
    submitting.value = false;
  }
}

const resetModalOpen = ref(false);
const resetCodeInput = ref('');
const resetNewPwdInput = ref('');
const resetSubmitting = ref(false);
const resetModalMsg = ref<string | null>(null);
const resetModalOk = ref(false);

async function submitOneTimePasswordRedeem() {
  resetModalMsg.value = null;
  resetModalOk.value = false;
  if (!resetCodeInput.value.trim() || resetNewPwdInput.value.length < 8) {
    resetModalMsg.value = '請輸入一次性重設代碼與至少 8 碼之新密碼。';
    return;
  }
  resetSubmitting.value = true;
  try {
    const res = await authApiService.completePasswordReset({
      resetToken: resetCodeInput.value.trim(),
      newPassword: resetNewPwdInput.value,
    });
    resetModalOk.value = true;
    resetModalMsg.value = `帳號 ${res.username} 密碼設定完成，請使用新密碼登入。`;
    username.value = res.username;
    password.value = '';
    resetCodeInput.value = '';
    resetNewPwdInput.value = '';
  } catch (err) {
    resetModalMsg.value = err instanceof Error ? err.message : '重設密碼失敗，請確認代碼是否有效。';
  } finally {
    resetSubmitting.value = false;
  }
}

onMounted(async () => {
  try {
    const list = await authApiService.listRegions();
    if (list.length > 0) {
      regions.value = list;
    }
  } catch {
    // Use fallback 3-region list cleanly
  }
});
</script>

<style scoped>
.ss-login-page {
  min-height: 100vh;
  background-color: #0f1f38;
  overflow-x: hidden;
}
.ss-login-shell {
  width: 100%;
  max-width: 480px;
}
.ss-login-card {
  background: #ffffff;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 12px 32px rgba(2, 6, 23, 0.32);
}
.ss-login-logo {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background-color: #0f766e;
  flex-shrink: 0;
}
.ss-region-card {
  border: 1.5px solid #cbd5e1;
  border-radius: 8px;
  background: #f8fafc;
  transition: border-color 0.15s ease, background-color 0.15s ease;
  height: 100%;
}
.ss-region-card:hover {
  border-color: #0f766e;
}
.ss-region-card--active {
  border-color: #0f766e;
  background: #f0fdfa;
}
.ss-region-site {
  line-height: 1.25;
  font-size: 11px;
  word-break: break-word;
}
.ss-login-btn {
  height: 42px;
  font-weight: 600;
}
.ss-login-footer {
  border-top: 1px solid #e2e8f0;
}
</style>
