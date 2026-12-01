<template>
  <div class="auth-page">
    <Card class="auth-card">
      <div class="auth-header">
        <router-link to="/" class="auth-brand-mark" :title="APP_BRAND_NAME">
          <Icon name="box" :size="20" />
        </router-link>
        <h1 class="auth-title">Connexion espace B2B</h1>
        <p class="auth-subtitle">Accédez à vos conditions tarifaires grossistes et commandes en ligne.</p>
      </div>

      <div v-if="errorMsg" class="alert-error" role="alert">
        <Icon name="alert-circle" :size="16" />
        <span>{{ errorMsg }}</span>
      </div>

      <form class="auth-form" @submit.prevent="handleLogin">
        <FormField label="Adresse email professionnelle" required>
          <Input
            id="email"
            v-model="email"
            type="email"
            required
            prefix-icon="mail"
            placeholder="contact@votre-societe.dz"
          />
        </FormField>

        <FormField label="Mot de passe" required>
          <Input
            id="password"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            required
            prefix-icon="lock"
            placeholder="Votre mot de passe"
          >
            <template #suffix>
              <button
                type="button"
                class="toggle-pw-btn"
                :aria-label="showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
                @click="showPassword = !showPassword"
              >
                <Icon :name="showPassword ? 'eye-off' : 'eye'" :size="16" />
              </button>
            </template>
          </Input>
        </FormField>

        <Button
          type="submit"
          variant="primary"
          size="default"
          :loading="loading"
          class="submit-btn"
        >
          Se connecter
        </Button>
      </form>

      <div class="auth-footer">
        <p>
          Pas encore de compte revendeur ?
          <router-link to="/register" class="link-highlight">Ouvrir un compte professionnel</router-link>
        </p>
        <router-link to="/" class="link-back">
          <Icon name="arrow-left" :size="14" />
          <span>Retour au catalogue public</span>
        </router-link>
      </div>
    </Card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../../stores/auth.store';
import { APP_BRAND_NAME } from '../../lib/brand';
import { Card, FormField, Input, Button, Icon } from '../../components/ui';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

const email = ref('');
const password = ref('');
const showPassword = ref(false);
const loading = ref(false);
const errorMsg = ref('');

async function handleLogin() {
  loading.value = true;
  errorMsg.value = '';
  try {
    await authStore.login({
      email: email.value.trim(),
      password: password.value,
    });

    const redirectQuery = route.query.redirect as string;
    if (redirectQuery) {
      router.push(redirectQuery);
    } else if (authStore.isStaff) {
      router.push('/admin/orders');
    } else if (authStore.isPendingClient) {
      router.push('/portal/pending');
    } else {
      router.push('/');
    }
  } catch {
    errorMsg.value = authStore.error || 'Identifiants invalides. Vérifiez votre email et votre mot de passe.';
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.auth-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--color-subtle);
  padding: var(--space-5) var(--space-4);
}

.auth-card {
  width: 100%;
  max-width: 420px;
}

.auth-header {
  text-align: center;
  margin-bottom: var(--space-5);
}

.auth-brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-control);
  background-color: var(--color-brand);
  color: var(--color-text-inverse);
  margin-bottom: var(--space-3);
  text-decoration: none;
}

.auth-title {
  font-size: var(--font-size-xl);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0 0 var(--space-1) 0;
}

.auth-subtitle {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  margin: 0 auto;
}

.alert-error {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
  border: 1px solid var(--color-danger-border);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  font-size: var(--font-size-sm);
  margin-bottom: var(--space-4);
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.toggle-pw-btn {
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  padding: 2px;
}

.toggle-pw-btn:hover {
  color: var(--color-ink);
}

.submit-btn {
  width: 100%;
  margin-top: var(--space-1);
}

.auth-footer {
  margin-top: var(--space-5);
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-line);
  text-align: center;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.auth-footer p {
  margin: 0;
  font-size: var(--font-size-xs);
}

.link-highlight {
  color: var(--color-ink);
  font-weight: 600;
  text-decoration: underline;
}

.link-back {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-secondary);
  text-decoration: none;
  font-size: var(--font-size-xs);
}

.link-back:hover {
  color: var(--color-ink);
}
</style>
