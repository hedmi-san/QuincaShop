<template>
  <div class="admin-factures-page">
    <PageHeader
      title="Factures & avoirs"
      subtitle="Gestion des factures fiscales, bons de livraison, proformas et droits de timbre."
    >
      <template #actions>
        <Button variant="secondary" size="dense" icon="refresh-cw" @click="loadFactures(financeStore.meta.page)">
          Actualiser
        </Button>
        <Button variant="primary" size="dense" icon="plus" @click="openCreateModal">
          Émettre un document
        </Button>
      </template>
    </PageHeader>

    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher N° document, client, commande..."
      :filters="filterChips"
      :show-reset="Boolean(searchQuery || selectedType !== 'ALL')"
      @update:search="onSearchUpdate"
      @select-chip="setTypeFilter"
      @reset="resetFilters"
    />

    <DataTable
      :columns="columns"
      :data="financeStore.factures"
      :loading="financeStore.loading"
      :current-page="financeStore.meta.page"
      :total-pages="financeStore.meta.totalPages"
      :total-count="financeStore.meta.total"
      empty-title="Aucun document fiscal trouvé"
      empty-message="Ajustez vos filtres ou émettez un nouveau document depuis une commande."
      empty-action-label="Émettre un document"
      @page-change="changePage"
      @empty-action="openCreateModal"
    >
      <template #cell-facture_number="{ row }">
        <div class="doc-id-cell">
          <span class="doc-number font-mono">{{ row.facture_number }}</span>
          <Badge tone="neutral">{{ getDocTypeLabel(row.doc_type) }}</Badge>
        </div>
      </template>

      <template #cell-created_at="{ row }">
        <DateTime :value="row.created_at" />
      </template>

      <template #cell-client_name="{ row }">
        <div class="client-cell">
          <span class="client-name"><bdi dir="auto">{{ row.client_name }}</bdi></span>
          <span v-if="row.client_code" class="client-code font-mono">{{ row.client_code }}</span>
        </div>
      </template>

      <template #cell-order_number="{ row }">
        <span class="order-ref font-mono">{{ row.order_number || 'Non renseigné' }}</span>
      </template>

      <template #cell-payment_mode="{ row }">
        <Badge tone="neutral">{{ getPaymentLabel(row.payment_mode) }}</Badge>
      </template>

      <template #cell-total_ttc="{ row }">
        <div class="amount-stack">
          <span class="total-strong"><Money :amount="row.total_ttc" /></span>
          <span class="amount-sub">
            HT : <Money :amount="row.total_ht" />
            <template v-if="Number(row.timbre) > 0"> • Timbre : <Money :amount="row.timbre" /></template>
          </span>
        </div>
      </template>

      <template #cell-status="{ row }">
        <StatusPill :status="row.status" />
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions">
          <Button
            variant="secondary"
            size="dense"
            icon="printer"
            @click="goToFacture(row.id)"
          >
            Voir
          </Button>
          <Button
            v-if="row.status === 'ISSUED'"
            variant="ghost"
            size="dense"
            icon="ban"
            icon-only
            aria-label="Annuler la facture"
            title="Annuler la facture"
            @click="openVoidModal(row)"
          />
        </div>
      </template>
    </DataTable>

    <!-- Create Facture Modal -->
    <Modal
      :open="showCreateModal"
      title="Émettre un document fiscal"
      max-width="md"
      @close="showCreateModal = false"
    >
      <form id="create-facture-form" class="modal-form" @submit.prevent="handleCreateFacture">
        <FormField
          label="Numéro ID de la commande"
          required
          helper="Identifiant numérique de la commande confirmée à facturer"
        >
          <Input
            v-model="createForm.orderId"
            type="number"
            min="1"
            required
            placeholder="Ex : 5"
          />
        </FormField>

        <div class="form-row">
          <FormField label="Type de document" required>
            <Select v-model="createForm.docType" :options="docTypeOptions" />
          </FormField>

          <FormField label="Mode de règlement" required>
            <Select v-model="createForm.paymentMode" :options="paymentModeOptions" />
          </FormField>
        </div>

        <FormField label="Mode de transport">
          <Input
            v-model="createForm.transportMode"
            placeholder="Ex : Camionnette, retrait comptoir..."
          />
        </FormField>

        <div class="form-row">
          <FormField label="Matricule véhicule">
            <Input v-model="createForm.truckNumber" placeholder="01234-116-16" />
          </FormField>
          <FormField label="Nom du chauffeur">
            <Input v-model="createForm.driverName" placeholder="M. Haddad" />
          </FormField>
        </div>

        <div v-if="createError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ createError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="showCreateModal = false">Annuler</Button>
        <Button
          type="submit"
          form="create-facture-form"
          variant="primary"
          :loading="submitting"
          :disabled="!createForm.orderId"
        >
          Émettre le document
        </Button>
      </template>
    </Modal>

    <!-- Void Confirmation Dialog -->
    <ConfirmDialog
      :open="Boolean(factureToVoid)"
      title="Annuler la facture"
      message="Conformément à la réglementation algérienne, les factures ne peuvent pas être supprimées. L'annulation marquera le document comme annulé et générera automatiquement un avoir dans le grand livre client."
      :entity-name="factureToVoid?.facture_number"
      confirm-label="Confirmer l'annulation"
      cancel-label="Conserver la facture"
      require-reason
      reason-label="Motif obligatoire d'annulation"
      reason-placeholder="Ex : Erreur de raison sociale, remplacée par une nouvelle facture..."
      is-destructive
      :loading="submitting"
      @confirm="handleConfirmVoid"
      @cancel="factureToVoid = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useFinanceStore, type Facture } from '../../stores/finance.store';
import {
  PageHeader,
  FilterBar,
  DataTable,
  Button,
  Badge,
  StatusPill,
  Money,
  DateTime,
  Modal,
  ConfirmDialog,
  FormField,
  Input,
  Select,
  Icon,
  type TableColumn,
  type FilterChip,
} from '../../components/ui';

const router = useRouter();
const financeStore = useFinanceStore();

const searchQuery = ref('');
const selectedType = ref('ALL');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const showCreateModal = ref(false);
const submitting = ref(false);
const createError = ref<string | null>(null);

const createForm = ref({
  orderId: '' as string | number,
  docType: 'FACTURE' as 'FACTURE' | 'PROFORMA' | 'BON_LIVRAISON',
  paymentMode: 'ON_CREDIT',
  transportMode: 'CAMIONNETTE',
  truckNumber: '',
  driverName: '',
});

const factureToVoid = ref<Facture | null>(null);

const columns: TableColumn[] = [
  { key: 'facture_number', label: 'N° document', role: 'id' },
  { key: 'created_at', label: 'Date', role: 'id' },
  { key: 'client_name', label: 'Client', role: 'text' },
  { key: 'order_number', label: 'Commande', role: 'id' },
  { key: 'payment_mode', label: 'Règlement', role: 'status' },
  { key: 'total_ttc', label: 'Total TTC', role: 'numeric' },
  { key: 'status', label: 'Statut', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const typeFilters = [
  { value: 'ALL', label: 'Tous' },
  { value: 'FACTURE', label: 'Factures fiscales' },
  { value: 'BON_LIVRAISON', label: 'Bons de livraison' },
  { value: 'PROFORMA', label: 'Proformas' },
];

const filterChips = computed<FilterChip[]>(() =>
  typeFilters.map((t) => ({
    id: t.value,
    label: t.label,
    active: selectedType.value === t.value,
  }))
);

const docTypeOptions = [
  { value: 'FACTURE', label: 'Facture fiscale officielle' },
  { value: 'BON_LIVRAISON', label: 'Bon de livraison (BL)' },
  { value: 'PROFORMA', label: 'Facture proforma' },
];

const paymentModeOptions = [
  { value: 'ON_CREDIT', label: 'À crédit (encours client)' },
  { value: 'ESPECE', label: 'Espèces (soumis au timbre fiscal)' },
  { value: 'CHEQUE', label: 'Chèque' },
  { value: 'VIREMENT', label: 'Virement bancaire' },
];

function getDocTypeLabel(type: string): string {
  switch (type) {
    case 'FACTURE':
      return 'Facture';
    case 'BON_LIVRAISON':
      return 'B.L.';
    case 'PROFORMA':
      return 'Proforma';
    default:
      return type;
  }
}

function getPaymentLabel(mode: string): string {
  switch (mode) {
    case 'ESPECE':
    case 'CASH':
      return 'Espèces';
    case 'CHEQUE':
    case 'CHECK':
      return 'Chèque';
    case 'VIREMENT':
    case 'TRANSFER':
      return 'Virement';
    case 'ON_CREDIT':
    case 'A_CREDIT':
      return 'À crédit';
    default:
      return mode || 'Non renseigné';
  }
}

async function loadFactures(page = 1) {
  await financeStore.fetchAdminFactures({
    page,
    pageSize: 25,
    docType: selectedType.value === 'ALL' ? undefined : selectedType.value,
    search: searchQuery.value.trim() || undefined,
  });
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    loadFactures(1);
  }, 300);
}

function setTypeFilter(t: string) {
  selectedType.value = t;
  loadFactures(1);
}

function resetFilters() {
  searchQuery.value = '';
  selectedType.value = 'ALL';
  loadFactures(1);
}

function changePage(p: number) {
  loadFactures(p);
}

function goToFacture(id: number) {
  router.push(`/portal/me/factures/${id}`);
}

function openCreateModal() {
  createError.value = null;
  showCreateModal.value = true;
}

async function handleCreateFacture() {
  const numericOrderId = Number(createForm.value.orderId);
  if (!numericOrderId || numericOrderId <= 0) return;
  createError.value = null;
  submitting.value = true;

  try {
    const doc = await financeStore.createFactureFromOrder(numericOrderId, {
      docType: createForm.value.docType,
      paymentMode: createForm.value.paymentMode,
      transportMode: createForm.value.transportMode || undefined,
      truckNumber: createForm.value.truckNumber || undefined,
      driverName: createForm.value.driverName || undefined,
    });
    showCreateModal.value = false;
    createForm.value.orderId = '';
    await loadFactures(1);
    router.push(`/portal/me/factures/${doc.id}`);
  } catch (err: any) {
    createError.value = err.message || 'Impossible d’émettre le document.';
  } finally {
    submitting.value = false;
  }
}

function openVoidModal(f: Facture) {
  factureToVoid.value = f;
}

async function handleConfirmVoid(reason: string) {
  if (!factureToVoid.value || !reason.trim()) return;
  submitting.value = true;

  try {
    await financeStore.voidFacture(factureToVoid.value.id, reason.trim());
    factureToVoid.value = null;
    await loadFactures(financeStore.meta.page);
  } catch (err: any) {
    console.error('Void facture failed', err);
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  loadFactures();
});
</script>

<style scoped>
.admin-factures-page {
  display: flex;
  flex-direction: column;
}

.doc-id-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
}

.doc-number {
  font-weight: 600;
  color: var(--color-ink);
  white-space: nowrap;
}

.amount-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.amount-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.client-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.client-name {
  font-weight: 500;
  color: var(--color-ink);
}

.client-code {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.order-ref {
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.total-strong {
  font-weight: 600;
  color: var(--color-ink);
}

.row-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1);
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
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

@media (max-width: 640px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
