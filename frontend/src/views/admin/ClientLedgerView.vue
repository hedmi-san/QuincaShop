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
        <Button
          v-if="!financeStore.ledger.client?.isDefault"
          variant="secondary"
          size="dense"
          icon="sliders"
          @click="openAdjustmentModal"
        >
          Ajustement manuel
        </Button>
        <Button
          v-if="availableAvoir > 0 && !financeStore.ledger.client?.isDefault"
          variant="secondary"
          size="dense"
          icon="rotate-ccw"
          @click="openRefundModal"
        >
          Rembourser un avoir
        </Button>
        <Button variant="primary" size="dense" icon="plus" @click="openPaymentModal">
          Enregistrer un versement
        </Button>
      </template>
    </PageHeader>

    <!-- KPI Cards (Clearly distinguishes Debt vs Avoir; 0,00 DA stays neutral) -->
    <section class="kpi-grid">
      <StatCard
        v-if="availableAvoir > 0"
        label="Avoir client (en sa faveur)"
        :amount="availableAvoir"
        tone="success"
        meta="Crédit disponible ou remboursable au client"
      />
      <StatCard
        v-else
        label="Encours actuel (solde dû)"
        :amount="financeStore.ledger.summary.currentBalance"
        :tone="
          Number(financeStore.ledger.summary.currentBalance) > Number(financeStore.ledger.summary.creditLimit) &&
          Number(financeStore.ledger.summary.creditLimit) > 0
            ? 'danger'
            : 'neutral'
        "
        :meta="
          Number(financeStore.ledger.summary.pendingCreditExposure) > 0
            ? `Plus ${formatMoney(financeStore.ledger.summary.pendingCreditExposure || 0)} en commandes crédit en cours`
            : 'Créance commerciale livrée nette'
        "
      />
      <StatCard
        label="Plafond de crédit accordé"
        :amount="financeStore.ledger.summary.creditLimit"
        meta="Plafond maximum autorisé"
      />
      <StatCard
        label="Crédit restant disponible"
        :amount="financeStore.ledger.summary.availableCredit"
        meta="Marge disponible (hors commandes en cours)"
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
        <span v-if="Number(row.runningBalance) < 0" class="avoir-balance">
          Avoir <Money :amount="Math.abs(Number(row.runningBalance))" />
        </span>
        <span v-else class="balance-strong">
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
          <span class="total-label">
            {{ availableAvoir > 0 ? 'Avoir net en faveur du client' : 'Solde net dû' }}
          </span>
          <span class="total-value strong" :class="{ 'avoir-balance': availableAvoir > 0 }">
            <Money :amount="availableAvoir > 0 ? availableAvoir : financeStore.ledger.summary.currentBalance" />
          </span>
        </div>
      </div>
    </Card>

    <!-- Record Payment Modal (with optional explicit order allocations) -->
    <Modal
      :open="showPaymentModal"
      title="Enregistrer un versement client"
      max-width="md"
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

        <div class="form-row-2">
          <FormField label="Mode de règlement" required>
            <Select v-model="paymentForm.method" :options="paymentMethodOptions" />
          </FormField>

          <FormField label="Date d'encaissement">
            <Input v-model="paymentForm.paymentDate" type="date" />
          </FormField>
        </div>

        <FormField label="Référence / N° chèque ou bordereau">
          <Input
            v-model="paymentForm.reference"
            placeholder="Ex : CHQ-BNA-8829103"
          />
        </FormField>

        <!-- Optional per-order allocation -->
        <div v-if="unpaidOrders.length > 0" class="allocations-section">
          <div class="allocations-header">
            <span class="allocations-title">Affectation aux commandes non soldées (optionnel)</span>
            <Button type="button" variant="ghost" size="dense" @click="autoAllocateFifo">
              Répartir automatiquement
            </Button>
          </div>
          <div class="allocations-list">
            <div v-for="ord in unpaidOrders" :key="ord.id" class="allocation-row">
              <div class="alloc-meta">
                <span class="font-mono strong-text">{{ ord.orderNumber }}</span>
                <span class="text-muted-xs">Reste dû : <Money :amount="ord.remainingAmount" /></span>
              </div>
              <div class="alloc-input-wrap">
                <Input
                  v-model="orderAllocationInputs[ord.id]"
                  type="number"
                  min="0"
                  :max="ord.remainingAmount"
                  step="0.01"
                  size="dense"
                  placeholder="0"
                />
              </div>
            </div>
          </div>
          <div v-if="totalAllocated > 0" class="alloc-summary">
            <span class="text-muted-xs">Total affecté : <Money :amount="totalAllocated" /></span>
            <span
              v-if="totalAllocated > Number(paymentForm.amount || 0)"
              class="alloc-over-error"
            >
              Dépasse le montant du versement
            </span>
          </div>
        </div>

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
          :disabled="!Number(paymentForm.amount) || totalAllocated > Number(paymentForm.amount || 0)"
        >
          Enregistrer le versement
        </Button>
      </template>
    </Modal>

    <!-- Standalone Client Refund Modal (Remboursement d'avoir) -->
    <Modal
      :open="showRefundModal"
      title="Rembourser un avoir client"
      max-width="sm"
      @close="showRefundModal = false"
    >
      <form id="record-refund-form" class="modal-form" @submit.prevent="handleRecordRefund">
        <div class="avoir-info-banner">
          <span>Avoir disponible en faveur du client :</span>
          <strong><Money :amount="availableAvoir" /></strong>
        </div>

        <FormField label="Montant remboursé (DA)" required>
          <Input
            v-model="refundForm.amount"
            type="number"
            step="0.01"
            min="1"
            :max="availableAvoir"
            required
            placeholder="Ex : 15000"
          />
        </FormField>

        <div class="form-row-2">
          <FormField label="Mode de remboursement" required>
            <Select v-model="refundForm.method" :options="paymentMethodOptions" />
          </FormField>

          <FormField label="Date">
            <Input v-model="refundForm.refundDate" type="date" />
          </FormField>
        </div>

        <FormField label="Référence (chèque / virement / reçu)">
          <Input v-model="refundForm.reference" placeholder="Optionnel" />
        </FormField>

        <FormField label="Motif du remboursement" required>
          <Textarea
            v-model="refundForm.reason"
            required
            placeholder="Ex : Remboursement d'un trop-perçu ou d'un avoir suite retour..."
          />
        </FormField>

        <div v-if="refundError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ refundError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="showRefundModal = false">Annuler</Button>
        <Button
          type="submit"
          form="record-refund-form"
          variant="primary"
          :loading="submitting"
          :disabled="!Number(refundForm.amount) || Number(refundForm.amount) > availableAvoir || refundForm.reason.trim().length < 3"
        >
          Confirmer le remboursement
        </Button>
      </template>
    </Modal>

    <!-- Manual Ledger Adjustment Modal -->
    <Modal
      :open="showAdjustmentModal"
      title="Enregistrer un ajustement manuel"
      max-width="sm"
      @close="showAdjustmentModal = false"
    >
      <form id="record-adjustment-form" class="modal-form" @submit.prevent="handleRecordAdjustment">
        <FormField label="Sens de l'écriture" required>
          <Select v-model="adjustmentForm.direction" :options="adjustmentDirectionOptions" />
        </FormField>

        <div class="form-row-2">
          <FormField label="Montant (DA)" required>
            <Input
              v-model="adjustmentForm.amount"
              type="number"
              step="0.01"
              min="1"
              required
              placeholder="Ex : 5000"
            />
          </FormField>

          <FormField label="Date comptable">
            <Input v-model="adjustmentForm.transactionDate" type="date" />
          </FormField>
        </div>

        <FormField label="Motif justificatif" required>
          <Textarea
            v-model="adjustmentForm.reason"
            required
            placeholder="Ex : Remise commerciale exceptionnelle, solde antérieur, régularisation..."
          />
        </FormField>

        <div v-if="adjustmentError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ adjustmentError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="showAdjustmentModal = false">Annuler</Button>
        <Button
          type="submit"
          form="record-adjustment-form"
          variant="primary"
          :loading="submitting"
          :disabled="!Number(adjustmentForm.amount) || adjustmentForm.reason.trim().length < 3"
        >
          Enregistrer l'ajustement
        </Button>
      </template>
    </Modal>

    <Toast v-if="toastMsg" :message="toastMsg" :tone="toastTone" @close="toastMsg = ''" />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useFinanceStore, type UnpaidOrderOption } from '../../stores/finance.store';
import { formatMoney } from '../../lib/format';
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
  Textarea,
  Toast,
  Icon,
  type TableColumn,
} from '../../components/ui';

const route = useRoute();
const financeStore = useFinanceStore();

const filterType = ref('ALL');
const submitting = ref(false);
const toastMsg = ref('');
const toastTone = ref<'success' | 'danger' | 'warning' | 'info'>('success');

function showToast(msg: string, tone: 'success' | 'danger' | 'warning' | 'info' = 'success') {
  toastMsg.value = msg;
  toastTone.value = tone;
  setTimeout(() => {
    if (toastMsg.value === msg) toastMsg.value = '';
  }, 4000);
}

// Payment Modal
const showPaymentModal = ref(false);
const paymentError = ref<string | null>(null);
const unpaidOrders = ref<UnpaidOrderOption[]>([]);
const orderAllocationInputs = reactive<Record<number, string | number>>({});
const paymentForm = ref({
  amount: '' as string | number,
  method: 'CASH' as 'CASH' | 'CHECK' | 'TRANSFER',
  reference: '',
  paymentDate: new Date().toISOString().substring(0, 10),
});

// Refund Modal
const showRefundModal = ref(false);
const refundError = ref<string | null>(null);
const refundForm = ref({
  amount: '' as string | number,
  method: 'CASH' as 'CASH' | 'CHECK' | 'TRANSFER',
  reference: '',
  reason: '',
  refundDate: new Date().toISOString().substring(0, 10),
});

// Adjustment Modal
const showAdjustmentModal = ref(false);
const adjustmentError = ref<string | null>(null);
const adjustmentForm = ref({
  direction: 'CREDIT' as 'DEBIT' | 'CREDIT',
  amount: '' as string | number,
  reason: '',
  transactionDate: new Date().toISOString().substring(0, 10),
});

const clientId = ref(parseInt(route.params.id as string, 10));

const availableAvoir = computed(() => {
  const bal = Number(financeStore.ledger.summary.currentBalance || 0);
  return bal < 0 ? Math.round(Math.abs(bal) * 100) / 100 : 0;
});

const totalAllocated = computed(() => {
  let sum = 0;
  for (const ord of unpaidOrders.value) {
    const val = Number(orderAllocationInputs[ord.id] || 0);
    if (val > 0) sum += val;
  }
  return Math.round(sum * 100) / 100;
});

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
  { value: 'INVOICE', label: 'Ventes / Factures (débit)' },
  { value: 'PAYMENT', label: 'Versements (crédit)' },
  { value: 'CREDIT_NOTE', label: 'Avoirs / Retours (crédit)' },
  { value: 'REFUND', label: 'Remboursements (débit)' },
  { value: 'ADJUSTMENT', label: 'Ajustements manuels' },
];

const paymentMethodOptions = [
  { value: 'CASH', label: 'Espèces (caisse magasin)' },
  { value: 'CHECK', label: 'Chèque bancaire' },
  { value: 'TRANSFER', label: 'Virement bancaire' },
];

const adjustmentDirectionOptions = [
  { value: 'CREDIT', label: 'Crédit (réduire la dette / accorder une remise)' },
  { value: 'DEBIT', label: 'Débit (ajouter une dette / solde antérieur)' },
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

async function openPaymentModal() {
  paymentError.value = null;
  for (const k of Object.keys(orderAllocationInputs)) {
    delete orderAllocationInputs[Number(k)];
  }
  showPaymentModal.value = true;
  unpaidOrders.value = await financeStore.fetchClientUnpaidOrders(clientId.value);
}

function autoAllocateFifo() {
  let remaining = Number(paymentForm.value.amount || 0);
  for (const ord of unpaidOrders.value) {
    if (remaining <= 0) {
      orderAllocationInputs[ord.id] = '';
      continue;
    }
    const alloc = Math.min(remaining, ord.remainingAmount);
    orderAllocationInputs[ord.id] = Math.round(alloc * 100) / 100;
    remaining = Math.round((remaining - alloc) * 100) / 100;
  }
}

async function handleRecordPayment() {
  const numericAmount = Number(paymentForm.value.amount);
  if (!numericAmount || numericAmount <= 0) return;
  paymentError.value = null;
  submitting.value = true;

  const allocations = unpaidOrders.value
    .map((ord) => ({
      orderId: ord.id,
      amount: Math.round(Number(orderAllocationInputs[ord.id] || 0) * 100) / 100,
    }))
    .filter((a) => a.amount > 0);

  try {
    const pay = await financeStore.recordClientPayment(clientId.value, {
      amount: numericAmount,
      method: paymentForm.value.method,
      reference: paymentForm.value.reference || undefined,
      paymentDate: paymentForm.value.paymentDate || undefined,
      allocations: allocations.length > 0 ? allocations : undefined,
    });
    showPaymentModal.value = false;
    paymentForm.value.amount = '';
    paymentForm.value.reference = '';
    showToast(`Versement ${pay.payment_number} enregistré.`);
    await loadLedger();
  } catch (err: any) {
    paymentError.value = err.message || 'Impossible d’enregistrer le versement.';
  } finally {
    submitting.value = false;
  }
}

function openRefundModal() {
  refundError.value = null;
  refundForm.value.amount = availableAvoir.value;
  refundForm.value.method = 'CASH';
  refundForm.value.reference = '';
  refundForm.value.reason = '';
  showRefundModal.value = true;
}

async function handleRecordRefund() {
  const numericAmount = Number(refundForm.value.amount);
  if (!numericAmount || numericAmount <= 0) return;
  refundError.value = null;
  submitting.value = true;

  try {
    const rf = await financeStore.recordClientRefund(clientId.value, {
      amount: numericAmount,
      method: refundForm.value.method,
      reference: refundForm.value.reference || undefined,
      reason: refundForm.value.reason.trim(),
      refundDate: refundForm.value.refundDate || undefined,
    });
    showRefundModal.value = false;
    showToast(`Remboursement ${rf.refund_number} enregistré.`);
    await loadLedger();
  } catch (err: any) {
    refundError.value = err.message || 'Impossible d’enregistrer le remboursement.';
  } finally {
    submitting.value = false;
  }
}

function openAdjustmentModal() {
  adjustmentError.value = null;
  adjustmentForm.value.direction = 'CREDIT';
  adjustmentForm.value.amount = '';
  adjustmentForm.value.reason = '';
  showAdjustmentModal.value = true;
}

async function handleRecordAdjustment() {
  const numericAmount = Number(adjustmentForm.value.amount);
  if (!numericAmount || numericAmount <= 0) return;
  adjustmentError.value = null;
  submitting.value = true;

  try {
    await financeStore.recordClientAdjustment(clientId.value, {
      direction: adjustmentForm.value.direction,
      amount: numericAmount,
      reason: adjustmentForm.value.reason.trim(),
      transactionDate: adjustmentForm.value.transactionDate || undefined,
    });
    showAdjustmentModal.value = false;
    showToast('Ajustement comptable enregistré.');
    await loadLedger();
  } catch (err: any) {
    adjustmentError.value = err.message || 'Impossible d’enregistrer l’ajustement.';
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
  min-width: 230px;
}

.desc-text {
  font-weight: 500;
  color: var(--color-ink);
}

.balance-strong {
  font-weight: 600;
  color: var(--color-ink);
}

.avoir-balance {
  font-weight: 600;
  color: var(--color-success-text);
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

.form-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.avoir-info-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-success-tint);
  border: 1px solid var(--color-success-border);
  color: var(--color-success-text);
  font-size: var(--font-size-sm);
}

.allocations-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
}

.allocations-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.allocations-title {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.allocations-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 180px;
  overflow-y: auto;
}

.allocation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2);
  background-color: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
}

.alloc-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.strong-text {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-ink);
}

.text-muted-xs {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.alloc-input-wrap {
  width: 130px;
}

.alloc-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: var(--space-1);
}

.alloc-over-error {
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-danger-text);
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
  .totals-grid,
  .form-row-2 {
    grid-template-columns: 1fr;
  }
}
</style>
