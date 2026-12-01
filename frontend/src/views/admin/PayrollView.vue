<template>
  <div class="admin-payroll-page">
    <PageHeader
      class="no-print"
      title="Livre de paie"
      subtitle="Salaires mensuels, primes de l'Aïd, primes de rendement et retenues."
    >
      <template #actions>
        <Button
          variant="secondary"
          size="dense"
          icon="printer"
          :disabled="erpStore.salaries.length === 0"
          @click="printPayroll"
        >
          Imprimer
        </Button>
        <Button
          variant="primary"
          size="dense"
          icon="sparkles"
          :loading="generating"
          @click="showGenerateConfirm = true"
        >
          Générer la paie
        </Button>
      </template>
    </PageHeader>

    <!-- Print-only official header -->
    <div class="print-only print-header">
      <div class="print-brand">
        <h2>{{ APP_BRAND_NAME }}</h2>
        <p>RC : {{ APP_COMPANY_INFO.rc }} • NIF : {{ APP_COMPANY_INFO.nif }}</p>
      </div>
      <div class="print-meta">
        <h3>Livre de paie mensuel</h3>
        <p><strong>Période :</strong> {{ formatPeriodLabel(selectedPeriod) }}</p>
        <p><strong>Date d'édition :</strong> {{ formatDate(new Date().toISOString()) }}</p>
      </div>
    </div>

    <!-- Period Selection Toolbar -->
    <div class="period-toolbar no-print">
      <div class="period-controls">
        <span class="period-label">Période mensuelle</span>
        <Input
          v-model="selectedPeriodMonth"
          type="month"
          size="dense"
          variant="filled"
          class="period-input"
          @update:model-value="onPeriodChange"
        />
        <Button variant="secondary" size="dense" icon="refresh-cw" @click="loadSalaries">
          Actualiser
        </Button>
      </div>
      <Badge tone="neutral">{{ formatPeriodLabel(selectedPeriod) }}</Badge>
    </div>

    <!-- ERPNext KPI Summary -->
    <section class="kpi-grid">
      <StatCard
        label="Masse salariale nette"
        :amount="erpStore.payrollSummary.totalNet"
        :meta="`${erpStore.payrollSummary.employeeCount} bulletin(s) calculé(s)`"
      />
      <StatCard
        label="Total salaires de base"
        :amount="erpStore.payrollSummary.totalBase"
        meta="Salaires contractuels"
      />
      <StatCard
        label="Primes & bonus"
        :amount="erpStore.payrollSummary.totalBonus1 + erpStore.payrollSummary.totalBonus2"
        meta="Aïd et rendement cumulés"
      />
      <StatCard
        label="Retenues & avances"
        :amount="erpStore.payrollSummary.totalDeductions"
        meta="Déductions sur période"
      />
      <StatCard
        label="Avancement des règlements"
        :value="`${erpStore.payrollSummary.paidCount} / ${erpStore.payrollSummary.employeeCount} payés`"
        :meta="`${paymentPercentage} % réglés`"
      />
    </section>

    <!-- Payroll DataTable -->
    <DataTable
      :columns="columns"
      :data="erpStore.salaries"
      :loading="erpStore.loading"
      :empty-title="`Aucun bulletin pour ${formatPeriodLabel(selectedPeriod)}`"
      empty-message="Générez la paie du mois pour initialiser automatiquement les bulletins du personnel actif."
      empty-action-label="Générer la paie du mois"
      @empty-action="showGenerateConfirm = true"
    >
      <template #cell-employee_name="{ row }">
        <div class="emp-cell">
          <span class="strong-text"><bdi dir="auto">{{ row.employee_name }}</bdi></span>
          <span class="muted-xs">{{ row.employee_position || 'Personnel' }}</span>
        </div>
      </template>

      <template #cell-base_salary="{ row }">
        <Money :amount="row.base_salary" />
      </template>

      <template #cell-bonus1="{ row }">
        <Money v-if="Number(row.bonus1) > 0" :amount="row.bonus1" />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-bonus2="{ row }">
        <Money v-if="Number(row.bonus2) > 0" :amount="row.bonus2" />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-deductions="{ row }">
        <Money v-if="Number(row.deductions) > 0" :amount="row.deductions" />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-total="{ row }">
        <span class="strong-text"><Money :amount="row.total" /></span>
      </template>

      <template #cell-paid="{ row }">
        <div class="paid-cell">
          <StatusPill :status="row.paid ? 'PAID' : 'PENDING'" />
          <span v-if="row.paid && row.payment_date" class="muted-xs">
            le <DateTime :value="row.payment_date" />
          </span>
        </div>
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions no-print">
          <Button
            v-if="!row.paid"
            variant="primary"
            size="dense"
            icon="check"
            @click="markPaidDirect(row)"
          >
            Payer
          </Button>
          <Button
            variant="ghost"
            size="dense"
            icon="pencil"
            icon-only
            aria-label="Ajuster le bulletin"
            title="Ajuster primes et retenues"
            @click="openEditModal(row)"
          />
        </div>
      </template>
    </DataTable>

    <!-- Print Footer Signatures -->
    <div class="print-only print-footer">
      <div class="sign-box">
        <p><strong>Visa comptable / établi par :</strong></p>
        <div class="sign-space" />
      </div>
      <div class="sign-box">
        <p><strong>Approbation direction / gérant :</strong></p>
        <div class="sign-space" />
      </div>
    </div>

    <!-- Edit Salary Modal -->
    <Modal
      :open="showEditModal"
      :title="`Ajustement bulletin : ${editingSalary?.employee_name || ''}`"
      max-width="md"
      @close="closeModal"
    >
      <form v-if="editingSalary" id="salary-form" class="modal-form" @submit.prevent="submitSalaryUpdate">
        <div v-if="modalError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ modalError }}</span>
        </div>

        <div class="summary-strip">
          <span>Période : <strong>{{ formatPeriodLabel(editingSalary.period) }}</strong></span>
          <span>Salaire de base : <strong><Money :amount="editingSalary.base_salary" /></strong></span>
        </div>

        <div class="form-row">
          <FormField label="Prime de l'Aïd / fêtes (DA)" helper="Prime exceptionnelle">
            <Input v-model="editForm.bonus1" type="number" step="500" min="0" />
          </FormField>

          <FormField label="Prime de rendement (DA)" helper="Productivité et assiduité">
            <Input v-model="editForm.bonus2" type="number" step="500" min="0" />
          </FormField>
        </div>

        <div class="form-row">
          <FormField label="Retenues / avances (DA)" helper="Avances déjà perçues ou absences">
            <Input v-model="editForm.deductions" type="number" step="500" min="0" />
          </FormField>

          <FormField label="Net à payer prévisionnel">
            <div class="net-preview-box">
              <Money :amount="computedTotalPreview" />
            </div>
          </FormField>
        </div>

        <div class="form-row">
          <FormField label="Statut de paiement">
            <Select v-model="editForm.paidStr" :options="paidOptions" />
          </FormField>

          <FormField v-if="editForm.paidStr === 'true'" label="Date de paiement">
            <Input v-model="editForm.paymentDate" type="date" />
          </FormField>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="closeModal">Annuler</Button>
        <Button type="submit" form="salary-form" variant="primary" :loading="submitting">
          Enregistrer les modifications
        </Button>
      </template>
    </Modal>

    <!-- Generate Payroll Confirm Dialog -->
    <ConfirmDialog
      :open="showGenerateConfirm"
      title="Générer la paie du mois"
      :message="`Tous les collaborateurs actifs seront automatiquement inclus dans le livre de paie pour ${formatPeriodLabel(selectedPeriod)}.`"
      confirm-label="Générer la paie"
      :loading="generating"
      @confirm="handleGeneratePayroll"
      @cancel="showGenerateConfirm = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useErpStore, type SalaryItem } from '../../stores/erp.store';
import { APP_BRAND_NAME, APP_COMPANY_INFO } from '../../lib/brand';
import { formatDate } from '../../lib/format';
import {
  PageHeader,
  StatCard,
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
} from '../../components/ui';

const erpStore = useErpStore();

const now = new Date();
const selectedPeriodMonth = ref(now.toISOString().substring(0, 7));
const selectedPeriod = computed(() => `${selectedPeriodMonth.value}-01`);

const generating = ref(false);
const showGenerateConfirm = ref(false);
const showEditModal = ref(false);
const editingSalary = ref<SalaryItem | null>(null);
const submitting = ref(false);
const modalError = ref<string | null>(null);

const editForm = ref({
  bonus1: 0 as number | string,
  bonus2: 0 as number | string,
  deductions: 0 as number | string,
  paidStr: 'false',
  paymentDate: new Date().toISOString().substring(0, 10),
});

const columns: TableColumn[] = [
  { key: 'employee_name', label: 'Collaborateur', role: 'text' },
  { key: 'base_salary', label: 'Base', role: 'numeric' },
  { key: 'bonus1', label: 'Prime Aïd', role: 'numeric' },
  { key: 'bonus2', label: 'Prime rend.', role: 'numeric' },
  { key: 'deductions', label: 'Retenues', role: 'numeric' },
  { key: 'total', label: 'Net à payer', role: 'numeric' },
  { key: 'paid', label: 'Règlement', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const paidOptions = [
  { value: 'false', label: 'En attente de paiement' },
  { value: 'true', label: 'Payé / réglé' },
];

const computedTotalPreview = computed(() => {
  if (!editingSalary.value) return 0;
  const base = Number(editingSalary.value.base_salary) || 0;
  const b1 = Number(editForm.value.bonus1) || 0;
  const b2 = Number(editForm.value.bonus2) || 0;
  const ded = Number(editForm.value.deductions) || 0;
  return Math.max(0, base + b1 + b2 - ded);
});

const paymentPercentage = computed(() => {
  const total = erpStore.payrollSummary.employeeCount;
  if (!total) return 0;
  return Math.round((erpStore.payrollSummary.paidCount / total) * 100);
});

onMounted(() => {
  loadSalaries();
});

async function loadSalaries() {
  await erpStore.fetchSalaries(selectedPeriod.value);
}

function onPeriodChange() {
  loadSalaries();
}

async function handleGeneratePayroll() {
  generating.value = true;
  try {
    await erpStore.generatePayroll(selectedPeriod.value);
    showGenerateConfirm.value = false;
  } catch (err: any) {
    console.error('Payroll generation error', err);
  } finally {
    generating.value = false;
  }
}

function openEditModal(salary: SalaryItem) {
  editingSalary.value = salary;
  modalError.value = null;
  editForm.value = {
    bonus1: Number(salary.bonus1) || 0,
    bonus2: Number(salary.bonus2) || 0,
    deductions: Number(salary.deductions) || 0,
    paidStr: salary.paid ? 'true' : 'false',
    paymentDate: salary.payment_date
      ? salary.payment_date.substring(0, 10)
      : new Date().toISOString().substring(0, 10),
  };
  showEditModal.value = true;
}

function closeModal() {
  showEditModal.value = false;
  editingSalary.value = null;
  modalError.value = null;
}

async function submitSalaryUpdate() {
  if (!editingSalary.value) return;
  submitting.value = true;
  modalError.value = null;
  const isPaid = editForm.value.paidStr === 'true';

  try {
    await erpStore.updateSalary(editingSalary.value.id, {
      bonus1: Number(editForm.value.bonus1) || 0,
      bonus2: Number(editForm.value.bonus2) || 0,
      deductions: Number(editForm.value.deductions) || 0,
      paid: isPaid,
      paymentDate: isPaid ? editForm.value.paymentDate : undefined,
    });
    closeModal();
  } catch (err: any) {
    modalError.value = err.message || 'Erreur lors de la mise à jour du bulletin.';
  } finally {
    submitting.value = false;
  }
}

async function markPaidDirect(salary: SalaryItem) {
  try {
    await erpStore.updateSalary(salary.id, {
      paid: true,
      paymentDate: new Date().toISOString().substring(0, 10),
    });
  } catch (err: any) {
    console.error('Payroll mark paid error', err);
  }
}

function printPayroll() {
  window.print();
}

function formatPeriodLabel(periodStr?: string) {
  if (!periodStr) return '';
  const [year, month] = periodStr.split('-');
  const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
  const formatted = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
</script>

<style scoped>
.admin-payroll-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.period-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.period-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.period-label {
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
}

.period-input {
  width: 170px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--space-4);
}

.emp-cell,
.paid-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.strong-text {
  font-weight: 600;
  color: var(--color-ink);
}

.muted-xs {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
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

.summary-strip {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  font-size: var(--font-size-sm);
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}

.net-preview-box {
  height: var(--height-control-default);
  display: flex;
  align-items: center;
  padding: 0 var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  font-weight: 600;
  font-size: var(--font-size-md);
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

.print-only {
  display: none;
}

@media (max-width: 640px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}

@media print {
  .no-print {
    display: none;
  }
  .print-only {
    display: flex;
  }
  .print-header {
    justify-content: space-between;
    border-bottom: 1px solid var(--color-ink);
    padding-bottom: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .print-footer {
    justify-content: space-between;
    margin-top: var(--space-6);
  }
  .sign-space {
    height: 60px;
    border-bottom: 1px dashed var(--color-line-strong);
    width: 200px;
  }
}
</style>
