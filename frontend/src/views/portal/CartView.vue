<template>
  <div class="cart-page">
    <PageHeader
      title="Mon panier professionnel"
      subtitle="Vérifiez vos quantités, disponibilités et modalités de règlement avant validation."
      :breadcrumbs="[
        { label: 'Catalogue', to: '/' },
        { label: 'Mon panier' }
      ]"
    >
      <template v-if="!cartStore.isEmpty" #actions>
        <Button
          variant="ghost"
          size="dense"
          icon="trash-2"
          :disabled="cartStore.loading"
          @click="showClearConfirm = true"
        >
          Vider le panier
        </Button>
      </template>
    </PageHeader>

    <!-- Empty Cart -->
    <Card v-if="!cartStore.loading && cartStore.isEmpty">
      <EmptyState
        icon="shopping-cart"
        title="Votre panier est actuellement vide"
        message="Parcourez notre catalogue d'outillage industriel et ajoutez vos articles professionnels."
        action-label="Accéder au catalogue"
        @action="router.push('/')"
      />
    </Card>

    <!-- Active Cart Layout -->
    <div v-else class="cart-layout">
      <!-- Items Column -->
      <div class="cart-items-col">
        <div v-if="cartStore.summary.hasStockIssue" class="inline-alert tone-warning">
          <Icon name="alert-triangle" :size="16" />
          <div>
            <strong>Disponibilités de stock insuffisantes</strong>
            <p>Certains articles dépassent le stock disponible. Ajustez les quantités avant de confirmer.</p>
          </div>
        </div>

        <div v-if="submitError" class="inline-alert tone-danger">
          <Icon name="alert-circle" :size="16" />
          <div>
            <strong>Erreur lors de la validation</strong>
            <p>{{ submitError }}</p>
          </div>
        </div>

        <DataTable
          :columns="columns"
          :data="cartStore.items"
          row-key="productId"
          :loading="cartStore.loading"
        >
          <template #cell-product="{ row }">
            <div class="product-cell">
              <div class="product-thumb">
                <img v-if="row.thumbUrl" :src="row.thumbUrl" :alt="row.name" />
                <Icon v-else name="package" :size="18" class="thumb-icon" />
              </div>
              <div class="product-meta">
                <router-link :to="`/products/${row.slug || row.productId}`" class="product-link">
                  {{ row.name }}
                </router-link>
                <span class="meta-sub font-mono">
                  Réf : {{ row.reference }}
                  <template v-if="row.brand"> • {{ row.brand }}</template>
                  • {{ row.unit }}
                </span>
                <span v-if="!row.isAvailable" class="stock-warn-note">
                  Disponible : {{ row.availableQuantity }} {{ row.unit }} (demandé : {{ row.quantity }})
                </span>
              </div>
            </div>
          </template>

          <template #cell-unitPrice="{ row }">
            <div class="stack-right">
              <Money :amount="row.unitPrice" />
              <span class="meta-sub">TVA {{ row.tvaRate }} %</span>
            </div>
          </template>

          <template #cell-quantity="{ row }">
            <div class="qty-control">
              <Button
                variant="secondary"
                size="dense"
                icon="minus"
                icon-only
                aria-label="Diminuer la quantité"
                :disabled="row.quantity <= (row.minOrderQty || 1) || cartStore.loading"
                @click="updateQty(row, row.quantity - 1)"
              />
              <Input
                :model-value="row.quantity"
                type="number"
                size="dense"
                :min="row.minOrderQty || 1"
                :disabled="cartStore.loading"
                class="qty-input"
                @update:model-value="onQtyInput(row, $event)"
              />
              <Button
                variant="secondary"
                size="dense"
                icon="plus"
                icon-only
                aria-label="Augmenter la quantité"
                :disabled="cartStore.loading"
                @click="updateQty(row, row.quantity + 1)"
              />
            </div>
          </template>

          <template #cell-lineTtc="{ row }">
            <div class="stack-right">
              <span class="strong-text"><Money :amount="row.lineTtc" /></span>
              <span class="meta-sub">HT : <Money :amount="row.lineHt" /></span>
            </div>
          </template>

          <template #cell-actions="{ row }">
            <Button
              variant="ghost"
              size="dense"
              icon="trash-2"
              icon-only
              aria-label="Retirer l'article"
              title="Retirer l'article"
              :disabled="cartStore.loading"
              @click="itemToRemove = row"
            />
          </template>
        </DataTable>
      </div>

      <!-- Checkout Sidebar -->
      <aside class="cart-sidebar">
        <!-- Credit Summary -->
        <Card v-if="authStore.client" title="Facilité de crédit client">
          <div class="kv-rows">
            <div class="kv-row">
              <span>Code client</span>
              <strong class="font-mono">{{ authStore.client.code || 'Non attribué' }}</strong>
            </div>
            <div class="kv-row">
              <span>Plafond accordé</span>
              <strong><Money :amount="authStore.client.creditLimit" /></strong>
            </div>
            <div class="kv-row">
              <span>Encours actuel</span>
              <strong><Money :amount="authStore.client.currentBalance" /></strong>
            </div>
            <div class="kv-row divider-row">
              <span>Crédit disponible</span>
              <strong :class="isCreditExceeded ? 'text-danger' : ''">
                <Money :amount="availableCredit" />
              </strong>
            </div>
          </div>

          <div v-if="isCreditExceeded && form.paymentMethod === 'ON_CREDIT'" class="inline-alert tone-danger mt-alert">
            <Icon name="alert-triangle" :size="15" />
            <span>Montant supérieur au crédit disponible. Choisissez un autre mode de règlement.</span>
          </div>
        </Card>

        <!-- Order Summary & Checkout Form -->
        <Card title="Récapitulatif de commande">
          <div class="kv-rows">
            <div class="kv-row">
              <span>Sous-total HT</span>
              <Money :amount="cartStore.summary.subtotalHt" />
            </div>
            <div class="kv-row">
              <span>TVA estimée</span>
              <Money :amount="cartStore.summary.totalTva" />
            </div>
            <div class="kv-row">
              <span>Logistique</span>
              <Badge tone="success">Offerte</Badge>
            </div>
            <div class="kv-row divider-row total-row">
              <span>Total TTC</span>
              <strong><Money :amount="cartStore.summary.totalTtc" /></strong>
            </div>
          </div>

          <form class="checkout-form" @submit.prevent="handleSubmitOrder">
            <FormField label="Mode de mise à disposition" required>
              <Select v-model="form.fulfillmentType" :options="fulfillmentOptions" />
            </FormField>

            <FormField
              v-if="form.fulfillmentType === 'DELIVERY'"
              label="Adresse de livraison"
              required
            >
              <Textarea
                v-model="form.deliveryAddress"
                :rows="2"
                required
                placeholder="Wilaya, commune, adresse détaillée et contact sur place..."
              />
            </FormField>

            <FormField label="Mode de règlement" required>
              <Select v-model="form.paymentMethod" :options="paymentOptions" />
            </FormField>

            <FormField label="Note ou référence interne">
              <Input
                v-model="form.clientNote"
                placeholder="Ex : N° Bon de commande interne BC-9942"
              />
            </FormField>

            <Button
              type="submit"
              variant="primary"
              size="default"
              :loading="submitting"
              :disabled="
                cartStore.loading ||
                cartStore.summary.hasStockIssue ||
                (isCreditExceeded && form.paymentMethod === 'ON_CREDIT')
              "
              class="checkout-btn"
            >
              Valider la commande
            </Button>
          </form>
        </Card>
      </aside>
    </div>

    <!-- Confirm Remove Single Item -->
    <ConfirmDialog
      :open="Boolean(itemToRemove)"
      title="Retirer l'article du panier"
      message="Cet article sera retiré de votre commande en cours."
      :entity-name="itemToRemove?.name"
      confirm-label="Retirer"
      is-destructive
      @confirm="confirmRemoveItem"
      @cancel="itemToRemove = null"
    />

    <!-- Confirm Clear Cart -->
    <ConfirmDialog
      :open="showClearConfirm"
      title="Vider le panier"
      message="Tous les articles sélectionnés seront retirés de votre panier."
      confirm-label="Vider le panier"
      is-destructive
      @confirm="confirmClearCart"
      @cancel="showClearConfirm = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore, type CartItem } from '../../stores/cart.store';
import { useAuthStore } from '../../stores/auth.store';
import { useOrderStore } from '../../stores/order.store';
import {
  PageHeader,
  Card,
  DataTable,
  EmptyState,
  ConfirmDialog,
  Button,
  Badge,
  Money,
  FormField,
  Input,
  Select,
  Textarea,
  Icon,
  type TableColumn,
} from '../../components/ui';

const router = useRouter();
const cartStore = useCartStore();
const authStore = useAuthStore();
const orderStore = useOrderStore();

const submitting = ref(false);
const submitError = ref<string | null>(null);
const itemToRemove = ref<CartItem | null>(null);
const showClearConfirm = ref(false);

const form = ref({
  fulfillmentType: 'PICKUP' as 'PICKUP' | 'DELIVERY',
  deliveryAddress: authStore.client?.address || '',
  paymentMethod: 'ON_CREDIT' as 'CASH' | 'CHECK' | 'TRANSFER' | 'ON_CREDIT',
  clientNote: '',
});

const columns: TableColumn[] = [
  { key: 'product', label: 'Article', role: 'text' },
  { key: 'unitPrice', label: 'Prix unit. HT', role: 'numeric' },
  { key: 'quantity', label: 'Quantité', role: 'text' },
  { key: 'lineTtc', label: 'Total TTC', role: 'numeric' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const fulfillmentOptions = [
  { value: 'PICKUP', label: 'Retrait au magasin (comptoir)' },
  { value: 'DELIVERY', label: 'Livraison sur chantier / dépôt' },
];

const paymentOptions = [
  { value: 'ON_CREDIT', label: 'À crédit (encours conventionné)' },
  { value: 'CASH', label: 'Espèces (au comptoir)' },
  { value: 'CHECK', label: 'Chèque d’entreprise' },
  { value: 'TRANSFER', label: 'Virement bancaire' },
];

const availableCredit = computed(() => {
  if (!authStore.client) return 0;
  const limit = Number(authStore.client.creditLimit || 0);
  const bal = Number(authStore.client.currentBalance || 0);
  return Math.max(0, limit - bal);
});

const isCreditExceeded = computed(() => cartStore.summary.totalTtc > availableCredit.value);

onMounted(async () => {
  await cartStore.fetchCart();
  if (authStore.token) {
    await authStore.fetchMe();
  }
});

async function updateQty(item: CartItem, newQty: number) {
  if (newQty < (item.minOrderQty || 1)) return;
  try {
    await cartStore.updateQuantity(item.productId, newQty);
  } catch {
    // Handled by store
  }
}

function onQtyInput(item: CartItem, val: string | number) {
  const num = parseInt(String(val), 10);
  if (!isNaN(num) && num >= (item.minOrderQty || 1)) {
    updateQty(item, num);
  }
}

async function confirmRemoveItem() {
  if (!itemToRemove.value) return;
  await cartStore.removeItem(itemToRemove.value.productId);
  itemToRemove.value = null;
}

async function confirmClearCart() {
  await cartStore.clearCart();
  showClearConfirm.value = false;
}

async function handleSubmitOrder() {
  submitError.value = null;
  submitting.value = true;
  try {
    const order = await orderStore.placeOrder({
      fulfillmentType: form.value.fulfillmentType,
      deliveryAddress: form.value.fulfillmentType === 'DELIVERY' ? form.value.deliveryAddress : undefined,
      paymentMethod: form.value.paymentMethod,
      clientNote: form.value.clientNote || undefined,
    });
    await cartStore.fetchCart();
    router.push(`/portal/orders/${order.id}`);
  } catch (err: any) {
    submitError.value = err.message || 'Une erreur est survenue lors de la validation.';
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.cart-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.cart-layout {
  display: grid;
  grid-template-columns: 1fr 360px;
  gap: var(--space-5);
  align-items: start;
}

.cart-items-col,
.cart-sidebar {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.inline-alert {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  font-size: var(--font-size-sm);
}

.inline-alert p {
  margin: 2px 0 0;
  font-size: var(--font-size-xs);
  color: inherit;
}

.inline-alert.tone-warning {
  background-color: var(--color-warning-tint);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning-text);
}

.inline-alert.tone-danger {
  background-color: var(--color-danger-tint);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger-text);
}

.mt-alert {
  margin-top: var(--space-3);
}

.product-cell {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.product-thumb {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-control);
  border: 1px solid var(--color-line);
  background-color: var(--color-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.product-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.thumb-icon {
  color: var(--color-text-muted);
}

.product-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.product-link {
  font-weight: 600;
  color: var(--color-ink);
  text-decoration: none;
}

.product-link:hover {
  text-decoration: underline;
}

.meta-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.stock-warn-note {
  font-size: var(--font-size-xs);
  color: var(--color-warning-text);
  font-weight: 500;
}

.stack-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.qty-control {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.qty-input {
  width: 64px;
}

.strong-text {
  font-weight: 600;
  color: var(--color-ink);
}

.kv-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
}

.divider-row {
  padding-top: var(--space-2);
  margin-top: var(--space-1);
  border-top: 1px solid var(--color-line);
  color: var(--color-ink);
}

.total-row {
  font-size: var(--font-size-md);
}

.text-danger {
  color: var(--color-danger-text);
}

.checkout-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-line);
}

.checkout-btn {
  width: 100%;
}

@media (max-width: 960px) {
  .cart-layout {
    grid-template-columns: 1fr;
  }
}
</style>
