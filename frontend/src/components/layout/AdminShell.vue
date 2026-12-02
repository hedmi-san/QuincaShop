<template>
  <div class="ui-admin-shell" :class="{ 'drawer-open': isDrawerOpen }">
    <!-- Mobile Backdrop -->
    <div
      v-if="isDrawerOpen"
      class="drawer-backdrop"
      aria-hidden="true"
      @click="isDrawerOpen = false"
    />

    <!-- Desktop Module Icon Rail (ERPNext Desk Rail) -->
    <nav class="desk-rail" aria-label="Modules">
      <router-link to="/admin/orders" class="rail-brand" :title="APP_BRAND_NAME">
        <Icon name="box" :size="17" />
      </router-link>

      <div class="rail-modules">
        <router-link
          to="/admin/orders"
          class="rail-item"
          :class="{ 'is-active': activeModule === 'sales' }"
          title="Ventes & Clients"
          aria-label="Ventes & Clients"
        >
          <Icon name="shopping-bag" :size="18" />
        </router-link>

        <router-link
          to="/admin/factures"
          class="rail-item"
          :class="{ 'is-active': activeModule === 'accounting' }"
          title="Facturation & Finances"
          aria-label="Facturation & Finances"
        >
          <Icon name="calculator" :size="18" />
        </router-link>

        <router-link
          to="/admin/stock"
          class="rail-item"
          :class="{ 'is-active': activeModule === 'stock' }"
          title="Catalogue & Stocks"
          aria-label="Catalogue & Stocks"
        >
          <Icon name="boxes" :size="18" />
        </router-link>

        <router-link
          v-if="authStore.isAdmin"
          to="/admin/hr/employees"
          class="rail-item"
          :class="{ 'is-active': activeModule === 'hr' }"
          title="Ressources Humaines"
          aria-label="Ressources Humaines"
        >
          <Icon name="users" :size="18" />
        </router-link>

        <router-link
          v-if="authStore.isAdmin"
          to="/admin/reports"
          class="rail-item"
          :class="{ 'is-active': activeModule === 'reports' }"
          title="Analyses & Rapports"
          aria-label="Analyses & Rapports"
        >
          <Icon name="bar-chart-3" :size="18" />
        </router-link>

        <div class="rail-divider" aria-hidden="true" />

        <router-link
          to="/"
          class="rail-item"
          title="Boutique Publique"
          aria-label="Boutique Publique"
        >
          <Icon name="store" :size="18" />
        </router-link>
      </div>

      <div class="rail-footer">
        <span class="rail-avatar" :title="authStore.user?.fullName || 'Utilisateur'">
          {{ userInitials }}
        </span>
      </div>
    </nav>

    <!-- ERPNext Light Neutral Sidebar -->
    <aside class="admin-sidebar" role="navigation" aria-label="Menu principal">
      <div class="sidebar-header">
        <router-link to="/admin/orders" class="sidebar-brand-link" @click="isDrawerOpen = false">
          <span class="sidebar-brand-title">{{ APP_BRAND_SHORT }}</span>
          <span class="sidebar-brand-sub">Gestion B2B</span>
        </router-link>
        <button
          type="button"
          class="drawer-close-btn"
          aria-label="Fermer le menu"
          @click="isDrawerOpen = false"
        >
          <Icon name="x" :size="18" />
        </button>
      </div>

      <nav class="sidebar-nav">
        <!-- Ventes -->
        <div class="nav-group">
          <span class="nav-group-title">Ventes</span>
          <router-link
            to="/admin/pos"
            class="nav-link"
            :class="{ 'is-active': $route.path === '/admin/pos' }"
            @click="isDrawerOpen = false"
          >
            <Icon name="shopping-cart" :size="16" class="nav-icon" />
            <span>Vente au comptoir</span>
          </router-link>
          <router-link
            to="/admin/orders"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/orders') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="package" :size="16" class="nav-icon" />
            <span>Commandes B2B</span>
          </router-link>
          <router-link
            to="/admin/factures"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/factures') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="file-text" :size="16" class="nav-icon" />
            <span>Factures & avoirs</span>
          </router-link>
          <router-link
            to="/admin/clients/pending"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/clients') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="users" :size="16" class="nav-icon" />
            <span>Clients & comptes</span>
          </router-link>
        </div>

        <!-- Stocks -->
        <div class="nav-group">
          <span class="nav-group-title">Catalogue & stocks</span>
          <router-link
            to="/admin/products"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/products') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="layout-grid" :size="16" class="nav-icon" />
            <span>Catalogue produits</span>
          </router-link>
          <router-link
            to="/admin/stock"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/stock') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="boxes" :size="16" class="nav-icon" />
            <span>Inventaire & stock</span>
          </router-link>
        </div>

        <!-- Finances & RH (Admin Only) -->
        <div v-if="authStore.isAdmin" class="nav-group">
          <span class="nav-group-title">Finances & RH</span>
          <router-link
            to="/admin/reports"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/reports') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="bar-chart-3" :size="16" class="nav-icon" />
            <span>Tableau de bord P&L</span>
          </router-link>
          <router-link
            to="/admin/expenses"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/expenses') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="receipt" :size="16" class="nav-icon" />
            <span>Frais généraux</span>
          </router-link>
          <router-link
            to="/admin/hr/employees"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/hr/employees') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="user-check" :size="16" class="nav-icon" />
            <span>Personnel & salariés</span>
          </router-link>
          <router-link
            to="/admin/hr/payroll"
            class="nav-link"
            :class="{ 'is-active': $route.path.startsWith('/admin/hr/payroll') }"
            @click="isDrawerOpen = false"
          >
            <Icon name="coins" :size="16" class="nav-icon" />
            <span>Livre de paie</span>
          </router-link>
        </div>

        <!-- Vitrine -->
        <div class="nav-group">
          <span class="nav-group-title">Vitrine</span>
          <router-link to="/" class="nav-link" @click="isDrawerOpen = false">
            <Icon name="store" :size="16" class="nav-icon" />
            <span>Boutique publique</span>
          </router-link>
        </div>
      </nav>

      <!-- Sidebar Footer -->
      <div class="sidebar-footer">
        <div class="user-profile-row">
          <div class="user-avatar">
            {{ userInitials }}
          </div>
          <div class="user-meta">
            <span class="user-name">{{ authStore.user?.fullName || 'Utilisateur' }}</span>
            <span class="user-role">{{ roleLabel }}</span>
          </div>
          <button
            type="button"
            class="logout-icon-btn"
            aria-label="Se déconnecter"
            title="Se déconnecter"
            @click="handleLogout"
          >
            <Icon name="log-out" :size="16" />
          </button>
        </div>
      </div>
    </aside>

    <!-- Main Workspace Area -->
    <div class="admin-main">
      <!-- Crisp Sticky Topbar (ERPNext Desk Header) -->
      <header class="admin-topbar">
        <div class="topbar-start">
          <button
            type="button"
            class="drawer-toggle-btn"
            aria-label="Ouvrir le menu de navigation"
            @click="isDrawerOpen = true"
          >
            <Icon name="menu" :size="20" />
          </button>

          <nav class="topbar-breadcrumb" aria-label="Position actuelle">
            <slot name="breadcrumb">
              <span class="crumb-parent">{{ currentBreadcrumb.section }}</span>
              <span class="crumb-sep" aria-hidden="true">/</span>
              <span class="crumb-current">{{ currentBreadcrumb.page }}</span>
            </slot>
          </nav>
        </div>

        <div class="topbar-end">
          <router-link to="/" class="topbar-store-link" title="Ouvrir la boutique publique">
            <Icon name="external-link" :size="14" />
            <span class="store-link-text">Boutique</span>
          </router-link>

          <!-- Notifications -->
          <div class="notif-menu-wrapper">
            <button
              type="button"
              class="topbar-icon-btn"
              :class="{ 'has-unread': authStore.unreadCount > 0 }"
              aria-label="Notifications"
              title="Notifications"
              @click="showNotifs = !showNotifs"
            >
              <Icon name="bell" :size="17" />
              <span v-if="authStore.unreadCount > 0" class="notif-badge">
                {{ authStore.unreadCount }}
              </span>
            </button>

            <!-- Notifications Dropdown -->
            <div v-if="showNotifs" class="notif-panel">
              <div class="notif-panel-header">
                <span class="notif-title">Notifications ({{ authStore.unreadCount }})</span>
                <button
                  v-if="authStore.unreadCount > 0"
                  type="button"
                  class="mark-all-btn"
                  @click="authStore.markAllNotificationsRead()"
                >
                  Tout marquer lu
                </button>
              </div>
              <div v-if="!authStore.notifications?.length" class="notif-empty">
                Aucune nouvelle notification.
              </div>
              <div v-else class="notif-items">
                <div
                  v-for="n in authStore.notifications"
                  :key="n.id"
                  class="notif-row"
                  :class="{ 'is-unread': !n.is_read }"
                  @click="onNotifClick(n)"
                >
                  <div class="notif-row-title">{{ n.title }}</div>
                  <div v-if="n.body" class="notif-row-body">{{ n.body }}</div>
                  <div class="notif-row-time">{{ formatDateTime(n.created_at) }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Pure White Workspace Content -->
      <main class="admin-page-body">
        <slot />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore, type NotificationItem } from '../../stores/auth.store';
import Icon from '../ui/Icon.vue';
import { APP_BRAND_NAME, APP_BRAND_SHORT } from '../../lib/brand';
import { formatDateTime } from '../../lib/format';

const authStore = useAuthStore();
const route = useRoute();
const router = useRouter();

const isDrawerOpen = ref(false);
const showNotifs = ref(false);

const userInitials = computed(() => {
  const name = authStore.user?.fullName || 'A';
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
});

const roleLabel = computed(() => {
  const r = authStore.user?.role;
  if (r === 'ADMIN') return 'Administrateur';
  if (r === 'ACCOUNTANT') return 'Comptable';
  return 'Équipe';
});

const activeModule = computed(() => {
  const p = route.path;
  if (p.startsWith('/admin/factures') || p.startsWith('/admin/expenses')) return 'accounting';
  if (p.startsWith('/admin/products') || p.startsWith('/admin/stock')) return 'stock';
  if (p.startsWith('/admin/hr')) return 'hr';
  if (p.startsWith('/admin/reports')) return 'reports';
  return 'sales';
});

const currentBreadcrumb = computed(() => {
  const p = route.path;
  if (p === '/admin/pos') return { section: 'Ventes', page: 'Vente au comptoir' };
  if (p.startsWith('/admin/orders')) return { section: 'Ventes', page: 'Commandes B2B' };
  if (p.startsWith('/admin/factures')) return { section: 'Finances', page: 'Factures & avoirs' };
  if (p.includes('/ledger')) return { section: 'Clients', page: 'Grand livre client' };
  if (p.startsWith('/admin/clients/pending') || p === '/admin/clients') return { section: 'Ventes', page: 'Clients & comptes' };
  if (p.startsWith('/admin/clients/')) return { section: 'Clients', page: 'Fiche client' };
  if (p.startsWith('/admin/products')) return { section: 'Stocks', page: 'Catalogue produits' };
  if (p.startsWith('/admin/stock')) return { section: 'Stocks', page: 'Inventaire & stock' };
  if (p.startsWith('/admin/expenses')) return { section: 'Finances', page: 'Frais généraux' };
  if (p.startsWith('/admin/hr/employees')) return { section: 'Ressources humaines', page: 'Personnel & salariés' };
  if (p.startsWith('/admin/hr/payroll')) return { section: 'Ressources humaines', page: 'Livre de paie' };
  if (p.startsWith('/admin/reports')) return { section: 'Tableau de bord', page: 'Analyses P&L' };
  return { section: 'Espace gestion', page: APP_BRAND_SHORT };
});

function handleLogout() {
  authStore.logout();
  router.push('/login');
}

async function onNotifClick(n: NotificationItem) {
  if (!n.is_read) {
    await authStore.markNotificationRead(n.id);
  }
  showNotifs.value = false;
  if (n.link) {
    router.push(n.link);
  }
}
</script>

<style scoped>
.ui-admin-shell {
  display: flex;
  min-height: 100vh;
  background-color: var(--color-surface);
  color: var(--color-ink);
}

/* ==========================================================================
   1. ERPNext Left Module Icon Rail (52px on desktop >= 1024px)
   ========================================================================== */
.desk-rail {
  width: 52px;
  background-color: var(--color-surface);
  border-inline-end: 1px solid var(--color-line);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-3) 0;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  z-index: var(--z-sticky);
}

.rail-brand {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-control);
  background-color: var(--color-brand);
  color: var(--color-text-inverse);
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  margin-bottom: var(--space-4);
  transition: background-color var(--transition-fast);
}

.rail-brand:hover {
  background-color: var(--color-brand-hover);
}

.rail-modules {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  flex: 1;
}

.rail-item {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-control);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
  text-decoration: none;
  border: 1px solid transparent;
  transition: background-color var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast);
}

.rail-item:hover {
  background-color: var(--color-subtle);
  color: var(--color-ink);
}

.rail-item.is-active {
  background-color: var(--color-surface);
  color: var(--color-ink);
  border-color: var(--color-line);
  box-shadow: var(--shadow-xs);
}

.rail-divider {
  width: 24px;
  height: 1px;
  background-color: var(--color-line);
  margin: var(--space-2) 0;
}

.rail-footer {
  padding-top: var(--space-2);
}

.rail-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-pill);
  background-color: var(--color-muted-fill);
  color: var(--color-ink);
  font-size: var(--font-size-xs);
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
}

/* ==========================================================================
   2. ERPNext Light Neutral Sidebar (220px desktop)
   ========================================================================== */
.admin-sidebar {
  width: 224px;
  background-color: var(--color-subtle);
  border-inline-end: 1px solid var(--color-line);
  color: var(--color-ink);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  transition: transform var(--transition-normal);
  z-index: var(--z-drawer);
}

.sidebar-header {
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--color-line);
  flex-shrink: 0;
}

.sidebar-brand-link {
  display: flex;
  flex-direction: column;
  text-decoration: none;
  color: inherit;
  min-width: 0;
}

.sidebar-brand-title {
  font-family: var(--font-sans);
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--color-ink);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-brand-sub {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: 1.2;
}

.drawer-close-btn {
  display: none;
  background: transparent;
  border: none;
  color: var(--color-text-secondary);
  cursor: pointer;
  padding: var(--space-1);
  border-radius: var(--radius-control);
}

.drawer-close-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-ink);
}

.sidebar-nav {
  flex: 1;
  padding: var(--space-3) var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  overflow-y: auto;
}

.nav-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-group-title {
  font-family: var(--font-sans);
  font-size: var(--font-size-xs);
  font-weight: 500;
  color: var(--color-text-muted);
  padding: var(--space-1) var(--space-3);
}

.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 34px;
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-control);
  border: 1px solid transparent;
  font-family: var(--font-sans);
  font-size: var(--font-size-sm);
  font-weight: 400;
  color: var(--color-text-secondary);
  text-decoration: none;
  transition: background-color var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.nav-link:hover {
  background-color: var(--color-hover);
  color: var(--color-ink);
}

/* Signature ERPNext Floating White Active Nav Pill */
.nav-link.is-active {
  background-color: var(--color-surface);
  color: var(--color-ink);
  font-weight: 500;
  border-color: var(--color-line);
  box-shadow: var(--shadow-xs);
}

.nav-icon {
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.nav-link.is-active .nav-icon,
.nav-link:hover .nav-icon {
  color: var(--color-ink);
}

.sidebar-footer {
  padding: var(--space-3);
  border-top: 1px solid var(--color-line);
  flex-shrink: 0;
}

.user-profile-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.user-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-pill);
  background-color: var(--color-muted-fill);
  color: var(--color-ink);
  border: 1px solid var(--color-line);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-size-xs);
  font-weight: 600;
  flex-shrink: 0;
}

.user-meta {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.user-name {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-role {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.logout-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-control);
  background: transparent;
  border: 1px solid transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.logout-icon-btn:hover {
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
}

/* ==========================================================================
   3. Main Content Area & Crisp Sticky Topbar
   ========================================================================== */
.admin-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background-color: var(--color-surface);
}

.admin-topbar {
  height: 52px;
  background-color: var(--color-surface);
  border-bottom: 1px solid var(--color-line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-5);
  position: sticky;
  top: 0;
  z-index: var(--z-sticky);
  flex-shrink: 0;
}

.topbar-start {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.drawer-toggle-btn {
  display: none;
  background: transparent;
  border: none;
  color: var(--color-ink);
  cursor: pointer;
  padding: var(--space-1);
  border-radius: var(--radius-control);
}

.drawer-toggle-btn:hover {
  background-color: var(--color-muted-fill);
}

.topbar-breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-base);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.crumb-parent {
  color: var(--color-text-muted);
  font-weight: 400;
}

.crumb-sep {
  color: var(--color-text-tertiary);
}

.crumb-current {
  color: var(--color-ink);
  font-weight: 600;
}

.topbar-end {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.topbar-store-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--height-control-dense);
  padding: 0 var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  color: var(--color-text-secondary);
  font-size: var(--font-size-sm);
  font-weight: 500;
  text-decoration: none;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.topbar-store-link:hover {
  background-color: var(--color-muted-fill);
  color: var(--color-ink);
}

.topbar-icon-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--height-control-dense);
  height: var(--height-control-dense);
  border-radius: var(--radius-control);
  background: transparent;
  border: 1px solid var(--color-line);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}

.topbar-icon-btn:hover {
  background-color: var(--color-subtle);
  color: var(--color-ink);
}

.notif-badge {
  position: absolute;
  top: -4px;
  inset-inline-end: -4px;
  background-color: var(--color-danger);
  color: var(--color-text-inverse);
  font-size: var(--font-size-xs);
  font-weight: 600;
  padding: 0 5px;
  min-width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  font-variant-numeric: tabular-nums;
}

.notif-menu-wrapper {
  position: relative;
}

.notif-panel {
  position: absolute;
  inset-inline-end: 0;
  top: calc(100% + var(--space-2));
  width: 320px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-md);
  z-index: var(--z-dropdown);
  overflow: hidden;
}

.notif-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-subtle);
  border-bottom: 1px solid var(--color-line);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.mark-all-btn {
  background: transparent;
  border: none;
  color: var(--color-ink);
  font-size: var(--font-size-xs);
  font-weight: 500;
  text-decoration: underline;
  cursor: pointer;
}

.notif-empty {
  padding: var(--space-5);
  text-align: center;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.notif-items {
  max-height: 280px;
  overflow-y: auto;
}

.notif-row {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-line);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.notif-row:last-child {
  border-bottom: none;
}

.notif-row:hover {
  background-color: var(--color-subtle);
}

.notif-row.is-unread {
  background-color: var(--color-info-tint);
}

.notif-row-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-ink);
}

.notif-row-body {
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
}

.notif-row-time {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  margin-top: 2px;
}

/* Page Body: Calm padding budget (24px desktop / 16px mobile) */
.admin-page-body {
  flex: 1;
  padding: var(--space-5);
  max-width: 1440px;
  width: 100%;
  min-width: 0;
  margin: 0 auto;
}

/* Tablet: Hide narrow icon rail to save horizontal space */
@media (max-width: 1024px) {
  .desk-rail {
    display: none;
  }
}

/* Mobile Drawer Behavior <= 768px */
@media (max-width: 768px) {
  .admin-sidebar {
    position: fixed;
    top: 0;
    bottom: 0;
    inset-inline-start: 0;
    width: 264px;
    transform: translateX(-100%);
    box-shadow: var(--shadow-dialog);
  }

  .ui-admin-shell.drawer-open .admin-sidebar {
    transform: translateX(0);
  }

  .drawer-backdrop {
    position: fixed;
    inset: 0;
    background-color: var(--color-backdrop);
    z-index: calc(var(--z-drawer) - 1);
  }

  .drawer-toggle-btn,
  .drawer-close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--height-control-touch);
    min-height: var(--height-control-touch);
  }

  .nav-link {
    min-height: var(--height-control-touch);
    font-size: var(--font-size-base);
  }

  .topbar-icon-btn,
  .logout-icon-btn {
    min-width: var(--height-control-touch);
    min-height: var(--height-control-touch);
  }

  .store-link-text {
    display: none;
  }

  .topbar-store-link {
    min-width: var(--height-control-touch);
    min-height: var(--height-control-touch);
    padding: 0;
    justify-content: center;
  }

  .admin-topbar {
    padding: 0 var(--space-3);
  }

  .admin-page-body {
    padding: var(--space-4);
  }
}
</style>
