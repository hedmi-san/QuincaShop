<template>
  <div class="admin-employees-page">
    <PageHeader
      title="Personnel & salariés"
      subtitle="Gestion des contrats, fiches collaborateurs et salaires contractuels de base."
    >
      <template #actions>
        <Button variant="primary" size="dense" icon="plus" @click="openCreateModal">
          Nouvel employé
        </Button>
      </template>
    </PageHeader>

    <!-- ERPNext KPI Summary -->
    <section class="kpi-grid">
      <StatCard
        label="Total effectif"
        :value="erpStore.employeeSummary.totalEmployees"
        :meta="`${activeCount} actif(s) en poste`"
      />
      <StatCard
        label="Masse salariale de base"
        :amount="erpStore.employeeSummary.monthlyBasePayrollMass"
        meta="Hors primes variables et retenues"
      />
      <StatCard
        label="Collaborateurs sortis"
        :value="terminatedCount"
        meta="Contrats terminés ou archivés"
      />
    </section>

    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher nom, poste, téléphone, NIN..."
      :filters="statusChips"
      :show-reset="Boolean(searchQuery || selectedStatus !== 'ALL')"
      @update:search="onSearchUpdate"
      @select-chip="selectStatus"
      @reset="resetFilters"
    />

    <DataTable
      :columns="columns"
      :data="erpStore.employees"
      :loading="erpStore.loading"
      empty-title="Aucun employé trouvé"
      empty-message="Ajoutez un premier collaborateur pour configurer la gestion RH et la paie."
      empty-action-label="Ajouter un employé"
      @empty-action="openCreateModal"
    >
      <template #cell-full_name="{ row }">
        <div class="emp-identity">
          <span class="emp-avatar">{{ getInitials(row.full_name) }}</span>
          <div class="emp-meta">
            <span class="strong-text"><bdi dir="auto">{{ row.full_name }}</bdi></span>
            <span class="muted-xs font-mono">EMP-{{ String(row.id).padStart(3, '0') }}</span>
          </div>
        </div>
      </template>

      <template #cell-position="{ row }">
        <Badge tone="neutral">{{ row.position || 'Non renseigné' }}</Badge>
      </template>

      <template #cell-phone="{ row }">
        <Phone v-if="row.phone" :value="row.phone" />
        <span v-else class="text-muted">Non renseigné</span>
      </template>

      <template #cell-nin="{ row }">
        <span class="font-mono muted-sm">{{ row.nin || '—' }}</span>
      </template>

      <template #cell-hire_date="{ row }">
        <DateTime :value="row.hire_date" />
      </template>

      <template #cell-base_salary="{ row }">
        <span class="strong-text"><Money :amount="row.base_salary" /></span>
      </template>

      <template #cell-status="{ row }">
        <StatusPill :status="row.status" />
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions">
          <Button
            variant="ghost"
            size="dense"
            icon="pencil"
            icon-only
            aria-label="Modifier la fiche"
            title="Modifier"
            @click="openEditModal(row)"
          />
          <Button
            variant="ghost"
            size="dense"
            icon="trash-2"
            icon-only
            aria-label="Archiver ou supprimer l'employé"
            title="Supprimer / Archiver"
            @click="employeeToDelete = row"
          />
        </div>
      </template>
    </DataTable>

    <!-- Create / Edit Employee Modal -->
    <Modal
      :open="showModal"
      :title="isEditing ? 'Modifier la fiche collaborateur' : 'Nouvel employé'"
      max-width="md"
      @close="closeModal"
    >
      <form id="employee-form" class="modal-form" @submit.prevent="submitForm">
        <div v-if="formError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ formError }}</span>
        </div>

        <FormField label="Nom complet" required>
          <Input v-model="form.fullName" required placeholder="Ex : Karim Benali" />
        </FormField>

        <div class="form-row">
          <FormField label="Poste / fonction" required>
            <Input v-model="form.position" required placeholder="Ex : Magasinier, vendeur..." />
          </FormField>

          <FormField label="Salaire de base mensuel (DA)" required>
            <Input
              v-model="form.baseSalary"
              type="number"
              step="100"
              min="0"
              required
            />
          </FormField>
        </div>

        <div class="form-row">
          <FormField label="Téléphone">
            <Input v-model="form.phone" type="tel" placeholder="Ex : 0550 12 34 56" />
          </FormField>

          <FormField label="NIN (Sécurité sociale / identité)">
            <Input v-model="form.nin" placeholder="18 chiffres" />
          </FormField>
        </div>

        <div class="form-row">
          <FormField label="Date d'embauche">
            <Input v-model="form.hireDate" type="date" />
          </FormField>

          <FormField label="Statut">
            <Select v-model="form.status" :options="statusFormOptions" />
          </FormField>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="closeModal">Annuler</Button>
        <Button
          type="submit"
          form="employee-form"
          variant="primary"
          :loading="submitting"
          :disabled="!form.fullName.trim() || !form.position.trim()"
        >
          {{ isEditing ? 'Enregistrer les modifications' : 'Créer le collaborateur' }}
        </Button>
      </template>
    </Modal>

    <!-- Delete / Archive Confirm Dialog -->
    <ConfirmDialog
      :open="Boolean(employeeToDelete)"
      title="Archiver ou supprimer ce collaborateur"
      message="Si ce collaborateur possède des bulletins de paie historiques, son contrat sera marqué comme sorti afin de préserver l'intégrité comptable."
      :entity-name="employeeToDelete?.full_name"
      confirm-label="Confirmer l'archivage"
      is-destructive
      :loading="submitting"
      @confirm="confirmDelete"
      @cancel="employeeToDelete = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useErpStore, type Employee } from '../../stores/erp.store';
import {
  PageHeader,
  StatCard,
  FilterBar,
  DataTable,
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
  Select,
  Icon,
  type TableColumn,
  type FilterChip,
} from '../../components/ui';

const erpStore = useErpStore();

const selectedStatus = ref<'ALL' | 'ACTIVE' | 'TERMINATED'>('ALL');
const searchQuery = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const showModal = ref(false);
const isEditing = ref(false);
const editingId = ref<number | null>(null);
const employeeToDelete = ref<Employee | null>(null);
const submitting = ref(false);
const formError = ref<string | null>(null);

const form = ref({
  fullName: '',
  position: 'Magasinier',
  baseSalary: 45000 as number | string,
  phone: '',
  nin: '',
  hireDate: new Date().toISOString().substring(0, 10),
  status: 'ACTIVE' as 'ACTIVE' | 'TERMINATED',
});

const columns: TableColumn[] = [
  { key: 'full_name', label: 'Collaborateur', role: 'text' },
  { key: 'position', label: 'Poste', role: 'status' },
  { key: 'phone', label: 'Téléphone', role: 'id' },
  { key: 'nin', label: 'N.I.N.', role: 'id' },
  { key: 'hire_date', label: 'Embauche', role: 'id' },
  { key: 'base_salary', label: 'Salaire de base', role: 'numeric' },
  { key: 'status', label: 'Statut', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const statusFormOptions = [
  { value: 'ACTIVE', label: 'Actif en poste' },
  { value: 'TERMINATED', label: 'Fin de contrat / archivé' },
];

const activeCount = computed(() => erpStore.employees.filter((e) => e.status === 'ACTIVE').length);
const terminatedCount = computed(() => erpStore.employees.filter((e) => e.status === 'TERMINATED').length);

const statusChips = computed<FilterChip[]>(() => [
  { id: 'ALL', label: 'Tous', active: selectedStatus.value === 'ALL' },
  { id: 'ACTIVE', label: 'Actifs', count: activeCount.value, active: selectedStatus.value === 'ACTIVE' },
  { id: 'TERMINATED', label: 'Sortis', count: terminatedCount.value, active: selectedStatus.value === 'TERMINATED' },
]);

onMounted(() => {
  loadEmployees();
});

async function loadEmployees() {
  await erpStore.fetchEmployees({
    status: selectedStatus.value === 'ALL' ? undefined : selectedStatus.value,
    search: searchQuery.value.trim() || undefined,
  });
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadEmployees(), 300);
}

function selectStatus(id: string) {
  selectedStatus.value = id as 'ALL' | 'ACTIVE' | 'TERMINATED';
  loadEmployees();
}

function resetFilters() {
  selectedStatus.value = 'ALL';
  searchQuery.value = '';
  loadEmployees();
}

function openCreateModal() {
  isEditing.value = false;
  editingId.value = null;
  formError.value = null;
  form.value = {
    fullName: '',
    position: 'Magasinier',
    baseSalary: 45000,
    phone: '',
    nin: '',
    hireDate: new Date().toISOString().substring(0, 10),
    status: 'ACTIVE',
  };
  showModal.value = true;
}

function openEditModal(emp: Employee) {
  isEditing.value = true;
  editingId.value = emp.id;
  formError.value = null;
  form.value = {
    fullName: emp.full_name,
    position: emp.position,
    baseSalary: Number(emp.base_salary),
    phone: emp.phone || '',
    nin: emp.nin || '',
    hireDate: emp.hire_date ? emp.hire_date.substring(0, 10) : '',
    status: emp.status,
  };
  showModal.value = true;
}

function closeModal() {
  showModal.value = false;
  formError.value = null;
}

async function submitForm() {
  formError.value = null;
  submitting.value = true;

  try {
    const baseSalary = Number(form.value.baseSalary) || 0;
    if (isEditing.value && editingId.value) {
      await erpStore.updateEmployee(editingId.value, {
        full_name: form.value.fullName,
        position: form.value.position,
        base_salary: baseSalary,
        phone: form.value.phone || undefined,
        nin: form.value.nin || undefined,
        hire_date: form.value.hireDate || undefined,
        status: form.value.status,
      });
    } else {
      await erpStore.createEmployee({
        fullName: form.value.fullName,
        position: form.value.position,
        baseSalary,
        phone: form.value.phone || undefined,
        nin: form.value.nin || undefined,
        hireDate: form.value.hireDate || undefined,
        status: form.value.status,
      });
    }
    closeModal();
    await loadEmployees();
  } catch (err: any) {
    formError.value = err.message || 'Une erreur est survenue lors de la sauvegarde.';
  } finally {
    submitting.value = false;
  }
}

async function confirmDelete() {
  if (!employeeToDelete.value) return;
  submitting.value = true;
  try {
    await erpStore.deleteEmployee(employeeToDelete.value.id);
    employeeToDelete.value = null;
    await loadEmployees();
  } catch (err: any) {
    console.error('Delete employee failed', err);
  } finally {
    submitting.value = false;
  }
}

function getInitials(name: string) {
  if (!name) return '??';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}
</script>

<style scoped>
.admin-employees-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.emp-identity {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.emp-avatar {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-pill);
  background-color: var(--color-muted-fill);
  border: 1px solid var(--color-line);
  color: var(--color-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-xs);
  font-weight: 600;
  flex-shrink: 0;
}

.emp-meta {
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

.muted-sm {
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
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

@media (max-width: 768px) {
  .kpi-grid,
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
