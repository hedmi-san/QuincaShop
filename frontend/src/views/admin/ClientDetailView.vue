<template>
  <div class="client-detail-view">
    <PageHeader
      :title="client?.name || 'Fiche client'"
      :breadcrumbs="[
        { label: 'Clients', to: '/admin/clients/pending' },
        { label: client?.code || 'Détail' }
      ]"
    >
      <template v-if="client" #title-extra>
        <StatusPill :status="client.status" />
        <Badge v-if="!client.is_default" tone="neutral">
          {{ client.client_type === 'INDIVIDUAL' ? 'Particulier' : 'B2B' }}
        </Badge>
        <Badge v-if="client.user_id && !client.user_must_change_password" tone="success">
          Portail actif
        </Badge>
        <Badge v-else-if="client.user_id && client.user_must_change_password && !client.last_login_at" tone="accent">
          Activation en attente
        </Badge>
        <Badge v-else-if="!client.is_default" tone="neutral">
          Comptoir uniquement
        </Badge>
      </template>

      <template v-if="client" #actions>
        <Button
          variant="secondary"
          size="dense"
          icon="arrow-left"
          @click="router.push('/admin/clients/pending')"
        >
          Retour
        </Button>
        <Button
          v-if="!client.is_default"
          variant="secondary"
          size="dense"
          icon="edit"
          @click="showEditModal = true"
        >
          Modifier
        </Button>
        <Button
          v-if="canActivateOnline"
          variant="secondary"
          size="dense"
          icon="link"
          @click="openActivateModal"
        >
          {{ client.user_id ? 'Nouveau lien d’activation' : 'Activer l’accès en ligne' }}
        </Button>
        <Button
          variant="primary"
          size="dense"
          icon="book-open"
          @click="router.push(`/admin/clients/${client.id}/ledger`)"
        >
          Grand livre client
        </Button>
      </template>
    </PageHeader>

    <div v-if="loading" class="skeleton-stack">
      <div class="kpi-row">
        <Skeleton height="92px" />
        <Skeleton height="92px" />
        <Skeleton height="92px" />
      </div>
      <Skeleton height="260px" />
    </div>

    <EmptyState
      v-else-if="!client"
      icon="user-x"
      title="Client introuvable"
      message="Ce dossier client n'existe pas ou n'est plus accessible."
      action-label="Retour à la liste"
      @action="router.push('/admin/clients/pending')"
    />

    <template v-else>
      <!-- KPI Row (clearly distinguishes Debt vs Avoir) -->
      <section class="kpi-row">
        <StatCard
          v-if="Number(client.current_balance) < 0"
          label="Avoir client (en sa faveur)"
          :amount="Math.abs(Number(client.current_balance))"
          tone="success"
          meta="Crédit disponible ou remboursable au client"
        />
        <StatCard
          v-else
          label="Solde actuel (dette due)"
          :amount="client.current_balance"
          :tone="Number(client.current_balance) > 0 ? 'warning' : 'neutral'"
          :meta="
            Number(client.pending_credit_exposure) > 0
              ? `Dont ${formatMoney(client.pending_credit_exposure)} en commandes crédit en cours`
              : 'Encours commercial livré cumulé'
          "
        />
        <StatCard
          label="Plafond de crédit"
          :amount="client.credit_limit"
          meta="Limite autorisée sur achats à crédit"
        />
        <StatCard
          label="Code & localisation"
          :value="client.code || 'Non attribué'"
          :meta="`${client.wilaya || 'Wilaya non renseignée'} • ${client.phone || 'Téléphone non renseigné'}`"
        />
      </section>

      <!-- Two-Column Detail Cards -->
      <section class="detail-grid">
        <Card :title="client.client_type === 'INDIVIDUAL' ? 'Coordonnées du client' : 'Coordonnées légales & fiscales'">
          <KeyValueList :items="legalKvItems" />
        </Card>

        <Card :title="`Pièces justificatives (${client.documents?.length || 0})`">
          <div v-if="client.documents && client.documents.length > 0" class="doc-list">
            <div v-for="doc in client.documents" :key="doc.id" class="doc-row">
              <div class="doc-meta">
                <Badge tone="neutral">{{ doc.doc_type }}</Badge>
                <span class="doc-date">
                  Téléversé le <DateTime :value="doc.uploaded_at" />
                </span>
              </div>
              <a :href="doc.file_url" target="_blank" rel="noopener" class="doc-open-link">
                <Icon name="external-link" :size="14" />
                <span>Visualiser</span>
              </a>
            </div>
          </div>
          <EmptyState
            v-else
            icon="file-text"
            title="Aucune pièce justificative"
            message="Aucun scan de registre de commerce, NIF ou pièce d'identité n'a été déposé pour ce client."
          />
        </Card>
      </section>
    </template>

    <!-- Edit Client Modal -->
    <ClientFormModal
      :open="showEditModal"
      mode="edit"
      :client="client"
      @close="showEditModal = false"
      @saved="onClientUpdated"
    />

    <!-- Activate Online Access Modal (Copyable Link) -->
    <Modal
      :open="showActivateModal"
      title="Activer l’accès au portail en ligne"
      max-width="sm"
      @close="showActivateModal = false"
    >
      <div class="activate-modal-body">
        <p class="modal-lead">
          Générez un lien personnel d’activation (valable 72 h) à transmettre au client. Il pourra définir son mot de passe et retrouver tout son historique, ses factures et son solde.
        </p>

        <form id="activate-online-form" class="modal-form" @submit.prevent="generateActivationLink">
          <FormField label="Adresse email de connexion" required>
            <Input
              v-model="activateEmail"
              type="email"
              required
              placeholder="client@exemple.dz"
            />
          </FormField>

          <div v-if="activateError" class="form-error-banner">
            <Icon name="alert-circle" :size="16" />
            <span>{{ activateError }}</span>
          </div>
        </form>

        <div v-if="generatedLink" class="generated-link-box">
          <div class="generated-link-header">
            <span class="generated-link-title">Lien d’activation prêt à partager</span>
            <Badge tone="success">Valable 72 h</Badge>
          </div>
          <div class="generated-link-url font-mono">{{ generatedLink }}</div>
          <div class="generated-link-actions">
            <Button variant="primary" size="dense" icon="copy" @click="copyActivationLink">
              {{ linkCopied ? 'Lien copié' : 'Copier le lien' }}
            </Button>
          </div>
        </div>
      </div>

      <template #footer>
        <Button variant="secondary" @click="showActivateModal = false">Fermer</Button>
        <Button
          type="submit"
          form="activate-online-form"
          variant="primary"
          icon="link"
          :loading="activating"
          :disabled="!activateEmail.trim()"
        >
          {{ generatedLink ? 'Régénérer le lien' : 'Générer le lien' }}
        </Button>
      </template>
    </Modal>

    <Toast
      v-if="toastMsg"
      :message="toastMsg"
      :tone="toastTone"
      @close="toastMsg = ''"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '../../services/api';
import { formatDate, formatMoney } from '../../lib/format';
import ClientFormModal from '../../components/admin/ClientFormModal.vue';
import {
  PageHeader,
  StatCard,
  Card,
  KeyValueList,
  StatusPill,
  Badge,
  Button,
  DateTime,
  EmptyState,
  Skeleton,
  Modal,
  FormField,
  Input,
  Toast,
  Icon,
} from '../../components/ui';

const route = useRoute();
const router = useRouter();
const client = ref<any | null>(null);
const loading = ref(false);

const showEditModal = ref(false);
const showActivateModal = ref(false);
const activateEmail = ref('');
const activating = ref(false);
const activateError = ref('');
const generatedLink = ref('');
const linkCopied = ref(false);

const toastMsg = ref('');
const toastTone = ref<'success' | 'danger' | 'warning' | 'info'>('success');

function showToast(msg: string, tone: 'success' | 'danger' | 'warning' | 'info' = 'success') {
  toastMsg.value = msg;
  toastTone.value = tone;
  setTimeout(() => {
    if (toastMsg.value === msg) toastMsg.value = '';
  }, 4000);
}

const canActivateOnline = computed(() => {
  const c = client.value;
  if (!c || c.is_default || c.status !== 'ACTIVE') return false;
  if (!c.user_id) return true;
  return Boolean(c.user_must_change_password && !c.last_login_at);
});

const legalKvItems = computed(() => {
  const c = client.value;
  if (!c) return [];
  const items: Array<{ label: string; value: string; mono?: boolean; dir?: 'ltr' | 'auto' }> = [
    { label: 'Type de client', value: c.client_type === 'INDIVIDUAL' ? 'Particulier / Artisan' : 'Entreprise / Commerçant (B2B)' },
    { label: 'Téléphone', value: c.phone || 'Non renseigné', dir: 'ltr' },
    { label: 'Email du compte', value: c.email || c.user_email || 'Non renseigné' },
    { label: 'Wilaya', value: c.wilaya || 'Non renseigné' },
    { label: 'Adresse', value: c.address || 'Non renseigné' },
  ];

  if (c.client_type !== 'INDIVIDUAL') {
    items.splice(1, 0, { label: 'Responsable', value: c.contact_person || 'Non renseigné' });
    items.push(
      { label: 'Registre du Commerce (RC)', value: c.rc || 'Non renseigné', mono: Boolean(c.rc) },
      { label: 'Identifiant Fiscal (NIF)', value: c.nif || 'Non renseigné', mono: Boolean(c.nif) },
      { label: 'Article d’imposition (ART)', value: c.art || 'Non renseigné', mono: Boolean(c.art) },
      { label: 'Identifiant Statistique (NIS)', value: c.nis || 'Non renseigné', mono: Boolean(c.nis) },
      { label: 'Activité', value: c.activite || 'Non renseigné' }
    );
  }

  if (c.approved_by_name) {
    items.push({
      label: 'Validé / créé par',
      value: `${c.approved_by_name} (${formatDate(c.approved_at)})`,
    });
  }
  return items;
});

async function fetchClient() {
  loading.value = true;
  try {
    const res = await api.get(`/admin/clients/${route.params.id}`);
    client.value = res.data.data;
  } catch (err) {
    console.error('Failed to load client detail', err);
  } finally {
    loading.value = false;
  }
}

async function onClientUpdated() {
  showEditModal.value = false;
  await fetchClient();
  showToast('Fiche client mise à jour avec succès.');
}

function openActivateModal() {
  activateEmail.value = client.value?.email || client.value?.user_email || '';
  activateError.value = '';
  generatedLink.value = '';
  linkCopied.value = false;
  showActivateModal.value = true;
}

async function generateActivationLink() {
  if (!client.value || !activateEmail.value.trim()) return;
  activating.value = true;
  activateError.value = '';
  linkCopied.value = false;

  try {
    const res = await api.post(`/admin/clients/${client.value.id}/activate-online`, {
      email: activateEmail.value.trim(),
    });
    const data = res.data.data;
    generatedLink.value = `${window.location.origin}${data.activationPath}`;
    await fetchClient();
    showToast('Lien d’activation généré.');
  } catch (err: any) {
    activateError.value =
      err.response?.data?.error?.message || 'Impossible de générer le lien d’activation.';
  } finally {
    activating.value = false;
  }
}

async function copyActivationLink() {
  if (!generatedLink.value) return;
  try {
    await navigator.clipboard.writeText(generatedLink.value);
    linkCopied.value = true;
    showToast('Lien copié dans le presse-papiers.');
  } catch {
    showToast('Copiez le lien manuellement ci-dessus.', 'warning');
  }
}

onMounted(() => {
  fetchClient();
});
</script>

<style scoped>
.client-detail-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.kpi-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-5);
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.doc-row {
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

.doc-open-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-ink);
  text-decoration: none;
}

.doc-open-link:hover {
  text-decoration: underline;
}

.activate-modal-body,
.modal-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.modal-lead {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.generated-link-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-success-tint);
  border: 1px solid var(--color-success-border);
}

.generated-link-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.generated-link-title {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-success-text);
}

.generated-link-url {
  font-size: var(--font-size-xs);
  color: var(--color-ink);
  word-break: break-all;
  padding: var(--space-2);
  background-color: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
}

.generated-link-actions {
  display: flex;
  justify-content: flex-end;
}

.form-error-banner {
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

@media (max-width: 900px) {
  .kpi-row,
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
