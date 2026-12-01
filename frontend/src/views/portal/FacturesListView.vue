<template>
  <div class="portal-factures-page">
    <PageHeader
      title="Mes factures & documents fiscaux"
      subtitle="Consultez et imprimez vos factures fiscales, bons de livraison et proformas."
      :breadcrumbs="[
        { label: 'Catalogue', to: '/' },
        { label: 'Mes factures' }
      ]"
    />

    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher par N° facture ou commande..."
      :filters="typeChips"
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
      empty-title="Aucune facture trouvée"
      empty-message="Aucun document fiscal n'a encore été émis pour vos commandes."
      @page-change="changePage"
    >
      <template #cell-facture_number="{ row }">
        <span class="font-mono strong-text">{{ row.facture_number }}</span>
      </template>

      <template #cell-doc_type="{ row }">
        <Badge tone="neutral">{{ getDocTypeLabel(row.doc_type) }}</Badge>
      </template>

      <template #cell-created_at="{ row }">
        <DateTime :value="row.created_at" />
      </template>

      <template #cell-order_number="{ row }">
        <router-link :to="`/portal/orders/${row.order_id}`" class="table-link font-mono">
          {{ row.order_number }}
        </router-link>
      </template>

      <template #cell-total_ht="{ row }">
        <Money :amount="row.total_ht" />
      </template>

      <template #cell-total_tva="{ row }">
        <Money :amount="row.total_tva" />
      </template>

      <template #cell-timbre="{ row }">
        <Money v-if="Number(row.timbre) > 0" :amount="row.timbre" />
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell-total_ttc="{ row }">
        <span class="strong-text"><Money :amount="row.total_ttc" /></span>
      </template>

      <template #cell-status="{ row }">
        <StatusPill :status="row.status" />
      </template>

      <template #cell-actions="{ row }">
        <Button
          variant="secondary"
          size="dense"
          icon="printer"
          @click="router.push(`/portal/me/factures/${row.id}`)"
        >
          Consulter
        </Button>
      </template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useFinanceStore } from '../../stores/finance.store';
import {
  PageHeader,
  FilterBar,
  DataTable,
  Button,
  Badge,
  StatusPill,
  Money,
  DateTime,
  type TableColumn,
  type FilterChip,
} from '../../components/ui';

const router = useRouter();
const financeStore = useFinanceStore();
const searchQuery = ref('');
const selectedType = ref('ALL');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const columns: TableColumn[] = [
  { key: 'facture_number', label: 'N° document', role: 'id' },
  { key: 'doc_type', label: 'Type', role: 'status' },
  { key: 'created_at', label: 'Date d’émission', role: 'id' },
  { key: 'order_number', label: 'Commande', role: 'id' },
  { key: 'total_ht', label: 'Montant HT', role: 'numeric' },
  { key: 'total_tva', label: 'TVA', role: 'numeric' },
  { key: 'timbre', label: 'Timbre', role: 'numeric' },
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

const typeChips = computed<FilterChip[]>(() =>
  typeFilters.map((t) => ({
    id: t.value,
    label: t.label,
    active: selectedType.value === t.value,
  }))
);

function getDocTypeLabel(type: string): string {
  switch (type) {
    case 'FACTURE': return 'Facture';
    case 'BON_LIVRAISON': return 'Bon de livraison';
    case 'PROFORMA': return 'Proforma';
    default: return type;
  }
}

async function loadFactures(page = 1) {
  await financeStore.fetchMyFactures({
    page,
    docType: selectedType.value === 'ALL' ? undefined : selectedType.value,
    search: searchQuery.value.trim() || undefined,
  });
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadFactures(1), 300);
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

onMounted(() => {
  loadFactures();
});
</script>

<style scoped>
.portal-factures-page {
  display: flex;
  flex-direction: column;
}

.strong-text {
  font-weight: 600;
  color: var(--color-ink);
}

.table-link {
  color: var(--color-ink);
  font-weight: 500;
  text-decoration: underline;
}
</style>
