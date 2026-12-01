<template>
  <div class="product-detail-view">
    <!-- Breadcrumb -->
    <nav class="breadcrumb" aria-label="Fil d'Ariane">
      <router-link to="/">Catalogue</router-link>
      <span class="separator" aria-hidden="true">/</span>
      <template v-if="product?.category_name">
        <a href="#" @click.prevent="filterByCategory(product.category_id)">{{ product.category_name }}</a>
        <span class="separator" aria-hidden="true">/</span>
      </template>
      <span class="current">{{ product?.name || 'Fiche article' }}</span>
    </nav>

    <!-- Loading Skeleton -->
    <div v-if="catalogStore.loading" class="detail-grid">
      <Skeleton height="380px" />
      <div class="skeleton-col">
        <Skeleton height="36px" width="75%" />
        <Skeleton height="160px" />
        <Skeleton height="120px" />
      </div>
    </div>

    <!-- Empty / Not found -->
    <Card v-else-if="!product">
      <EmptyState
        icon="package-x"
        title="Article introuvable"
        message="Le produit demandé n'existe pas ou n'est plus disponible au catalogue."
        action-label="Retour au catalogue"
        @action="router.push('/')"
      />
    </Card>

    <!-- Product Detail Grid -->
    <div v-else class="detail-grid">
      <!-- Left: Photo Gallery -->
      <div class="gallery-column">
        <div class="main-photo-wrapper">
          <img
            v-if="selectedImage"
            :src="selectedImage"
            :alt="product.name"
            class="main-photo"
          />
          <div v-else class="photo-placeholder">
            <span class="brand-initials">{{ brandInitials }}</span>
            <span class="placeholder-caption">{{ product.brand || APP_BRAND_SHORT }}</span>
          </div>

          <div class="gallery-status-badge">
            <StatusPill :status="product.availability || 'IN_STOCK'" />
          </div>
        </div>

        <div v-if="product.images && product.images.length > 1" class="thumbnail-strip">
          <button
            v-for="img in product.images"
            :key="img.id"
            type="button"
            class="thumb-btn"
            :class="{ 'is-active': selectedImage === img.url }"
            :aria-label="`Afficher l'image de ${product.name}`"
            @click="selectedImage = img.url"
          >
            <img :src="img.thumb_url || img.url" :alt="img.alt || product.name" class="thumb-img" />
          </button>
        </div>
      </div>

      <!-- Right: Commercial & Technical Details -->
      <div class="info-column">
        <div class="meta-badges">
          <Badge v-if="product.brand" tone="neutral">{{ product.brand }}</Badge>
          <Badge tone="neutral">Réf : {{ product.reference }}</Badge>
          <Badge v-if="product.unit" tone="neutral">Unité : {{ product.unit }}</Badge>
          <Badge v-if="product.box_size > 1" tone="neutral">Colisage : {{ product.box_size }} pcs</Badge>
        </div>

        <h1 class="detail-title">{{ product.name }}</h1>

        <!-- Pricing & Ordering Card -->
        <Card>
          <!-- Active Client View -->
          <template v-if="authStore.isActiveClient && product.sale_price !== undefined">
            <div class="pricing-block">
              <div class="price-row main-price">
                <span class="price-label">Prix grossiste HT</span>
                <span class="price-val"><Money :amount="product.sale_price" /></span>
              </div>
              <div class="price-row">
                <span class="price-label">TVA ({{ product.tva || 19 }} %)</span>
                <span class="price-sub"><Money :amount="(Number(product.sale_price) * (product.tva || 19)) / 100" /></span>
              </div>
              <div v-if="product.price_ttc" class="price-row ttc-row">
                <span class="price-label">Total TTC</span>
                <span class="price-ttc"><Money :amount="product.price_ttc" /></span>
              </div>

              <div v-if="product.min_order_qty && product.min_order_qty > 1" class="min-qty-note">
                <Icon name="info" :size="14" />
                <span>Quantité minimale : <strong>{{ product.min_order_qty }} {{ product.unit }}</strong></span>
              </div>

              <div class="cart-actions">
                <div class="qty-control">
                  <Button
                    variant="secondary"
                    size="dense"
                    icon="minus"
                    icon-only
                    aria-label="Diminuer la quantité"
                    :disabled="Number(orderQty) <= (product.min_order_qty || 1) || addingToCart"
                    @click="orderQty = Math.max((product.min_order_qty || 1), Number(orderQty) - 1)"
                  />
                  <Input
                    v-model="orderQty"
                    type="number"
                    size="dense"
                    :min="product.min_order_qty || 1"
                    :disabled="addingToCart"
                    class="qty-input"
                  />
                  <Button
                    variant="secondary"
                    size="dense"
                    icon="plus"
                    icon-only
                    aria-label="Augmenter la quantité"
                    :disabled="addingToCart"
                    @click="orderQty = Number(orderQty) + 1"
                  />
                </div>

                <Button
                  variant="primary"
                  size="default"
                  icon="shopping-cart"
                  :loading="addingToCart"
                  :disabled="product.availability === 'OUT_OF_STOCK'"
                  class="add-cart-btn"
                  @click="handleAddToCart"
                >
                  {{ product.availability === 'OUT_OF_STOCK' ? 'Rupture de stock' : 'Ajouter au panier' }}
                </Button>
              </div>

              <div v-if="cartSuccessMessage" class="feedback-row is-success">
                <span class="feedback-text">
                  <Icon name="check-circle" :size="15" />
                  <span>{{ cartSuccessMessage }}</span>
                </span>
                <router-link to="/portal/cart" class="feedback-link">Voir mon panier</router-link>
              </div>

              <div v-if="cartErrorMessage" class="feedback-row is-error">
                <span class="feedback-text">
                  <Icon name="alert-circle" :size="15" />
                  <span>{{ cartErrorMessage }}</span>
                </span>
              </div>
            </div>
          </template>

          <!-- Guest / Visitor Gate -->
          <template v-else>
            <div class="visitor-gate">
              <div class="gate-header">
                <div class="gate-icon-circle">
                  <Icon name="lock" :size="18" />
                </div>
                <div>
                  <h2 class="gate-title">Tarifs réservés aux professionnels agréés</h2>
                  <p class="gate-copy">
                    Connectez-vous ou ouvrez un compte professionnel pour consulter les prix grossistes et commander en ligne.
                  </p>
                </div>
              </div>
              <div class="gate-actions">
                <Button variant="primary" size="dense" @click="router.push(`/login?redirect=/products/${product.slug}`)">
                  Se connecter
                </Button>
                <Button variant="secondary" size="dense" @click="router.push('/register')">
                  Ouvrir un compte pro
                </Button>
              </div>
            </div>
          </template>
        </Card>

        <!-- Description -->
        <Card v-if="product.description" title="Description & usage">
          <p class="description-text">{{ product.description }}</p>
        </Card>

        <!-- Technical Specs -->
        <Card v-if="specItems.length > 0" title="Fiche technique">
          <KeyValueList :items="specItems" />
        </Card>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth.store';
import { useCatalogStore } from '../../stores/catalog.store';
import { useCartStore } from '../../stores/cart.store';
import { APP_BRAND_SHORT } from '../../lib/brand';
import {
  Card,
  KeyValueList,
  EmptyState,
  Skeleton,
  StatusPill,
  Badge,
  Money,
  Button,
  Input,
  Icon,
} from '../../components/ui';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const catalogStore = useCatalogStore();
const cartStore = useCartStore();

const selectedImage = ref<string | null>(null);
const orderQty = ref<number | string>(1);
const addingToCart = ref(false);
const cartSuccessMessage = ref<string | null>(null);
const cartErrorMessage = ref<string | null>(null);

const product = computed(() => catalogStore.currentProduct);

const brandInitials = computed(() => {
  const source = product.value?.brand || product.value?.name || 'OI';
  return source.slice(0, 2).toUpperCase();
});

const specItems = computed(() => {
  const specs = product.value?.specs;
  if (!specs || typeof specs !== 'object') return [];
  return Object.entries(specs).map(([k, v]) => ({
    label: formatSpecKey(k),
    value: String(v ?? 'Non renseigné'),
  }));
});

async function loadProduct() {
  const slug = route.params.slug as string;
  if (!slug) return;
  const p = await catalogStore.fetchProductBySlug(slug);
  if (p) {
    selectedImage.value = p.primary_image || (p.images?.[0]?.url ?? null);
    orderQty.value = p.min_order_qty || 1;
  }
}

async function handleAddToCart() {
  if (!product.value) return;
  const qty = Math.max(product.value.min_order_qty || 1, Number(orderQty.value) || 1);
  cartSuccessMessage.value = null;
  cartErrorMessage.value = null;
  addingToCart.value = true;

  try {
    await cartStore.addItem(product.value.id, qty);
    cartSuccessMessage.value = `${qty} ${product.value.unit || 'article(s)'} ajouté(s) au panier.`;
  } catch (err: any) {
    cartErrorMessage.value = err.message || 'Impossible d’ajouter cet article au panier.';
  } finally {
    addingToCart.value = false;
  }
}

onMounted(() => {
  loadProduct();
});

watch(
  () => route.params.slug,
  () => {
    loadProduct();
  }
);

function formatSpecKey(key: string | number): string {
  const s = String(key).replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function filterByCategory(categoryId: number | null) {
  if (!categoryId) return;
  const cat = catalogStore.categories.find((c) => c.id === categoryId);
  if (cat) {
    catalogStore.setCategory(cat.slug);
    router.push('/');
  }
}
</script>

<style scoped>
.product-detail-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.breadcrumb a {
  color: var(--color-text-muted);
  text-decoration: none;
}

.breadcrumb a:hover {
  color: var(--color-ink);
  text-decoration: underline;
}

.separator {
  color: var(--color-text-tertiary);
}

.current {
  color: var(--color-ink);
  font-weight: 500;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-6);
  align-items: start;
}

.skeleton-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.gallery-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.main-photo-wrapper {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-card);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.main-photo {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: var(--space-5);
}

.photo-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-muted);
}

.brand-initials {
  font-size: var(--font-size-3xl);
  font-weight: 600;
  color: var(--color-text-tertiary);
}

.placeholder-caption {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.gallery-status-badge {
  position: absolute;
  top: var(--space-3);
  inset-inline-end: var(--space-3);
}

.thumbnail-strip {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
}

.thumb-btn {
  width: 68px;
  height: 68px;
  border-radius: var(--radius-control);
  border: 1px solid var(--color-line);
  background-color: var(--color-surface);
  padding: var(--space-1);
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color var(--transition-fast);
}

.thumb-btn.is-active {
  border-color: var(--color-ink);
}

.thumb-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.info-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.meta-badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.detail-title {
  font-size: var(--font-size-2xl);
  font-weight: 600;
  color: var(--color-ink);
  line-height: var(--line-height-tight);
  margin: 0;
}

.pricing-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.price-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-3);
}

.price-label {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.price-val {
  font-size: var(--font-size-2xl);
  font-weight: 600;
  color: var(--color-ink);
}

.price-sub {
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
}

.ttc-row {
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-line);
}

.price-ttc {
  font-size: var(--font-size-md);
  font-weight: 600;
  color: var(--color-ink);
}

.min-qty-note {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
  margin-top: var(--space-2);
}

.cart-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-line);
}

.qty-control {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.qty-input {
  width: 72px;
}

.add-cart-btn {
  flex: 1;
  min-width: 180px;
}

.feedback-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  font-size: var(--font-size-sm);
  margin-top: var(--space-2);
}

.feedback-row.is-success {
  background-color: var(--color-success-tint);
  border: 1px solid var(--color-success-border);
  color: var(--color-success-text);
}

.feedback-row.is-error {
  background-color: var(--color-danger-tint);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger-text);
}

.feedback-text {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.feedback-link {
  font-weight: 600;
  color: inherit;
  text-decoration: underline;
}

.visitor-gate {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.gate-header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.gate-icon-circle {
  width: 38px;
  height: 38px;
  border-radius: var(--radius-pill);
  background-color: var(--color-muted-fill);
  color: var(--color-text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.gate-title {
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0 0 var(--space-1) 0;
}

.gate-copy {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  margin: 0;
}

.gate-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.description-text {
  font-size: var(--font-size-base);
  color: var(--color-text-secondary);
  margin: 0;
}

@media (max-width: 900px) {
  .detail-grid {
    grid-template-columns: 1fr;
    gap: var(--space-5);
  }
}
</style>
