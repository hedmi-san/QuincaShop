<template>
  <div class="order-tracking-page">
    <PageHeader
      :title="order?.order_number || 'Suivi de commande'"
      :subtitle="order ? `Passée le ${formatDate(order.created_at)} • ${order.fulfillment_type === 'DELIVERY' ? 'Livraison sur site' : 'Retrait magasin'}` : undefined"
      :breadcrumbs="[
        { label: 'Catalogue', to: '/' },
        { label: 'Mes commandes', to: '/portal/orders' },
        { label: order?.order_number || 'Détail' }
      ]"
    >
      <template v-if="order" #title-extra>
        <StatusPill :status="order.status" />
        <Badge tone="neutral">{{ getPaymentLabel(order.payment_method) }}</Badge>
      </template>

      <template v-if="order" #actions>
        <Button
          v-if="order.status === 'PENDING'"
          variant="danger"
          size="dense"
          icon="x"
          @click="showCancelDialog = true"
        >
          Annuler la commande
        </Button>
        <Button variant="secondary" size="dense" icon="printer" @click="handlePrint">
          Imprimer
        </Button>
      </template>
    </PageHeader>

    <div v-if="orderStore.loading" class="skeleton-stack">
      <Skeleton height="120px" />
      <Skeleton height="260px" />
    </div>

    <Card v-else-if="orderStore.error || !order">
      <EmptyState
        icon="package-x"
        title="Commande introuvable"
        :message="orderStore.error || 'La commande demandée n’existe pas ou vous n’y avez pas accès.'"
        action-label="Retour à mes commandes"
        @action="router.push('/portal/orders')"
      />
    </Card>

    <template v-else>
      <!-- Cancellation Notice -->
      <div v-if="order.status === 'CANCELLED' || order.status === 'REJECTED'" class="cancel-banner">
        <Icon name="ban" :size="18" />
        <div>
          <strong>Commande {{ order.status === 'CANCELLED' ? 'annulée' : 'refusée' }}</strong>
          <p v-if="order.cancel_reason">Motif : {{ order.cancel_reason }}</p>
        </div>
      </div>

      <!-- Order Progress Stepper -->
      <Card v-else title="Avancement de la commande">
        <div class="stepper">
          <div
            v-for="(step, idx) in steps"
            :key="step.key"
            class="step-item"
            :class="{
              'is-completed': isStepCompleted(step.key),
              'is-current': order.status === step.key
            }"
          >
            <div v-if="idx > 0" class="step-line" aria-hidden="true" />
            <div class="step-circle">
              <Icon v-if="isStepCompleted(step.key)" name="check" :size="14" />
              <span v-else>{{ idx + 1 }}</span>
            </div>
            <span class="step-label">{{ step.label }}</span>
            <span class="step-desc">{{ step.desc }}</span>
          </div>
        </div>
      </Card>

      <!-- Main Details Grid -->
      <div class="details-grid">
        <!-- Items & Totals -->
        <div class="items-column">
          <DataTable
            :columns="itemColumns"
            :data="order.items || []"
            empty-title="Aucun article"
          >
            <template #cell-product_name="{ row }">
              <div class="item-cell">
                <div class="item-thumb">
                  <img v-if="row.thumb_url" :src="row.thumb_url" :alt="row.product_name" />
                  <Icon v-else name="package" :size="16" class="thumb-icon" />
                </div>
                <div class="item-meta">
                  <span class="strong-text">{{ row.product_name }}</span>
                  <span class="muted-xs font-mono">Réf : {{ row.reference }}</span>
                </div>
              </div>
            </template>

            <template #cell-unit_price="{ row }">
              <Money :amount="row.unit_price" />
            </template>

            <template #cell-quantity="{ row }">
              <span class="tabular-num"><strong>{{ row.quantity }}</strong> {{ row.unit }}</span>
            </template>

            <template #cell-tva="{ row }">
              <span class="tabular-num">{{ row.tva }} %</span>
            </template>

            <template #cell-line_ttc="{ row }">
              <span class="strong-text">
                <Money :amount="calculateLineTtc(row.unit_price, row.quantity, row.tva)" />
              </span>
            </template>
          </DataTable>

          <Card title="Récapitulatif financier">
            <div class="totals-list">
              <div class="total-row">
                <span>Sous-total HT</span>
                <Money :amount="order.subtotal_ht" />
              </div>
              <div class="total-row">
                <span>TVA</span>
                <Money :amount="order.total_tva" />
              </div>
              <div class="total-row">
                <span>Frais de livraison</span>
                <Money v-if="Number(order.delivery_fee) > 0" :amount="order.delivery_fee" />
                <span v-else class="text-muted">Inclus</span>
              </div>
              <div class="total-row grand-total">
                <span>Total général TTC</span>
                <strong><Money :amount="order.total_ttc" /></strong>
              </div>
            </div>
          </Card>
        </div>

        <!-- Logistics & Timeline Sidebar -->
        <aside class="sidebar-cards">
          <Card title="Informations logistiques">
            <KeyValueList :items="logisticsKvItems" />
          </Card>

          <Card title="Historique des événements">
            <EmptyState
              v-if="!order.history || order.history.length === 0"
              icon="clock"
              title="Aucun événement"
              message="L'historique des mises à jour apparaîtra ici."
            />
            <ul v-else class="timeline">
              <li v-for="(h, idx) in order.history" :key="idx" class="timeline-item">
                <span class="timeline-dot" aria-hidden="true" />
                <div class="timeline-body">
                  <StatusPill :status="h.status" size="dense" />
                  <span class="timeline-time"><DateTime :value="h.created_at" include-time /></span>
                  <p v-if="h.note" class="timeline-note">{{ h.note }}</p>
                </div>
              </li>
            </ul>
          </Card>
        </aside>
      </div>
    </template>

    <!-- Cancel Order Confirm Dialog -->
    <ConfirmDialog
      :open="showCancelDialog"
      title="Annuler la commande"
      message="Êtes-vous sûr de vouloir annuler cette commande ? Cette opération est irréversible."
      :entity-name="order?.order_number"
      confirm-label="Confirmer l'annulation"
      cancel-label="Garder la commande"
      require-reason
      reason-label="Motif d'annulation"
      reason-placeholder="Ex : Changement de quantité, commande en doublon..."
      is-destructive
      :loading="cancelling"
      @confirm="handleConfirmCancel"
      @cancel="showCancelDialog = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useOrderStore, type Order } from '../../stores/order.store';
import { formatDate } from '../../lib/format';
import {
  PageHeader,
  Card,
  DataTable,
  KeyValueList,
  EmptyState,
  Skeleton,
  ConfirmDialog,
  Button,
  Badge,
  StatusPill,
  Money,
  DateTime,
  Icon,
  type TableColumn,
} from '../../components/ui';

const route = useRoute();
const router = useRouter();
const orderStore = useOrderStore();

const showCancelDialog = ref(false);
const cancelling = ref(false);

const order = computed<Order | null>(() => orderStore.currentOrder);

const steps = [
  { key: 'PENDING', label: 'Enregistrée', desc: 'Attente validation' },
  { key: 'CONFIRMED', label: 'Confirmée', desc: 'Stock réservé' },
  { key: 'PREPARING', label: 'Préparation', desc: 'Colisage' },
  { key: 'READY', label: 'Prête', desc: 'Retrait / départ' },
  { key: 'DELIVERED', label: 'Livrée', desc: 'Marchandise remise' },
];

const stepOrder = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'DELIVERED', 'COMPLETED'];

const itemColumns: TableColumn[] = [
  { key: 'product_name', label: 'Article', role: 'text' },
  { key: 'unit_price', label: 'Prix HT', role: 'numeric' },
  { key: 'quantity', label: 'Quantité', role: 'numeric' },
  { key: 'tva', label: 'TVA', role: 'numeric' },
  { key: 'line_ttc', label: 'Total TTC', role: 'numeric' },
];

const logisticsKvItems = computed(() => {
  const o = order.value;
  if (!o) return [];
  const items = [
    { label: 'Mise à disposition', value: o.fulfillment_type === 'DELIVERY' ? 'Livraison sur site' : 'Retrait au magasin' },
    { label: 'Mode de règlement', value: getPaymentLabel(o.payment_method) },
  ];
  if (o.delivery_address) {
    items.push({ label: 'Adresse de livraison', value: o.delivery_address });
  }
  if (o.client_note) {
    items.push({ label: 'Note / réf. client', value: o.client_note });
  }
  return items;
});

function isStepCompleted(stepKey: string): boolean {
  if (!order.value) return false;
  return stepOrder.indexOf(order.value.status) > stepOrder.indexOf(stepKey);
}

function calculateLineTtc(unitPrice: number, quantity: number, tva: number): number {
  const lineHt = Number(unitPrice) * quantity;
  return lineHt + (lineHt * Number(tva || 19)) / 100;
}

function getPaymentLabel(pm: string): string {
  switch (pm) {
    case 'ON_CREDIT': return 'À crédit';
    case 'CASH': return 'Espèces';
    case 'CHECK': return 'Chèque';
    case 'TRANSFER': return 'Virement';
    default: return pm || 'Non renseigné';
  }
}

function handlePrint() {
  window.print();
}

async function handleConfirmCancel(reason: string) {
  if (!order.value) return;
  cancelling.value = true;
  try {
    await orderStore.cancelPortalOrder(order.value.id, reason.trim() || undefined);
    showCancelDialog.value = false;
  } catch (err: any) {
    console.error('Cancel order failed', err);
  } finally {
    cancelling.value = false;
  }
}

onMounted(async () => {
  const id = parseInt(route.params.id as string, 10);
  if (!isNaN(id)) {
    await orderStore.fetchPortalOrderById(id);
  }
});
</script>

<style scoped>
.order-tracking-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.cancel-banner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-card);
  background-color: var(--color-danger-tint);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger-text);
  font-size: var(--font-size-sm);
}

.cancel-banner p {
  margin: var(--space-1) 0 0;
  color: inherit;
  font-size: var(--font-size-xs);
}

/* Stepper */
.stepper {
  display: flex;
  justify-content: space-between;
  position: relative;
  gap: var(--space-2);
}

.step-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  position: relative;
}

.step-line {
  position: absolute;
  top: 15px;
  right: 50%;
  left: -50%;
  height: 2px;
  background-color: var(--color-line);
  z-index: 1;
}

.step-circle {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-pill);
  background-color: var(--color-muted-fill);
  color: var(--color-text-muted);
  border: 1px solid var(--color-line);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-xs);
  font-weight: 600;
  position: relative;
  z-index: 2;
  margin-bottom: var(--space-2);
}

.is-completed .step-circle {
  background-color: var(--color-success);
  border-color: var(--color-success);
  color: var(--color-text-inverse);
}

.is-completed .step-line,
.is-current .step-line {
  background-color: var(--color-success);
}

.is-current .step-circle {
  background-color: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-text-inverse);
}

.step-label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-ink);
}

.step-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.details-grid {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: var(--space-5);
  align-items: start;
}

.items-column,
.sidebar-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.item-cell {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.item-thumb {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.item-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.thumb-icon {
  color: var(--color-text-muted);
}

.item-meta {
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

.tabular-num {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.totals-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 340px;
  margin-inline-start: auto;
}

.total-row {
  display: flex;
  justify-content: space-between;
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
}

.grand-total {
  padding-top: var(--space-2);
  margin-top: var(--space-1);
  border-top: 1px solid var(--color-line);
  font-size: var(--font-size-md);
  color: var(--color-ink);
}

.timeline {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.timeline-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.timeline-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background-color: var(--color-ink);
  margin-top: 6px;
  flex-shrink: 0;
}

.timeline-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.timeline-time {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.timeline-note {
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
  background-color: var(--color-subtle);
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  margin: 0;
}

@media (max-width: 900px) {
  .details-grid {
    grid-template-columns: 1fr;
  }
  .step-desc {
    display: none;
  }
}
</style>
