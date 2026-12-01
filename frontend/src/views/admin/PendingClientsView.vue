<template>
  <div class="pending-clients-view">
    <PageHeader
      title="Clients & agréments B2B"
      subtitle="Vérification des dossiers d'inscription (RC/NIF), attribution des codes clients et plafonds de crédit."
    >
      <template #actions>
        <Button variant="secondary" size="dense" icon="refresh-cw" @click="fetchClients">
          Actualiser
        </Button>
      </template>
    </PageHeader>

    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher société, code, téléphone, wilaya..."
      :filters="statusChips"
      :show-reset="Boolean(searchQuery || statusFilter !== 'ALL')"
      @update:search="onSearchUpdate"
      @select-chip="setStatusFilter"
      @reset="resetFilters"
    />

    <!-- Inline feedback notice -->
    <div v-if="feedbackMsg" class="feedback-banner" :class="`tone-${feedbackType}`">
      <div class="feedback-content">
        <Icon :name="feedbackType === 'success' ? 'check-circle' : 'alert-circle'" :size="16" />
        <span>{{ feedbackMsg }}</span>
      </div>
      <Button
        variant="ghost"
        size="dense"
        icon="x"
        icon-only
        aria-label="Fermer le message"
        @click="feedbackMsg = ''"
      />
    </div>

    <DataTable
      :columns="columns"
      :data="clients"
      :loading="loading"
      row-clickable
      empty-title="Aucun client trouvé"
      empty-message="Aucun dossier client ne correspond au statut ou à la recherche sélectionnée."
      @row-click="openReviewDrawer"
    >
      <template #cell-created_at="{ row }">
        <DateTime :value="row.created_at" />
      </template>

      <template #cell-name="{ row }">
        <div class="company-cell">
          <span class="company-name"><bdi dir="auto">{{ row.name }}</bdi></span>
          <span v-if="row.code" class="code-tag font-mono">{{ row.code }}</span>
          <span v-else class="text-muted-xs">Code non attribué</span>
        </div>
      </template>

      <template #cell-contact="{ row }">
        <div class="contact-cell">
          <span class="contact-name">{{ row.contact_person || row.user_full_name || 'Non renseigné' }}</span>
          <span class="contact-sub">
            <Phone v-if="row.phone" :value="row.phone" />
            <span v-else>Non renseigné</span>
          </span>
        </div>
      </template>

      <template #cell-wilaya="{ row }">
        <span>{{ row.wilaya || 'Non renseigné' }}</span>
      </template>

      <template #cell-identifiers="{ row }">
        <div class="id-stack font-mono">
          <span>RC : {{ row.rc || '—' }}</span>
          <span>NIF : {{ row.nif || '—' }}</span>
        </div>
      </template>

      <template #cell-documents="{ row }">
        <div v-if="row.documents && row.documents.length > 0" class="doc-links" @click.stop>
          <a
            v-for="doc in row.documents"
            :key="doc.id"
            :href="doc.file_url"
            target="_blank"
            rel="noopener"
            class="doc-link-chip"
            title="Ouvrir le document"
          >
            <Icon name="paperclip" :size="12" />
            <span>{{ doc.doc_type }}</span>
          </a>
        </div>
        <span v-else class="text-muted-xs">Aucune pièce</span>
      </template>

      <template #cell-status="{ row }">
        <div class="status-cell">
          <StatusPill :status="row.status" />
          <span v-if="row.status === 'ACTIVE'" class="credit-sub">
            Plafond : <Money :amount="row.credit_limit" />
          </span>
        </div>
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions" @click.stop>
          <template v-if="authStore.isAdmin">
            <Button
              v-if="row.status === 'PENDING' || row.status === 'REJECTED'"
              variant="primary"
              size="dense"
              icon="check"
              @click="openApproveModal(row)"
            >
              Valider
            </Button>
            <Button
              v-if="row.status === 'PENDING'"
              variant="ghost"
              size="dense"
              icon="x"
              icon-only
              aria-label="Rejeter le dossier"
              title="Rejeter le dossier"
              @click="openReasonModal(row, 'REJECT')"
            />
            <Button
              v-if="row.status === 'ACTIVE' && !row.is_default"
              variant="ghost"
              size="dense"
              icon="pause-circle"
              icon-only
              aria-label="Suspendre le compte"
              title="Suspendre le compte"
              @click="openReasonModal(row, 'SUSPEND')"
            />
            <Button
              v-if="row.status === 'SUSPENDED'"
              variant="secondary"
              size="dense"
              icon="play-circle"
              @click="handleReactivate(row)"
            >
              Réactiver
            </Button>
          </template>
          <Button
            variant="secondary"
            size="dense"
            icon="eye"
            icon-only
            aria-label="Ouvrir la fiche client"
            title="Ouvrir la fiche client"
            @click="goToDetail(row.id)"
          />
        </div>
      </template>
    </DataTable>

    <!-- Review Client Modal -->
    <Modal
      :open="Boolean(reviewClient)"
      :title="reviewClient?.name || 'Dossier client'"
      max-width="lg"
      @close="reviewClient = null"
    >
      <div v-if="reviewClient" class="review-content">
        <div class="review-status-bar">
          <StatusPill :status="reviewClient.status" />
          <Badge v-if="reviewClient.code" tone="neutral">{{ reviewClient.code }}</Badge>
          <Button
            variant="ghost"
            size="dense"
            icon="external-link"
            @click="goToDetail(reviewClient.id)"
          >
            Ouvrir la fiche complète
          </Button>
        </div>

        <Card title="Identité commerciale & fiscale">
          <KeyValueList :items="reviewKvItems" :columns="2" />
        </Card>

        <Card :title="`Documents justificatifs (${reviewClient.documents?.length || 0})`">
          <div v-if="reviewClient.documents && reviewClient.documents.length > 0" class="docs-list">
            <div v-for="doc in reviewClient.documents" :key="doc.id" class="doc-item-row">
              <div class="doc-item-meta">
                <Badge tone="neutral">{{ doc.doc_type }}</Badge>
                <span class="doc-date">
                  Téléversé le <DateTime :value="doc.uploaded_at" />
                </span>
              </div>
              <a :href="doc.file_url" target="_blank" rel="noopener" class="doc-open-link">
                <Icon name="external-link" :size="14" />
                <span>Ouvrir</span>
              </a>
            </div>
          </div>
          <EmptyState
            v-else
            icon="file-x"
            title="Aucun document téléversé"
            message="Ce client n'a pas encore fourni de copie numérique de son registre de commerce ou NIF."
          />
        </Card>
      </div>

      <template v-if="authStore.isAdmin && reviewClient" #footer>
        <Button variant="secondary" @click="reviewClient = null">Fermer</Button>
        <Button
          v-if="reviewClient.status === 'PENDING'"
          variant="danger"
          icon="x"
          @click="openReasonModal(reviewClient, 'REJECT')"
        >
          Rejeter le dossier
        </Button>
        <Button
          v-if="reviewClient.status === 'PENDING' || reviewClient.status === 'REJECTED'"
          variant="primary"
          icon="check"
          @click="openApproveModal(reviewClient)"
        >
          Valider et attribuer un code
        </Button>
      </template>
    </Modal>

    <!-- Approve Client Modal -->
    <Modal
      :open="Boolean(approvingClient)"
      title="Valider le compte professionnel"
      max-width="sm"
      @close="approvingClient = null"
    >
      <form v-if="approvingClient" id="approve-client-form" class="modal-form" @submit.prevent="confirmApprove">
        <p class="modal-lead">
          Activez l'accès aux tarifs B2B et attribuez le code officiel pour
          <strong>{{ approvingClient.name }}</strong>.
        </p>

        <FormField label="Code client attribué" required>
          <Input v-model="approveForm.code" required placeholder="CLT-0002" />
        </FormField>

        <FormField
          label="Plafond de crédit autorisé (DA)"
          required
          helper="Saisissez 0 DA pour imposer un règlement au comptant uniquement."
        >
          <Input
            v-model="approveForm.creditLimit"
            type="number"
            min="0"
            step="1000"
            required
          />
        </FormField>
      </form>

      <template #footer>
        <Button variant="secondary" @click="approvingClient = null">Annuler</Button>
        <Button
          type="submit"
          form="approve-client-form"
          variant="primary"
          icon="check"
          :loading="submitting"
        >
          Activer le compte
        </Button>
      </template>
    </Modal>

    <!-- Reject / Suspend Confirm Dialog -->
    <ConfirmDialog
      :open="Boolean(reasonModal.client)"
      :title="reasonModal.mode === 'REJECT' ? 'Rejeter la demande d’agrément' : 'Suspendre le compte client'"
      :message="
        reasonModal.mode === 'REJECT'
          ? 'Le motif indiqué sera notifié au demandeur afin qu’il puisse corriger son dossier.'
          : 'Le client ne pourra plus passer de nouvelles commandes tant que son compte reste suspendu.'
      "
      :entity-name="reasonModal.client?.name"
      :confirm-label="reasonModal.mode === 'REJECT' ? 'Confirmer le rejet' : 'Confirmer la suspension'"
      require-reason
      reason-label="Motif explicatif"
      reason-placeholder="Ex : Copie du Registre de Commerce illisible ou numéro NIF manquant..."
      is-destructive
      :loading="submitting"
      @confirm="confirmReasonAction"
      @cancel="reasonModal.client = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import api from '../../services/api';
import { useAuthStore } from '../../stores/auth.store';
import {
  PageHeader,
  FilterBar,
  DataTable,
  Card,
  KeyValueList,
  EmptyState,
  Button,
  Badge,
  StatusPill,
  Money,
  DateTime,
  Phone,
  Modal,
  ConfirmDialog,
  FormField,
  Input,
  Icon,
  type TableColumn,
  type FilterChip,
} from '../../components/ui';

const router = useRouter();
const authStore = useAuthStore();

const clients = ref<any[]>([]);
const loading = ref(false);
const statusFilter = ref('PENDING');
const searchQuery = ref('');
const counts = reactive({
  pending_count: 0,
  active_count: 0,
  rejected_count: 0,
  suspended_count: 0,
});

const reviewClient = ref<any | null>(null);
const approvingClient = ref<any | null>(null);
const approveForm = reactive({
  code: '',
  creditLimit: 200000 as number | string,
});

const reasonModal = reactive({
  client: null as any | null,
  mode: 'REJECT' as 'REJECT' | 'SUSPEND',
});

const submitting = ref(false);
const feedbackMsg = ref('');
const feedbackType = ref<'success' | 'error'>('success');
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

const columns: TableColumn[] = [
  { key: 'created_at', label: 'Date', role: 'id' },
  { key: 'name', label: 'Société / Code', role: 'text' },
  { key: 'contact', label: 'Responsable & contact', role: 'text' },
  { key: 'wilaya', label: 'Wilaya', role: 'text' },
  { key: 'identifiers', label: 'Identifiants (RC / NIF)', role: 'id' },
  { key: 'documents', label: 'Pièces jointes', role: 'text' },
  { key: 'status', label: 'Statut', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const statusChips = computed<FilterChip[]>(() => [
  { id: 'PENDING', label: 'En attente', count: counts.pending_count, active: statusFilter.value === 'PENDING' },
  { id: 'ACTIVE', label: 'Actifs', count: counts.active_count, active: statusFilter.value === 'ACTIVE' },
  { id: 'REJECTED', label: 'Rejetés', count: counts.rejected_count, active: statusFilter.value === 'REJECTED' },
  { id: 'SUSPENDED', label: 'Suspendus', count: counts.suspended_count, active: statusFilter.value === 'SUSPENDED' },
  { id: 'ALL', label: 'Tous', active: statusFilter.value === 'ALL' },
]);

const reviewKvItems = computed(() => {
  const c = reviewClient.value;
  if (!c) return [];
  return [
    { label: 'Code client', value: c.code || 'En attente d’attribution', mono: Boolean(c.code) },
    { label: 'Responsable', value: c.contact_person || c.user_full_name || 'Non renseigné' },
    { label: 'Téléphone', value: c.phone || 'Non renseigné', dir: 'ltr' as const },
    { label: 'Email', value: c.email || c.user_email || 'Non renseigné' },
    { label: 'Wilaya', value: c.wilaya || 'Non renseigné' },
    { label: 'Adresse', value: c.address || 'Non renseigné' },
    { label: 'Activité', value: c.activite || 'Non renseigné' },
    { label: 'N° RC', value: c.rc || 'Non renseigné', mono: Boolean(c.rc) },
    { label: 'N° NIF', value: c.nif || 'Non renseigné', mono: Boolean(c.nif) },
    { label: 'N° ART / NIS', value: `${c.art || '—'} / ${c.nis || '—'}`, mono: true },
  ];
});

onMounted(() => {
  fetchClients();
});

async function fetchClients() {
  loading.value = true;
  try {
    const res = await api.get('/admin/clients', {
      params: {
        status: statusFilter.value,
        search: searchQuery.value.trim() || undefined,
      },
    });
    clients.value = res.data.data || [];
    if (res.data.meta?.counts) {
      Object.assign(counts, res.data.meta.counts);
    }
  } catch (err) {
    console.error('Failed to fetch clients', err);
  } finally {
    loading.value = false;
  }
}

function setStatusFilter(status: string) {
  statusFilter.value = status;
  fetchClients();
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    fetchClients();
  }, 300);
}

function resetFilters() {
  searchQuery.value = '';
  statusFilter.value = 'ALL';
  fetchClients();
}

function openReviewDrawer(client: any) {
  reviewClient.value = client;
}

async function openApproveModal(client: any) {
  reviewClient.value = null;
  approvingClient.value = client;
  approveForm.creditLimit = Number(client.credit_limit || 200000);

  if (client.code) {
    approveForm.code = client.code;
  } else {
    try {
      const res = await api.get('/admin/clients/next-code');
      approveForm.code = res.data.data?.nextCode || '';
    } catch {
      approveForm.code = '';
    }
  }
}

async function confirmApprove() {
  if (!approvingClient.value) return;
  submitting.value = true;
  try {
    const res = await api.patch(`/admin/clients/${approvingClient.value.id}/approve`, {
      code: approveForm.code.trim() || undefined,
      creditLimit: Number(approveForm.creditLimit),
    });
    feedbackType.value = 'success';
    feedbackMsg.value = `Le compte « ${approvingClient.value.name} » a été activé avec le code ${res.data.data.code}.`;
    approvingClient.value = null;
    await fetchClients();
  } catch (err: any) {
    feedbackType.value = 'error';
    feedbackMsg.value = err.response?.data?.error?.message || 'Erreur lors de la validation du dossier.';
  } finally {
    submitting.value = false;
  }
}

function openReasonModal(client: any, mode: 'REJECT' | 'SUSPEND') {
  reviewClient.value = null;
  reasonModal.client = client;
  reasonModal.mode = mode;
}

async function confirmReasonAction(reason: string) {
  if (!reasonModal.client || !reason.trim()) return;
  submitting.value = true;
  try {
    const endpoint =
      reasonModal.mode === 'REJECT'
        ? `/admin/clients/${reasonModal.client.id}/reject`
        : `/admin/clients/${reasonModal.client.id}/suspend`;

    await api.patch(endpoint, { reason: reason.trim() });
    feedbackType.value = 'success';
    feedbackMsg.value =
      reasonModal.mode === 'REJECT'
        ? `Dossier « ${reasonModal.client.name} » rejeté.`
        : `Compte « ${reasonModal.client.name} » suspendu.`;
    reasonModal.client = null;
    await fetchClients();
  } catch (err: any) {
    feedbackType.value = 'error';
    feedbackMsg.value = err.response?.data?.error?.message || 'Erreur lors de l’opération.';
  } finally {
    submitting.value = false;
  }
}

async function handleReactivate(client: any) {
  try {
    await api.patch(`/admin/clients/${client.id}/reactivate`);
    feedbackType.value = 'success';
    feedbackMsg.value = `Compte « ${client.name} » réactivé.`;
    await fetchClients();
  } catch {
    feedbackType.value = 'error';
    feedbackMsg.value = 'Erreur lors de la réactivation du compte.';
  }
}

function goToDetail(id: number) {
  reviewClient.value = null;
  router.push(`/admin/clients/${id}`);
}
</script>

<style scoped>
.pending-clients-view {
  display: flex;
  flex-direction: column;
}

.feedback-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  margin-bottom: var(--space-4);
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.feedback-banner.tone-success {
  background-color: var(--color-success-tint);
  color: var(--color-success-text);
  border: 1px solid var(--color-success-border);
}

.feedback-banner.tone-error {
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
  border: 1px solid var(--color-danger-border);
}

.feedback-content {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.company-cell,
.contact-cell,
.id-stack,
.status-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.company-name {
  font-weight: 600;
  color: var(--color-ink);
}

.code-tag {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.text-muted-xs,
.contact-sub,
.credit-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.contact-name {
  font-weight: 500;
  color: var(--color-ink);
}

.id-stack {
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
}

.doc-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.doc-link-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background-color: var(--color-info-tint);
  border: 1px solid var(--color-info-border);
  color: var(--color-info-text);
  font-size: var(--font-size-xs);
  font-weight: 500;
  text-decoration: none;
  transition: opacity var(--transition-fast);
}

.doc-link-chip:hover {
  opacity: 0.85;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1);
}

.review-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.review-status-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.docs-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.doc-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
}

.doc-item-meta {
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

.modal-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.modal-lead {
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
  margin: 0;
}
</style>
