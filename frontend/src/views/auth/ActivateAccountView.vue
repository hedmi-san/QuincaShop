<template>
  <div class="activate-page">
    <div class="activate-card-wrap">
      <div class="brand-header">
        <router-link to="/" class="brand-link">
          <Icon name="box" :size="20" />
          <span class="brand-title">{{ APP_BRAND_NAME }}</span>
        </router-link>
      </div>

      <Card title="Activer votre espace client en ligne">
        <div v-if="loadingToken" class="loading-box">
          <Skeleton height="20px" width="70%" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
        </div>

        <EmptyState
          v-else-if="tokenError"
          icon="alert-circle"
          title="Lien d'activation invalide ou expiré"
          :message="tokenError"
          action-label="Retour à la connexion"
          @action="router.push('/login')"
        />

        <form v-else-if="tokenInfo" class="activate-form" @submit.prevent="handleActivate">
          <div class="client-identity-banner">
            <div class="identity-row">
              <span class="identity-label">Client</span>
              <span class="identity-value">
                <strong><bdi dir="auto">{{ tokenInfo.clientName || tokenInfo.fullName }}</bdi></strong>
                <Badge v-if="tokenInfo.clientCode" tone="neutral">{{ tokenInfo.clientCode }}</Badge>
              </span>
            </div>
            <div class="identity-row">
              <span class="identity-label">Email de connexion</span>
              <span class="identity-value font-mono">{{ tokenInfo.email }}</span>
            </div>
          </div>

          <p class="helper-copy">
            Choisissez un mot de passe pour accéder à vos commandes, vos factures et votre relevé de compte en ligne.
          </p>

          <FormField
            label="Nouveau mot de passe"
            required
            helper="Au moins 8 caractères, incluant une lettre majuscule et un chiffre."
          >
            <Input
              v-model="password"
              type="password"
              autocomplete="new-password"
              required
              placeholder="Saisissez votre mot de passe"
            />
          </FormField>

          <FormField label="Confirmer le mot de passe" required :error="confirmError">
            <Input
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              required
              placeholder="Confirmez votre mot de passe"
            />
          </FormField>

          <div v-if="submitError" class="error-banner">
            <Icon name="alert-circle" :size="16" />
            <span>{{ submitError }}</span>
          </div>

          <Button
            type="submit"
            variant="primary"
            :loading="submitting"
            :disabled="!canSubmit"
            class="submit-btn"
          >
            Activer mon compte et me connecter
          </Button>
        </form>
      </Card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '../../services/api';
import { useAuthStore } from '../../stores/auth.store';
import { APP_BRAND_NAME } from '../../lib/brand';
import {
  Card,
  FormField,
  Input,
  Button,
  Badge,
  EmptyState,
  Skeleton,
  Icon,
} from '../../components/ui';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const token = computed(() => String(route.query.token || '').trim());
const loadingToken = ref(true);
const tokenError = ref('');
const tokenInfo = ref<{
  email: string;
  fullName: string;
  clientId: number | null;
  clientCode: string | null;
  clientName: string | null;
  expiresAt: string;
} | null>(null);

const password = ref('');
const confirmPassword = ref('');
const submitting = ref(false);
const submitError = ref('');

const confirmError = computed(() => {
  if (!confirmPassword.value) return '';
  if (password.value !== confirmPassword.value) {
    return 'Les mots de passe ne correspondent pas.';
  }
  return '';
});

const canSubmit = computed(() => {
  return (
    password.value.length >= 8 &&
    /[A-Z]/.test(password.value) &&
    /[0-9]/.test(password.value) &&
    password.value === confirmPassword.value
  );
});

onMounted(async () => {
  if (!token.value) {
    tokenError.value = 'Aucun jeton d’activation n’a été fourni dans le lien.';
    loadingToken.value = false;
    return;
  }

  try {
    const res = await api.get('/auth/activate-account', {
      params: { token: token.value },
    });
    tokenInfo.value = res.data.data;
  } catch (err: any) {
    tokenError.value =
      err.response?.data?.error?.message ||
      'Ce lien d’activation est invalide ou a expiré. Demandez un nouveau lien au magasin.';
  } finally {
    loadingToken.value = false;
  }
});

async function handleActivate() {
  if (!canSubmit.value) return;
  submitting.value = true;
  submitError.value = '';

  try {
    const res = await api.post('/auth/activate-account', {
      token: token.value,
      password: password.value,
    });
    const data = res.data.data;
    authStore.setSession(data);
    await authStore.fetchNotifications();
    router.push('/portal/me/statement');
  } catch (err: any) {
    submitError.value =
      err.response?.data?.error?.message ||
      'Impossible d’activer le compte. Vérifiez votre mot de passe ou demandez un nouveau lien.';
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.activate-page {
  min-height: 100vh;
  background-color: var(--color-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
}

.activate-card-wrap {
  width: 100%;
  max-width: 460px;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.brand-header {
  display: flex;
  justify-content: center;
}

.brand-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-ink);
  text-decoration: none;
  font-size: var(--font-size-md);
  font-weight: 600;
}

.loading-box,
.activate-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.client-identity-banner {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
}

.identity-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.identity-label {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.identity-value {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-ink);
}

.helper-copy {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.error-banner {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-danger-tint);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger-text);
  font-size: var(--font-size-sm);
}

.submit-btn {
  width: 100%;
}
</style>
