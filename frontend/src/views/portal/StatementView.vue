<template>
  <div class="statement-page">
    <PageHeader
      class="no-print"
      title="Extrait de compte"
      subtitle="Consultez votre encours, votre plafond de crédit et l'historique de vos écritures."
      :breadcrumbs="[
        { label: 'Catalogue', to: '/' },
        { label: 'Extrait de compte' }
      ]"
    >
      <template #actions>
        <Button variant="secondary" size="dense" icon="printer" @click="handlePrint">
          Imprimer l'extrait
        </Button>
      </template>
    </PageHeader>

    <!-- Print-only Header -->
    <div class="print-header only-print">
      <div class="print-brand">
        <h2>{{ APP_BRAND_NAME }}</h2>
        <p>{{ APP_COMPANY_INFO.address }} • Tél : {{ APP_COMPANY_INFO.phone }}</p>
        <p>RC : {{ APP_COMPANY_INFO.rc }} • NIF : {{ APP_COMPANY_INFO.nif }} • NIS : {{ APP_COMPANY_INFO.nis }}</p>
      </div>
      <div class="print-client">
        <h3>Extrait de compte client</h3>
        <p><strong>Client :</strong> {{ financeStore.ledger.client?.name }} ({{ financeStore.ledger.client?.code }})</p>
        <p><strong>Date d'édition :</strong> {{ formatDate(new Date().toISOString()) }}</p>
      </div>
    </div>

    <!-- ERPNext KPI Summary -->
    <section class="kpi-grid">
      <StatCard
        v-if="Number(financeStore.ledger.summary.currentBalance) < 0"
        label="Avoir disponible (en votre faveur)"
        :amount="Math.abs(Number(financeStore.ledger.summary.currentBalance))"
        tone="success"
        meta="Crédit utilisable ou remboursable"
      />
      <StatCard
        v-else
        label="Solde débiteur actuel"
        :amount="financeStore.ledger.summary.currentBalance"
        meta="Montant net en cours"
      />
      <StatCard
        label="Plafond de crédit accordé"
        :amount="financeStore.ledger.summary.creditLimit"
        meta="Limite autorisée sur compte"
      />
      <StatCard
        label="Crédit restant disponible"
        :amount="financeStore.ledger.summary.availableCredit"
        meta="Capacité résiduelle d'achat à crédit"
      />
    </section>

    <!-- Clean Filters -->
    <Card class="no-print">
      <div class="filters-row">
        <FormField label="Du">
          <Input v-model="filterFrom" type="date" size="dense" variant="filled" @update:model-value="applyFilters" />
        </FormField>
        <FormField label="Au">
          <Input v-model="filterTo" type="date" size="dense" variant="filled" @update:model-value="applyFilters" />
        </FormField>
        <FormField label="Type d'opération" class="type-field">
          <Select
            v-model="filterType"
            size="dense"
            variant="filled"
            :options="typeOptions"
            @change="applyFilters"
          />
        </FormField>
        <div class="reset-align">
          <Button
            v-if="filterFrom || filterTo || filterType !== 'ALL'"
            variant="ghost"
            size="dense"
            icon="rotate-ccw"
            @click="resetFilters"
          >
            Réinitialiser
          </Button>
        </div>
      </div>
    </Card>

    <!-- Statement DataTable -->
    <DataTable
      :columns="columns"
      :data="financeStore.ledger.transactions"
      :loading="financeStore.loading"
      empty-title="Aucune opération enregistrée"
      empty-message="Aucune écriture comptable n'a été trouvée pour la période sélectionnée."
    >
      <template #cell-transactionDate="{ row }">
        <DateTime :value="row.transactionDate" />
      </template>

      <template #cell-description="{ row }">
        <span class="strong-text"><bdi dir="auto">{{ row.description }}</bdi></span>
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
        <span class="strong-text"><Money :amount="row.runningBalance" /></span>
      </template>
    </DataTable>

    <!-- Totals Reconciliation -->
    <Card v-if="financeStore.ledger.transactions.length > 0">
      <div class="totals-grid">
        <div class="total-item">
          <span class="total-label">Total débits</span>
          <span class="total-val"><Money :amount="financeStore.ledger.summary.totalDebits" /></span>
        </div>
        <div class="total-item">
          <span class="total-label">Total crédits</span>
          <span class="total-val"><Money :amount="financeStore.ledger.summary.totalCredits" /></span>
        </div>
        <div class="total-item">
          <span class="total-label">Solde net</span>
          <span class="total-val strong"><Money :amount="financeStore.ledger.summary.currentBalance" /></span>
        </div>
      </div>
    </Card>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useFinanceStore } from '../../stores/finance.store';
import { APP_BRAND_NAME, APP_COMPANY_INFO } from '../../lib/brand';
import { formatDate } from '../../lib/format';
import {
  PageHeader,
  StatCard,
  Card,
  DataTable,
  Button,
  StatusPill,
  Money,
  DateTime,
  FormField,
  Input,
  Select,
  type TableColumn,
} from '../../components/ui';

const financeStore = useFinanceStore();

const filterFrom = ref('');
const filterTo = ref('');
const filterType = ref('ALL');

const columns: TableColumn[] = [
  { key: 'transactionDate', label: 'Date', role: 'id' },
  { key: 'description', label: 'Description de l’opération', role: 'text' },
  { key: 'type', label: 'Type', role: 'status' },
  { key: 'debit', label: 'Débit', role: 'numeric' },
  { key: 'credit', label: 'Crédit', role: 'numeric' },
  { key: 'runningBalance', label: 'Solde progressif', role: 'numeric' },
];

const typeOptions = [
  { value: 'ALL', label: 'Toutes les opérations' },
  { value: 'INVOICE', label: 'Factures (débit)' },
  { value: 'PAYMENT', label: 'Règlements / versements (crédit)' },
  { value: 'CREDIT_NOTE', label: 'Avoirs (crédit)' },
];

async function loadStatement() {
  await financeStore.fetchMyStatement({
    fromDate: filterFrom.value || undefined,
    toDate: filterTo.value || undefined,
    type: filterType.value === 'ALL' ? undefined : filterType.value,
  });
}

function applyFilters() {
  loadStatement();
}

function resetFilters() {
  filterFrom.value = '';
  filterTo.value = '';
  filterType.value = 'ALL';
  loadStatement();
}

function handlePrint() {
  window.print();
}

onMounted(() => {
  loadStatement();
});
</script>

<style scoped>
.statement-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.filters-row {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.type-field {
  min-width: 240px;
}

.reset-align {
  padding-bottom: 1px;
}

.strong-text {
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

.total-val {
  font-size: var(--font-size-md);
  font-weight: 500;
  color: var(--color-ink);
}

.total-val.strong {
  font-weight: 600;
}

.only-print {
  display: none;
}

@media (max-width: 768px) {
  .kpi-grid,
  .totals-grid {
    grid-template-columns: 1fr;
  }
}

@media print {
  .no-print {
    display: none;
  }
  .only-print {
    display: flex;
  }
  .print-header {
    justify-content: space-between;
    border-bottom: 1px solid var(--color-ink);
    padding-bottom: var(--space-3);
    margin-bottom: var(--space-4);
  }
}
</style>
