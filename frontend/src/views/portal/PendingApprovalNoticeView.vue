<template>
  <div class="pending-notice-view">
    <!-- Status Banner -->
    <Card class="status-banner" :class="statusToneClass">
      <div class="banner-inner">
        <div class="banner-icon-circle" :class="statusToneClass">
          <Icon :name="statusIconName" :size="20" />
        </div>

        <div class="banner-body">
          <div class="banner-top-row">
            <StatusPill :status="client?.status || 'PENDING'" />
            <Button
              variant="secondary"
              size="dense"
              icon="refresh-cw"
              :loading="refreshing"
              @click="refreshStatus"
            >
              Actualiser mon statut
            </Button>
          </div>

          <h1 class="status-title">{{ statusHeading }}</h1>
          <p class="status-desc">{{ statusMessage }}</p>

          <div v-if="client?.statusReason" class="reason-box">
            <strong>Motif communiqué par le service commercial :</strong>
            <p>{{ client.statusReason }}</p>
          </div>

          <div v-if="client?.status === 'ACTIVE'" class="approved-cta">
            <Button variant="primary" size="default" icon="store" @click="router.push('/')">
              Accéder au catalogue grossiste
            </Button>
          </div>
        </div>
      </div>
    </Card>

    <!-- Dossier Details Grid -->
    <div v-if="client" class="dossier-grid">
      <Card title="Informations de l'entreprise">
        <KeyValueList :items="companyKvItems" />
      </Card>

      <Card
        title="Pièces justificatives transmises"
        subtitle="Joignez une copie de votre Registre de Commerce (RC) ou carte fiscale (NIF) pour accélérer la validation."
      >
        <div v-if="client.documents && client.documents.length > 0" class="docs-list">
          <div v-for="doc in client.documents" :key="doc.id" class="doc-item">
            <div class="doc-meta">
              <Badge tone="neutral">{{ doc.doc_type }}</Badge>
              <span class="doc-date">
                Ajouté le <DateTime :value="doc.uploaded_at" />
              </span>
            </div>
            <a :href="doc.file_url" target="_blank" rel="noopener" class="doc-link">
              <Icon name="external-link" :size="14" />
              <span>Consulter</span>
            </a>
          </div>
        </div>
        <EmptyState
          v-else
          icon="file-text"
          title="Aucun document joint"
          message="Ajoutez vos justificatifs RC ou NIF ci-dessous."
        />

        <!-- Upload Additional Document -->
        <form class="upload-form" @submit.prevent="handleUploadDoc">
          <h3 class="upload-title">Ajouter un document justificatif</h3>
          <div v-if="uploadMsg" class="upload-alert" :class="uploadIsError ? 'is-error' : 'is-success'">
            <Icon :name="uploadIsError ? 'alert-circle' : 'check-circle'" :size="15" />
            <span>{{ uploadMsg }}</span>
          </div>

          <FormField label="Type de document">
            <Select v-model="newDocType" :options="docTypeOptions" size="dense" />
          </FormField>

          <FormField label="Fichier (PDF, JPG, PNG)">
            <label class="file-drop-box">
              <input
                ref="fileInputRef"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                required
                class="sr-file-input"
                @change="onSelectDocFile"
              />
              <Icon :name="selectedFile ? 'file-check' : 'upload'" :size="16" />
              <span :class="selectedFile ? 'file-selected' : 'file-placeholder'">
                {{ selectedFile ? selectedFile.name : 'Choisir un fichier' }}
              </span>
            </label>
          </FormField>

          <Button
            type="submit"
            variant="primary"
            size="dense"
            icon="upload"
            :loading="uploading"
            :disabled="!selectedFile"
          >
            Téléverser le document
          </Button>
        </form>
      </Card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth.store';
import { formatMoney } from '../../lib/format';
import {
  Card,
  KeyValueList,
  EmptyState,
  StatusPill,
  Badge,
  Button,
  FormField,
  Select,
  DateTime,
  Icon,
} from '../../components/ui';

const router = useRouter();
const authStore = useAuthStore();
const refreshing = ref(false);
const uploading = ref(false);
const uploadMsg = ref('');
const uploadIsError = ref(false);
const newDocType = ref('RC');
const selectedFile = ref<File | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const client = computed(() => authStore.client);

const docTypeOptions = [
  { value: 'RC', label: 'Registre du Commerce (RC)' },
  { value: 'NIF', label: 'Carte Fiscale (NIF)' },
  { value: 'NIS', label: 'Identifiant Statistique (NIS)' },
  { value: 'ART', label: 'Article d’Imposition (ART)' },
  { value: 'OTHER', label: 'Autre pièce' },
];

const companyKvItems = computed(() => {
  const c = client.value;
  if (!c) return [];
  const items: Array<{ label: string; value: string; mono?: boolean; dir?: 'ltr' | 'auto' }> = [
    { label: 'Raison sociale', value: c.name },
  ];
  if (c.code) {
    items.push({ label: 'Code client B2B', value: c.code, mono: true });
  }
  items.push(
    { label: 'Responsable', value: c.contactPerson || authStore.user?.fullName || 'Non renseigné' },
    { label: 'Téléphone', value: c.phone || authStore.user?.phone || 'Non renseigné', dir: 'ltr' },
    { label: 'Wilaya / adresse', value: `${c.wilaya || 'Non renseigné'} — ${c.address || 'Non renseigné'}` },
    { label: 'Registre du Commerce (RC)', value: c.rc || 'Non renseigné', mono: Boolean(c.rc) },
    { label: 'Identifiant Fiscal (NIF)', value: c.nif || 'Non renseigné', mono: Boolean(c.nif) },
    { label: 'ART / NIS', value: `${c.art || '—'} / ${c.nis || '—'}`, mono: true }
  );
  if (c.status === 'ACTIVE') {
    items.push({ label: 'Plafond de crédit autorisé', value: formatMoney(c.creditLimit) });
  }
  return items;
});

onMounted(async () => {
  await refreshStatus();
});

async function refreshStatus() {
  refreshing.value = true;
  try {
    await authStore.fetchMe();
    await authStore.fetchNotifications();
  } finally {
    refreshing.value = false;
  }
}

function onSelectDocFile(e: Event) {
  const input = e.target as HTMLInputElement;
  selectedFile.value = input.files?.[0] || null;
}

async function handleUploadDoc() {
  if (!selectedFile.value) return;
  uploading.value = true;
  uploadMsg.value = '';
  uploadIsError.value = false;
  try {
    await authStore.uploadDocument(selectedFile.value, newDocType.value);
    uploadMsg.value = 'Document transmis avec succès.';
    selectedFile.value = null;
    if (fileInputRef.value) fileInputRef.value.value = '';
  } catch {
    uploadIsError.value = true;
    uploadMsg.value = 'Erreur lors de l’envoi du fichier.';
  } finally {
    uploading.value = false;
  }
}

const statusToneClass = computed(() => {
  switch (client.value?.status) {
    case 'ACTIVE': return 'tone-success';
    case 'REJECTED':
    case 'SUSPENDED': return 'tone-danger';
    default: return 'tone-warning';
  }
});

const statusIconName = computed(() => {
  switch (client.value?.status) {
    case 'ACTIVE': return 'check-circle';
    case 'REJECTED':
    case 'SUSPENDED': return 'x-circle';
    default: return 'clock';
  }
});

const statusHeading = computed(() => {
  switch (client.value?.status) {
    case 'ACTIVE':
      return `Votre compte professionnel (${client.value.code}) est opérationnel.`;
    case 'REJECTED':
      return 'Votre demande d’ouverture de compte n’a pas pu être validée.';
    case 'SUSPENDED':
      return 'Votre compte professionnel est temporairement suspendu.';
    default:
      return 'Votre dossier d’agrément B2B est en cours d’examen.';
  }
});

const statusMessage = computed(() => {
  switch (client.value?.status) {
    case 'ACTIVE':
      return 'Vous bénéficiez d’un accès intégral aux tarifs grossistes HT/TTC et à la commande en ligne.';
    case 'REJECTED':
      return 'Consultez le motif ci-dessous et transmettez les pièces justificatives manquantes.';
    case 'SUSPENDED':
      return 'Veuillez contacter notre service commercial pour régulariser votre situation.';
    default:
      return 'Notre service commercial vérifie actuellement vos identifiants fiscaux (RC / NIF). Dès validation, vos accès tarifaires seront activés.';
  }
});
</script>

<style scoped>
.pending-notice-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 1100px;
  margin: 0 auto;
}

.banner-inner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
}

.banner-icon-circle {
  width: 44px;
  height: 44px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.banner-icon-circle.tone-warning {
  background-color: var(--color-warning-tint);
  color: var(--color-warning-text);
}

.banner-icon-circle.tone-success {
  background-color: var(--color-success-tint);
  color: var(--color-success-text);
}

.banner-icon-circle.tone-danger {
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
}

.banner-body {
  flex: 1;
  min-width: 0;
}

.banner-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.status-title {
  font-size: var(--font-size-xl);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0 0 var(--space-2) 0;
}

.status-desc {
  font-size: var(--font-size-base);
  color: var(--color-text-secondary);
  margin: 0;
}

.reason-box {
  margin-top: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-danger-tint);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-control);
  color: var(--color-danger-text);
  font-size: var(--font-size-sm);
}

.reason-box p {
  margin: var(--space-1) 0 0;
  color: inherit;
}

.approved-cta {
  margin-top: var(--space-4);
}

.dossier-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-5);
}

.docs-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.doc-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
}

.doc-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.doc-date {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.doc-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-ink);
  text-decoration: none;
}

.doc-link:hover {
  text-decoration: underline;
}

.upload-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-line);
}

.upload-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0;
}

.upload-alert {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  font-size: var(--font-size-xs);
}

.upload-alert.is-success {
  background-color: var(--color-success-tint);
  color: var(--color-success-text);
  border: 1px solid var(--color-success-border);
}

.upload-alert.is-error {
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
  border: 1px solid var(--color-danger-border);
}

.file-drop-box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--height-control-default);
  padding: var(--space-2) var(--space-3);
  border: 1px dashed var(--color-line-strong);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  color: var(--color-text-secondary);
  cursor: pointer;
}

.sr-file-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.file-placeholder {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.file-selected {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-ink);
}

@media (max-width: 768px) {
  .dossier-grid {
    grid-template-columns: 1fr;
  }
  .banner-inner {
    flex-direction: column;
  }
}
</style>
