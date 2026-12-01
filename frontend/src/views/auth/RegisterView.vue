<template>
  <div class="auth-page">
    <Card class="register-card">
      <div class="auth-header">
        <router-link to="/" class="auth-brand-mark" :title="APP_BRAND_NAME">
          <Icon name="box" :size="20" />
        </router-link>
        <h1 class="auth-title">Demande d'ouverture de compte B2B</h1>
        <p class="auth-subtitle">
          Réservé aux revendeurs, quincailleries, entreprises du BTP et professionnels.
        </p>
      </div>

      <!-- Success State -->
      <div v-if="success" class="success-box">
        <div class="success-icon-circle">
          <Icon name="check" :size="22" />
        </div>
        <h2 class="success-title">Demande enregistrée</h2>
        <div class="success-status">
          <span>Statut actuel :</span>
          <StatusPill status="PENDING" />
        </div>
        <p class="success-copy">
          Votre dossier d'agrément a été transmis à notre service commercial. Dès validation de vos pièces RC/NIF et attribution de votre code client, vos accès aux tarifs grossistes seront immédiatement activés.
        </p>
        <Button variant="primary" @click="router.push('/login')">
          Se connecter pour suivre mon dossier
        </Button>
      </div>

      <!-- Registration Form -->
      <form v-else class="auth-form" @submit.prevent="handleRegister">
        <div v-if="errorMsg" class="alert-error" role="alert">
          <Icon name="alert-circle" :size="16" />
          <span>{{ errorMsg }}</span>
        </div>

        <section class="form-section">
          <h2 class="section-heading">Identifiants de connexion</h2>
          <div class="form-grid">
            <FormField label="Email professionnel" required>
              <Input v-model="form.email" type="email" required placeholder="contact@entreprise.dz" />
            </FormField>
            <FormField label="Mot de passe" required helper="Au moins 8 caractères, 1 majuscule et 1 chiffre">
              <Input v-model="form.password" type="password" required placeholder="Choisir un mot de passe" />
            </FormField>
          </div>
        </section>

        <section class="form-section">
          <h2 class="section-heading">Responsable & contact</h2>
          <div class="form-grid">
            <FormField label="Nom complet" required>
              <Input v-model="form.fullName" required placeholder="Ex : Karim Bouzid" />
            </FormField>
            <FormField label="Téléphone direct" required>
              <Input v-model="form.phone" type="tel" required placeholder="0550 12 34 56" />
            </FormField>
          </div>
        </section>

        <section class="form-section">
          <h2 class="section-heading">Coordonnées de l'entreprise</h2>
          <div class="form-grid">
            <FormField label="Raison sociale / nom commercial" required class="span-2">
              <Input v-model="form.companyName" required placeholder="Ex : SARL BTP Outillage Algérie" />
            </FormField>
            <FormField label="Adresse siège / dépôt" class="span-2">
              <Input v-model="form.address" placeholder="Zone Industrielle Oued Smar, Lot 14" />
            </FormField>
            <FormField label="Wilaya">
              <Input v-model="form.wilaya" placeholder="Alger" />
            </FormField>
            <FormField label="Activité commerciale">
              <Input v-model="form.activite" placeholder="Commerce de gros / BTP / Installation" />
            </FormField>
          </div>
        </section>

        <section class="form-section">
          <h2 class="section-heading">Registre du commerce & identifiants fiscaux</h2>
          <div class="form-grid">
            <FormField label="N° Registre Commerce (RC)">
              <Input v-model="form.rc" placeholder="16/00-1234567B19" />
            </FormField>
            <FormField label="N° Identifiant Fiscal (NIF)">
              <Input v-model="form.nif" placeholder="001916001234567" />
            </FormField>
            <FormField label="Article d'imposition (ART)">
              <Input v-model="form.art" placeholder="16120000000" />
            </FormField>
            <FormField label="N° Identifiant Statistique (NIS)">
              <Input v-model="form.nis" placeholder="123456789012345" />
            </FormField>
          </div>
        </section>

        <section class="form-section">
          <h2 class="section-heading">Pièces justificatives (PDF, JPG, PNG — max 5 Mo)</h2>
          <div class="form-grid">
            <FormField label="Copie du Registre de Commerce (RC)">
              <label class="file-drop-box">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  class="sr-file-input"
                  @change="onFileSelect($event, 'rc')"
                />
                <Icon :name="rcFile ? 'file-check' : 'upload'" :size="16" />
                <span :class="rcFile ? 'file-selected' : 'file-placeholder'">
                  {{ rcFile ? rcFile.name : 'Choisir un fichier' }}
                </span>
              </label>
            </FormField>

            <FormField label="Copie de la carte fiscale (NIF)">
              <label class="file-drop-box">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  class="sr-file-input"
                  @change="onFileSelect($event, 'nif')"
                />
                <Icon :name="nifFile ? 'file-check' : 'upload'" :size="16" />
                <span :class="nifFile ? 'file-selected' : 'file-placeholder'">
                  {{ nifFile ? nifFile.name : 'Choisir un fichier' }}
                </span>
              </label>
            </FormField>
          </div>
        </section>

        <Button
          type="submit"
          variant="primary"
          size="default"
          :loading="loading"
          class="submit-btn"
        >
          Envoyer ma demande d'ouverture de compte
        </Button>
      </form>

      <div class="auth-footer">
        <p>
          Déjà titulaire d'un compte agréé ?
          <router-link to="/login" class="link-highlight">Se connecter</router-link>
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
import { ref, reactive } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth.store';
import { APP_BRAND_NAME } from '../../lib/brand';
import { Card, FormField, Input, Button, StatusPill, Icon } from '../../components/ui';

const router = useRouter();
const authStore = useAuthStore();

const form = reactive({
  email: '',
  password: '',
  fullName: '',
  phone: '',
  companyName: '',
  address: '',
  wilaya: '',
  activite: '',
  rc: '',
  nif: '',
  art: '',
  nis: '',
});

const rcFile = ref<File | null>(null);
const nifFile = ref<File | null>(null);

const loading = ref(false);
const errorMsg = ref('');
const success = ref(false);

function onFileSelect(e: Event, type: 'rc' | 'nif') {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0] || null;
  if (type === 'rc') rcFile.value = file;
  if (type === 'nif') nifFile.value = file;
}

async function handleRegister() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const formData = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (v) formData.append(k, v);
    });
    if (rcFile.value) formData.append('rcDoc', rcFile.value);
    if (nifFile.value) formData.append('nifDoc', nifFile.value);

    await authStore.register(formData);
    success.value = true;
  } catch {
    errorMsg.value = authStore.error || 'Une erreur est survenue lors de l’inscription.';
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

.register-card {
  width: 100%;
  max-width: 680px;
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

.auth-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.section-heading {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-ink);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--color-line);
  margin: 0;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.span-2 {
  grid-column: span 2;
}

.file-drop-box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--height-control-touch);
  padding: var(--space-2) var(--space-3);
  border: 1px dashed var(--color-line-strong);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: border-color var(--transition-fast), background-color var(--transition-fast);
}

.file-drop-box:hover {
  border-color: var(--color-ink);
  background-color: var(--color-muted-fill);
}

.sr-file-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
  height: 100%;
}

.file-placeholder {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.file-selected {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
}

.success-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-2);
}

.success-icon-circle {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-pill);
  background-color: var(--color-success-tint);
  color: var(--color-success-text);
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-title {
  font-size: var(--font-size-lg);
  font-weight: 600;
  margin: 0;
}

.success-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
}

.success-copy {
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
  max-width: 52ch;
  margin: 0;
}

.submit-btn {
  width: 100%;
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

@media (max-width: 640px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
  .span-2 {
    grid-column: span 1;
  }
}
</style>
