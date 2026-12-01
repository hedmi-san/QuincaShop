<template>
  <div class="portal-orders-page">
    <PageHeader
      title="Mes commandes"
      subtitle="Suivez l'avancement de vos commandes professionnelles et leur préparation."
      :breadcrumbs="[
        { label: 'Catalogue', to: '/' },
        { label: 'Mes commandes' }
      ]"
    >
      <template #actions>
        <Button variant="primary" size="dense" icon="plus" @click="router.push('/')">
          Nouvelle commande
        </Button>
      </template>
    </PageHeader>

    <FilterBar
      :search="searchQuery"
      search-placeholder="Rechercher par N° de commande..."
      :filters="statusChips"
      :show-reset="Boolean(searchQuery || selectedStatus !== 'ALL')"
      @update:search="onSearchUpdate"
      @select-chip="setStatusFilter"
      @reset="resetFilters"
    />

    <DataTable
      :columns="columns"
      :data="orderStore.orders"
      :loading="orderStore.loading"
      :current-page="orderStore.meta.page"
      :total-pages="orderStore.meta.totalPages"
      empty-title="Aucune commande trouvée"
      empty-message="Vous n'avez pas encore passé de commande ou aucun résultat ne correspond aux filtres."
      empty-action-label="Explorer le catalogue"
      @page-change="changePage"
      @empty-action="router.push('/')"
    >
      <template #cell-order_number="{ row }">
        <span class="font-mono strong-text">{{ row.order_number }}</span>
      </template>

      <template #cell-created_at="{ row }">
        <DateTime :value="row.created_at" />
      </template>

      <template #cell-items_count="{ row }">
        <span>{{ row.items_count || 1 }} article(s)</span>
      </template>

      <template #cell-fulfillment_type="{ row }">
        <Badge tone="neutral">
          {{ row.fulfillment_type === 'DELIVERY' ? 'Livraison' : 'Retrait magasin' }}
        </Badge>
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
          icon="eye"
          @click="router.push(`/portal/orders/${row.id}`)"
        >
          Suivre
        </Button>
      </template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useOrderStore } from '../../stores/order.store';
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
const orderStore = useOrderStore();
const searchQuery = ref('');
const selectedStatus = ref('ALL');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const columns: TableColumn[] = [
  { key: 'order_number', label: 'N° commande', role: 'id' },
  { key: 'created_at', label: 'Date', role: 'id' },
  { key: 'items_count', label: 'Articles', role: 'text' },
  { key: 'fulfillment_type', label: 'Mise à disposition', role: 'status' },
  { key: 'total_ttc', label: 'Total TTC', role: 'numeric' },
  { key: 'status', label: 'Statut', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const statusFilters = [
  { value: 'ALL', label: 'Toutes' },
  { value: 'PENDING', label: 'En attente' },
  { value: 'CONFIRMED', label: 'Confirmées' },
  { value: 'PREPARING', label: 'En préparation' },
  { value: 'READY', label: 'Prêtes' },
  { value: 'DELIVERED', label: 'Livrées' },
  { value: 'CANCELLED', label: 'Annulées' },
];

const statusChips = computed<FilterChip[]>(() =>
  statusFilters.map((st) => ({
    id: st.value,
    label: st.label,
    active: selectedStatus.value === st.value,
  }))
);

async function loadOrders(page = 1) {
  await orderStore.fetchPortalOrders({
    page,
    status: selectedStatus.value === 'ALL' ? undefined : selectedStatus.value,
    search: searchQuery.value.trim() || undefined,
  });
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadOrders(1), 300);
}

function setStatusFilter(status: string) {
  selectedStatus.value = status;
  loadOrders(1);
}

function resetFilters() {
  searchQuery.value = '';
  selectedStatus.value = 'ALL';
  loadOrders(1);
}

function changePage(page: number) {
  loadOrders(page);
}

onMounted(() => {
  loadOrders();
});
</script>

<style scoped>
.portal-orders-page {
  display: flex;
  flex-direction: column;
}

.strong-text {
  font-weight: 600;
  color: var(--color-ink);
}
</style>
