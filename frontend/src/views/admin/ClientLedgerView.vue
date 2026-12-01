<template>
  <div class="client-ledger-page">
    <PageHeader
      :title="`Grand livre : ${financeStore.ledger.client?.name || 'Client'}`"
      :subtitle="`Code : ${financeStore.ledger.client?.code || 'Non attribué'}`"
      :breadcrumbs="[
        { label: 'Clients', to: '/admin/clients/pending' },
        { label: financeStore.ledger.client?.name || 'Client', to: `/admin/clients/${clientId}` },
        { label: 'Grand livre' }
      ]"
    >
      <template v-if="financeStore.ledger.client?.status" #title-extra>
        <StatusPill :status="financeStore.ledger.client.status" />
      </template>

      <template #actions>
        <Button variant="secondary" size="dense" icon="printer" @click="handlePrint">
          Imprimer
        </Button>
        <Button variant="primary" size="dense" icon="plus" @click="openPaymentModal">
          Enregistrer un versement
        </Button>
      </template>
    </PageHeader>

    <!-- ERPNext KPI Number Cards (0,00 DA stays neutral, never red!) -->
    <section class="kpi-grid">
      <StatCard
        label="Encours actuel (solde dû)"
        :amount="financeStore.ledger.summary.currentBalance"
        :tone="Number(financeStore.ledger.summary.currentBalance) > Number(financeStore.ledger.summary.creditLimit) && Number(financeStore.ledger.summary.creditLimit) > 0 ? 'danger' : 'neutral'"
        meta="Créance commerciale nette en cours"
      />
      <StatCard
        label="Plafond de crédit accordé"
        :amount="financeStore.ledger.summary.creditLimit"
        meta="Plafond maximum autorisé"
      />
      <StatCard
        label="Crédit restant disponible"
        :amount="financeStore.ledger.summary.availableCredit"
        meta="Marge disponible pour achats à crédit"
      />
    </section>

    <!-- Filter Toolbar -->
    <div class="ledger-toolbar no-print">
      <h2 class="section-heading">Écritures comptables</h2>
      <div class="toolbar-controls">
        <Select
          v-model="filterType"
          size="dense"
          variant="filled"
          :options="typeFilterOptions"
          class="type-select"
          @change="applyFilters"
        />
      </div>
    </div>

    <!-- Ledger DataTable -->
    <DataTable
      :columns="columns"
      :data="financeStore.ledger.transactions"
      :loading="financeStore.loading"
      empty-title="Aucune écriture comptable"
      empty-message="Ce client ne dispose d'aucune transaction financière enregistrée pour ce filtre."
    >
      <template #cell-transactionDate="{ row }">
        <DateTime :value="row.transactionDate" />
      </template>

      <template #cell-description="{ row }">
        <span class="desc-text"><bdi dir="auto">{{ row.description }}</bdi></span>
      </template>

      <template #cell-type="{ row }">
        <StatusPill :status="row.type" size="dense" />
      </template>

      <template #cell-debit="{ row }">
        <Money v-if="Number(row.debit) > 0" :amount="row.debit" />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-credit="{ row }">
        <Money v-if="Number(row.credit) > 0" :amount="row.credit" highlight-positive />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-runningBalance="{ row }">
        <span class="balance-strong">
          <Money :amount="row.runningBalance" />
        </span>
      </template>

      <template #cell-createdByName="{ row }">
        <span class="text-muted">{{ row.createdByName || 'Système' }}</span>
      </template>
    </DataTable>

    <!-- Totals Reconciliation Bar -->
    <Card v-if="financeStore.ledger.transactions.length > 0" class="totals-card">
      <div class="totals-grid">
        <div class="total-item">
          <span class="total-label">Total débits</span>
          <span class="total-value"><Money :amount="financeStore.ledger.summary.totalDebits" /></span>
        </div>
        <div class="total-item">
          <span class="total-label">Total crédits</span>
          <span class="total-value"><Money :amount="financeStore.ledger.summary.totalCredits" /></span>
        </div>
        <div class="total-item">
          <span class="total-label">Solde net</span>
          <span class="total-value strong"><Money :amount="financeStore.ledger.summary.currentBalance" /></span>
        </div>
      </div>
    </Card>

    <!-- Record Payment Modal -->
    <Modal
      :open="showPaymentModal"
      title="Enregistrer un versement client"
      max-width="sm"
      @close="showPaymentModal = false"
    >
      <form id="record-payment-form" class="modal-form" @submit.prevent="handleRecordPayment">
        <FormField label="Montant du règlement (DA)" required>
          <Input
            v-model="paymentForm.amount"
            type="number"
            step="0.01"
            min="1"
            required
            placeholder="Ex : 50000"
          />
        </FormField>

        <FormField label="Mode de règlement" required>
          <Select v-model="paymentForm.method" :options="paymentMethodOptions" />
        </FormField>

        <FormField label="Référence / N° chèque ou bordereau">
          <Input
            v-model="paymentForm.reference"
            placeholder="Ex : CHQ-BNA-8829103"
          />
        </FormField>

        <FormField label="Date d'encaissement">
          <Input v-model="paymentForm.paymentDate" type="date" />
        </FormField>

        <div v-if="paymentError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ paymentError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="showPaymentModal = false">Annuler</Button>
        <Button
          type="submit"
          form="record-payment-form"
          variant="primary"
          :loading="submitting"
          :disabled="!Number(paymentForm.amount)"
        >
          Enregistrer le versement
        </Button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useFinanceStore } from '../../stores/finance.store';
import {
  PageHeader,
  StatCard,
  Card,
  DataTable,
  Button,
  StatusPill,
  Money,
  DateTime,
  Modal,
  FormField,
  Input,
  Select,
  Icon,
  type TableColumn,
} from '../../components/ui';

const route = useRoute();
const financeStore = useFinanceStore();

const filterType = ref('ALL');
const showPaymentModal = ref(false);
const submitting = ref(false);
const paymentError = ref<string | null>(null);

const paymentForm = ref({
  amount: '' as string | number,
  method: 'CASH' as 'CASH' | 'CHECK' | 'TRANSFER',
  reference: '',
  paymentDate: new Date().toISOString().substring(0, 10),
});

const clientId = ref(parseInt(route.params.id as string, 10));

const columns: TableColumn[] = [
  { key: 'transactionDate', label: 'Date', role: 'id' },
  { key: 'description', label: 'Libellé de l’opération', role: 'text' },
  { key: 'type', label: 'Type', role: 'status' },
  { key: 'debit', label: 'Débit', role: 'numeric' },
  { key: 'credit', label: 'Crédit', role: 'numeric' },
  { key: 'runningBalance', label: 'Solde progressif', role: 'numeric' },
  { key: 'createdByName', label: 'Opérateur', role: 'text' },
];

const typeFilterOptions = [
  { value: 'ALL', label: 'Toutes les opérations' },
  { value: 'INVOICE', label: 'Factures (débit)' },
  { value: 'PAYMENT', label: 'Versements (crédit)' },
  { value: 'CREDIT_NOTE', label: 'Avoirs (crédit)' },
];

const paymentMethodOptions = [
  { value: 'CASH', label: 'Espèces (versement direct caisse)' },
  { value: 'CHECK', label: 'Chèque bancaire' },
  { value: 'TRANSFER', label: 'Virement bancaire' },
];

async function loadLedger() {
  if (isNaN(clientId.value)) return;
  await financeStore.fetchClientLedger(clientId.value, {
    type: filterType.value === 'ALL' ? undefined : filterType.value,
  });
}

function applyFilters() {
  loadLedger();
}

function handlePrint() {
  window.print();
}

function openPaymentModal() {
  paymentError.value = null;
  showPaymentModal.value = true;
}

async function handleRecordPayment() {
  const numericAmount = Number(paymentForm.value.amount);
  if (!numericAmount || numericAmount <= 0) return;
  paymentError.value = null;
  submitting.value = true;

  try {
    await financeStore.recordClientPayment(clientId.value, {
      amount: numericAmount,
      method: paymentForm.value.method,
      reference: paymentForm.value.reference || undefined,
      paymentDate: paymentForm.value.paymentDate || undefined,
    });
    showPaymentModal.value = false;
    paymentForm.value.amount = '';
    paymentForm.value.reference = '';
    await loadLedger();
  } catch (err: any) {
    paymentError.value = err.message || 'Impossible d’enregistrer le versement.';
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  loadLedger();
});
</script>

<style scoped>
.client-ledger-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.ledger-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.section-heading {
  font-size: var(--font-size-md);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0;
}

.toolbar-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.type-select {
  min-width: 210px;
}

.desc-text {
  font-weight: 500;
  color: var(--color-ink);
}

.balance-strong {
  font-weight: 600;
  color: var(--color-ink);
}

.totals-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.total-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.total-label {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.total-value {
  font-size: var(--font-size-md);
  font-weight: 500;
  color: var(--color-ink);
}

.total-value.strong {
  font-weight: 600;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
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

@media (max-width: 768px) {
  .kpi-grid,
  .totals-grid {
    grid-template-columns: 1fr;
  }
}
</style>
