<template>
  <div class="admin-expenses-page">
    <PageHeader
      title="Frais généraux"
      subtitle="Suivi des charges d'exploitation : loyer, carburant, fluides et entretien."
    >
      <template #actions>
        <Button variant="primary" size="dense" icon="plus" @click="openCreateModal">
          Nouvelle dépense
        </Button>
      </template>
    </PageHeader>

    <!-- ERPNext KPI Summary -->
    <section class="kpi-grid">
      <StatCard
        label="Total des charges"
        :amount="erpStore.expenseSummary.totalAmount"
        :meta="`${erpStore.expenseSummary.totalCount} dépense(s) comptabilisée(s)`"
      />
      <StatCard
        v-for="cat in topCategories"
        :key="cat.category"
        :label="getCategoryLabel(cat.category)"
        :amount="cat.amount"
        :meta="`${cat.count} opération(s)`"
      />
    </section>

    <!-- Clean Inline Filter Bar -->
    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher un libellé (Sonelgaz, vidange...)"
      :show-reset="Boolean(selectedCategory !== 'ALL' || fromDate || toDate || searchQuery)"
      @update:search="onSearchUpdate"
      @reset="resetFilters"
    >
      <template #filters>
        <Select
          v-model="selectedCategory"
          size="dense"
          variant="filled"
          :options="categoryFilterOptions"
          class="filter-select"
          @change="handleFilter"
        />
        <Input
          v-model="fromDate"
          type="date"
          size="dense"
          variant="filled"
          class="date-input"
          @update:model-value="handleFilter"
        />
        <Input
          v-model="toDate"
          type="date"
          size="dense"
          variant="filled"
          class="date-input"
          @update:model-value="handleFilter"
        />
      </template>
    </FilterBar>

    <!-- Expenses Table -->
    <DataTable
      :columns="columns"
      :data="erpStore.expenses"
      :loading="erpStore.loading"
      :current-page="erpStore.expenseMeta.page"
      :total-pages="erpStore.expenseMeta.totalPages"
      :total-count="erpStore.expenseSummary.totalCount"
      empty-title="Aucune dépense enregistrée"
      empty-message="Aucune charge d'exploitation ne correspond aux critères sélectionnés."
      empty-action-label="Enregistrer une dépense"
      @page-change="changePage"
      @empty-action="openCreateModal"
    >
      <template #cell-expense_date="{ row }">
        <DateTime :value="row.expense_date" />
      </template>

      <template #cell-category="{ row }">
        <Badge tone="neutral">{{ getCategoryLabel(row.category) }}</Badge>
      </template>

      <template #cell-description="{ row }">
        <span class="desc-text"><bdi dir="auto">{{ row.description || 'Non renseigné' }}</bdi></span>
      </template>

      <template #cell-amount="{ row }">
        <span class="strong-text"><Money :amount="row.amount" /></span>
      </template>

      <template #cell-created_by_name="{ row }">
        <span class="text-muted">{{ row.created_by_name || 'Administrateur' }}</span>
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions">
          <Button
            variant="ghost"
            size="dense"
            icon="pencil"
            icon-only
            aria-label="Modifier la dépense"
            title="Modifier"
            @click="openEditModal(row)"
          />
          <Button
            variant="ghost"
            size="dense"
            icon="trash-2"
            icon-only
            aria-label="Supprimer la dépense"
            title="Supprimer"
            @click="expenseToDelete = row"
          />
        </div>
      </template>
    </DataTable>

    <!-- Add / Edit Expense Modal -->
    <Modal
      :open="showModal"
      :title="editingId ? 'Modifier la dépense' : 'Enregistrer une dépense'"
      max-width="sm"
      @close="showModal = false"
    >
      <form id="expense-form" class="modal-form" @submit.prevent="handleSubmit">
        <FormField label="Catégorie de charge" required>
          <Select v-model="form.category" :options="categoryFormOptions" required />
        </FormField>

        <FormField label="Montant TTC (DA)" required>
          <Input
            v-model="form.amount"
            type="number"
            step="0.01"
            min="1"
            required
            placeholder="Ex : 25000"
          />
        </FormField>

        <FormField label="Date de la dépense" required>
          <Input v-model="form.expenseDate" type="date" required />
        </FormField>

        <FormField label="Libellé / justificatif">
          <Textarea
            v-model="form.description"
            :rows="2"
            placeholder="Ex : Quittance Sonelgaz T3-2026, facture loyer hangar..."
          />
        </FormField>

        <div v-if="formError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ formError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="showModal = false">Annuler</Button>
        <Button
          type="submit"
          form="expense-form"
          variant="primary"
          :loading="submitting"
          :disabled="!Number(form.amount)"
        >
          {{ editingId ? 'Enregistrer les modifications' : 'Enregistrer la dépense' }}
        </Button>
      </template>
    </Modal>

    <!-- Delete Confirm Dialog -->
    <ConfirmDialog
      :open="Boolean(expenseToDelete)"
      title="Supprimer cette dépense"
      message="Cette écriture de frais généraux sera retirée du journal et du compte de résultat."
      :entity-name="expenseToDelete?.description || (expenseToDelete ? getCategoryLabel(expenseToDelete.category) : undefined)"
      confirm-label="Supprimer la dépense"
      is-destructive
      :loading="submitting"
      @confirm="confirmDelete"
      @cancel="expenseToDelete = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useErpStore, type ExpenseItem } from '../../stores/erp.store';
import {
  PageHeader,
  StatCard,
  FilterBar,
  DataTable,
  Button,
  Badge,
  Money,
  DateTime,
  Modal,
  ConfirmDialog,
  FormField,
  Input,
  Select,
  Textarea,
  Icon,
  type TableColumn,
} from '../../components/ui';

const erpStore = useErpStore();

const validCategories = [
  'ELECTRICITY',
  'WATER',
  'RENT',
  'FUEL',
  'MAINTENANCE',
  'TRANSPORTATION',
  'SUPPLIES',
  'OTHER',
];

const selectedCategory = ref('ALL');
const fromDate = ref('');
const toDate = ref('');
const searchQuery = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const showModal = ref(false);
const editingId = ref<number | null>(null);
const expenseToDelete = ref<ExpenseItem | null>(null);
const submitting = ref(false);
const formError = ref<string | null>(null);

const form = ref({
  category: 'ELECTRICITY',
  amount: '' as string | number,
  expenseDate: new Date().toISOString().substring(0, 10),
  description: '',
});

const columns: TableColumn[] = [
  { key: 'expense_date', label: 'Date', role: 'id' },
  { key: 'category', label: 'Catégorie', role: 'status' },
  { key: 'description', label: 'Libellé / justificatif', role: 'text' },
  { key: 'amount', label: 'Montant', role: 'numeric' },
  { key: 'created_by_name', label: 'Enregistré par', role: 'text' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const topCategories = computed(() => erpStore.expenseSummary.categories.slice(0, 3));

const categoryFormOptions = computed(() =>
  validCategories.map((c) => ({ value: c, label: getCategoryLabel(c) }))
);

const categoryFilterOptions = computed(() => [
  { value: 'ALL', label: 'Toutes les catégories' },
  ...categoryFormOptions.value,
]);

function getCategoryLabel(cat: string): string {
  switch (cat) {
    case 'ELECTRICITY': return 'Électricité (Sonelgaz)';
    case 'WATER': return 'Eau (Seaal)';
    case 'RENT': return 'Loyer hangar / dépôt';
    case 'FUEL': return 'Carburant / Naftal';
    case 'MAINTENANCE': return 'Maintenance & réparations';
    case 'TRANSPORTATION': return 'Transport & déplacements';
    case 'SUPPLIES': return 'Fournitures bureau & magasin';
    case 'OTHER': return 'Autre dépense';
    default: return cat;
  }
}

async function loadExpenses(page = 1) {
  await erpStore.fetchExpenses({
    page,
    category: selectedCategory.value === 'ALL' ? undefined : selectedCategory.value,
    fromDate: fromDate.value || undefined,
    toDate: toDate.value || undefined,
    search: searchQuery.value.trim() || undefined,
  });
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadExpenses(1), 300);
}

function handleFilter() {
  loadExpenses(1);
}

function resetFilters() {
  selectedCategory.value = 'ALL';
  fromDate.value = '';
  toDate.value = '';
  searchQuery.value = '';
  loadExpenses(1);
}

function changePage(p: number) {
  loadExpenses(p);
}

function openCreateModal() {
  editingId.value = null;
  form.value = {
    category: 'ELECTRICITY',
    amount: '',
    expenseDate: new Date().toISOString().substring(0, 10),
    description: '',
  };
  formError.value = null;
  showModal.value = true;
}

function openEditModal(exp: ExpenseItem) {
  editingId.value = exp.id;
  form.value = {
    category: exp.category,
    amount: Number(exp.amount),
    expenseDate: new Date(exp.expense_date).toISOString().substring(0, 10),
    description: exp.description || '',
  };
  formError.value = null;
  showModal.value = true;
}

async function handleSubmit() {
  const numericAmount = Number(form.value.amount);
  if (!numericAmount || numericAmount <= 0) return;
  formError.value = null;
  submitting.value = true;

  try {
    if (editingId.value) {
      await erpStore.updateExpense(editingId.value, {
        category: form.value.category,
        amount: numericAmount,
        expenseDate: form.value.expenseDate,
        description: form.value.description,
      });
    } else {
      await erpStore.createExpense({
        category: form.value.category,
        amount: numericAmount,
        expenseDate: form.value.expenseDate,
        description: form.value.description || undefined,
      });
    }
    showModal.value = false;
    await loadExpenses(erpStore.expenseMeta.page);
  } catch (err: any) {
    formError.value = err.message || 'Impossible d’enregistrer la dépense.';
  } finally {
    submitting.value = false;
  }
}

async function confirmDelete() {
  if (!expenseToDelete.value) return;
  submitting.value = true;
  try {
    await erpStore.deleteExpense(expenseToDelete.value.id);
    expenseToDelete.value = null;
    await loadExpenses(erpStore.expenseMeta.page);
  } catch (err: any) {
    console.error('Delete expense failed', err);
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  loadExpenses();
});
</script>

<style scoped>
.admin-expenses-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: var(--space-4);
}

.filter-select {
  min-width: 210px;
}

.date-input {
  width: 155px;
}

.desc-text {
  color: var(--color-ink);
}

.strong-text {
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
  .filter-select,
  .date-input {
    width: 100%;
    min-width: 0;
  }
}
</style>
