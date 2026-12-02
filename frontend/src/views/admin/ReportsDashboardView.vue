<template>
  <div class="reports-page">
    <PageHeader
      title="Analyses financières & pilotage"
      subtitle="Compte de résultat (P&L), valorisation des stocks et balance âgée des créances."
    >
      <template #actions>
        <Button
          v-if="currentTab === 'pnl'"
          variant="secondary"
          size="dense"
          icon="download"
          :loading="reportStore.downloading"
          @click="reportStore.downloadExcelReport('income-statement', { from: pnlFromDate, to: pnlToDate })"
        >
          Exporter Excel
        </Button>
        <Button
          v-else-if="currentTab === 'stock'"
          variant="secondary"
          size="dense"
          icon="download"
          :loading="reportStore.downloading"
          @click="reportStore.downloadExcelReport('stock-valuation')"
        >
          Exporter inventaire
        </Button>
        <Button
          v-else-if="currentTab === 'receivables'"
          variant="secondary"
          size="dense"
          icon="download"
          :loading="reportStore.downloading"
          @click="reportStore.downloadExcelReport('receivables')"
        >
          Exporter balance âgée
        </Button>
      </template>
    </PageHeader>

    <!-- ERPNext Clean Underline Tab Bar -->
    <div class="tabs-bar" role="tablist">
      <Button
        variant="ghost"
        size="dense"
        icon="bar-chart-3"
        class="tab-item"
        :class="{ 'is-active': currentTab === 'kpis' }"
        @click="switchTab('kpis')"
      >
        Vue d'ensemble
      </Button>
      <Button
        variant="ghost"
        size="dense"
        icon="trending-up"
        class="tab-item"
        :class="{ 'is-active': currentTab === 'pnl' }"
        @click="switchTab('pnl')"
      >
        Compte de résultat (P&L)
      </Button>
      <Button
        variant="ghost"
        size="dense"
        icon="boxes"
        class="tab-item"
        :class="{ 'is-active': currentTab === 'stock' }"
        @click="switchTab('stock')"
      >
        Valorisation des stocks
      </Button>
      <Button
        variant="ghost"
        size="dense"
        icon="credit-card"
        class="tab-item"
        :class="{ 'is-active': currentTab === 'receivables' }"
        @click="switchTab('receivables')"
      >
        Balance âgée
      </Button>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="reportStore.loading && !reportStore.downloading" class="skeleton-stack">
      <div class="kpi-grid">
        <Skeleton height="96px" />
        <Skeleton height="96px" />
        <Skeleton height="96px" />
        <Skeleton height="96px" />
      </div>
      <Skeleton height="280px" />
    </div>

    <!-- Error State -->
    <Card v-else-if="reportStore.error">
      <EmptyState
        icon="alert-triangle"
        title="Impossible de charger les analyses"
        :message="reportStore.error"
        action-label="Réessayer"
        @action="reloadCurrentTab"
      />
    </Card>

    <!-- ============================================================== -->
    <!-- TAB 1: EXECUTIVE DASHBOARD (ERPNext Accounts & Selling Style)  -->
    <!-- ============================================================== -->
    <div v-else-if="currentTab === 'kpis' && reportStore.dashboardKpis" class="tab-content">
      <section class="kpi-grid">
        <StatCard
          label="Chiffre d'affaires du jour"
          :amount="reportStore.dashboardKpis.today.revenueTtc"
          :meta="`${reportStore.dashboardKpis.today.ordersCount} commande(s) aujourd'hui`"
        />
        <StatCard
          label="Ventes mensuelles (MTD)"
          :amount="reportStore.dashboardKpis.monthToDate.revenueTtc"
          :meta="`${reportStore.dashboardKpis.monthToDate.ordersCount} commande(s) ce mois`"
        />
        <StatCard
          label="Encaissements nets du mois"
          :amount="reportStore.dashboardKpis.monthToDate.netCashCollected ?? reportStore.dashboardKpis.monthToDate.paymentsReceived"
          :meta="
            Number(reportStore.dashboardKpis.monthToDate.refundsIssued) > 0
              ? `Versements ${formatMoney(reportStore.dashboardKpis.monthToDate.paymentsReceived)} − Remboursements ${formatMoney(reportStore.dashboardKpis.monthToDate.refundsIssued || 0)}`
              : 'Règlements clients encaissés'
          "
        />
        <StatCard
          label="Total créances clients"
          :amount="reportStore.dashboardKpis.balances.totalReceivables"
          :tone="Number(reportStore.dashboardKpis.balances.totalReceivables) > 0 ? 'warning' : 'neutral'"
          :meta="`${reportStore.dashboardKpis.alerts.debtorClientsCount} client(s) débiteur(s)`"
        />
        <StatCard
          label="Valeur du stock (coût d'achat)"
          :amount="reportStore.dashboardKpis.balances.totalInventoryCost"
          meta="Actif immobilisé en marchandise"
        />
      </section>

      <!-- Operational Attention Cards -->
      <section class="alerts-grid">
        <Card class="attention-card">
          <div class="attention-row">
            <div class="attention-icon" :class="{ 'is-alert': reportStore.dashboardKpis.alerts.pendingClientsCount > 0 }">
              <Icon name="users" :size="18" />
            </div>
            <div class="attention-copy">
              <strong class="attention-title">
                {{ reportStore.dashboardKpis.alerts.pendingClientsCount }} demande(s) d'agrément en attente
              </strong>
              <p class="attention-desc">Comptes B2B en attente de vérification du Registre de Commerce.</p>
            </div>
            <Button variant="secondary" size="dense" @click="router.push('/admin/clients/pending')">
              Examiner
            </Button>
          </div>
        </Card>

        <Card class="attention-card">
          <div class="attention-row">
            <div class="attention-icon" :class="{ 'is-alert': reportStore.dashboardKpis.alerts.lowStockCount > 0 }">
              <Icon name="alert-triangle" :size="18" />
            </div>
            <div class="attention-copy">
              <strong class="attention-title">
                {{ reportStore.dashboardKpis.alerts.lowStockCount }} article(s) en alerte ou rupture
              </strong>
              <p class="attention-desc">Quantité disponible inférieure ou égale au seuil de sécurité.</p>
            </div>
            <Button variant="secondary" size="dense" @click="openLowStockTab">
              Voir le stock
            </Button>
          </div>
        </Card>
      </section>

      <!-- Recent Orders Table -->
      <div class="section-block">
        <div class="section-header">
          <h2 class="section-title">Dernières commandes enregistrées</h2>
          <Button variant="ghost" size="dense" @click="router.push('/admin/orders')">
            Voir toutes les commandes
          </Button>
        </div>

        <DataTable
          :columns="recentOrdersColumns"
          :data="reportStore.dashboardKpis.recentOrders || []"
          empty-title="Aucune commande récente"
          empty-message="Les dernières commandes B2B et comptoir apparaîtront ici."
        >
          <template #cell-order_number="{ row }">
            <span class="font-mono strong-text">{{ row.order_number }}</span>
          </template>
          <template #cell-client_name="{ row }">
            <div class="stack-cell">
              <span class="strong-text"><bdi dir="auto">{{ row.client_name }}</bdi></span>
              <span class="muted-xs font-mono">{{ row.client_code }}</span>
            </div>
          </template>
          <template #cell-created_at="{ row }">
            <DateTime :value="row.created_at" include-time />
          </template>
          <template #cell-total_ttc="{ row }">
            <span class="strong-text"><Money :amount="row.total_ttc" /></span>
          </template>
          <template #cell-status="{ row }">
            <StatusPill :status="row.status" />
          </template>
        </DataTable>
      </div>
    </div>

    <!-- ============================================================== -->
    <!-- TAB 2: INCOME STATEMENT (P&L)                                  -->
    <!-- ============================================================== -->
    <div v-else-if="currentTab === 'pnl' && reportStore.incomeStatement" class="tab-content">
      <Card>
        <div class="pnl-filter-bar">
          <div class="date-range-fields">
            <FormField label="Du">
              <Input v-model="pnlFromDate" type="date" size="dense" variant="filled" />
            </FormField>
            <FormField label="Au">
              <Input v-model="pnlToDate" type="date" size="dense" variant="filled" />
            </FormField>
            <div class="filter-btn-align">
              <Button variant="primary" size="dense" @click="applyPnlFilter">
                Actualiser
              </Button>
            </div>
          </div>

          <div class="preset-group">
            <Button variant="ghost" size="dense" @click="setPresetPeriod('this-year')">Année en cours</Button>
            <Button variant="ghost" size="dense" @click="setPresetPeriod('this-month')">Ce mois</Button>
            <Button variant="ghost" size="dense" @click="setPresetPeriod('last-month')">Mois dernier</Button>
          </div>
        </div>
      </Card>

      <!-- P&L Summary KPIs -->
      <section class="kpi-grid">
        <StatCard
          label="Chiffre d'affaires net (HT)"
          :amount="reportStore.incomeStatement.revenue.netRevenueHT"
          :meta="`${reportStore.incomeStatement.revenue.ordersCount} commandes livrées`"
        />
        <StatCard
          label="Coût d'achat net (COGS)"
          :amount="reportStore.incomeStatement.cogs.total"
          :meta="
            Number(reportStore.incomeStatement.cogs.returnedStockCogs) > 0
              ? `Dont ${formatMoney(reportStore.incomeStatement.cogs.returnedStockCogs || 0)} déduits (retours remis en stock)`
              : 'Coût des marchandises vendues'
          "
        />
        <StatCard
          label="Marge brute commerciale"
          :amount="reportStore.incomeStatement.grossMargin.amount"
          :meta="`Taux de marge : ${reportStore.incomeStatement.grossMargin.percentage} %`"
        />
        <StatCard
          label="Frais généraux"
          :amount="reportStore.incomeStatement.overheadExpenses.total"
          :meta="`${reportStore.incomeStatement.overheadExpenses.categories.length} poste(s) de charges`"
        />
        <StatCard
          label="Masse salariale"
          :amount="reportStore.incomeStatement.payroll.total"
          :meta="`${reportStore.incomeStatement.payroll.payslipsCount} bulletin(s) de paie`"
        />
        <StatCard
          label="Résultat net d'exploitation"
          :amount="reportStore.incomeStatement.netProfit.amount"
          :tone="reportStore.incomeStatement.netProfit.status === 'PROFIT' ? 'success' : 'danger'"
          :meta="`${reportStore.incomeStatement.netProfit.status === 'PROFIT' ? 'Bénéfice net' : 'Déficit'} • ${reportStore.incomeStatement.netProfit.percentage} %`"
        />
      </section>

      <!-- Consolidated P&L Statement Table -->
      <DataTable
        :columns="pnlColumns"
        :data="pnlRows"
        row-key="id"
        empty-title="Aucune donnée sur cette période"
        empty-message="Ajustez les dates pour afficher le compte de résultat."
      >
        <template #cell-label="{ row }">
          <span :class="{ 'strong-text': row.isSubtotal || row.isHeader, 'indent-text': row.isIndent }">
            {{ row.label }}
          </span>
        </template>
        <template #cell-amount="{ row }">
          <span v-if="row.amount !== null" :class="{ 'strong-text': row.isSubtotal }">
            <Money :amount="row.amount" :highlight-negative="row.isFinal" />
          </span>
          <span v-else class="text-muted">—</span>
        </template>
        <template #cell-ratio="{ row }">
          <span class="tabular-num" :class="{ 'strong-text': row.isSubtotal }">{{ row.ratio }}</span>
        </template>
        <template #cell-note="{ row }">
          <span class="muted-sm">{{ row.note }}</span>
        </template>
      </DataTable>
    </div>

    <!-- ============================================================== -->
    <!-- TAB 3: STOCK ASSET VALUATION                                   -->
    <!-- ============================================================== -->
    <div v-else-if="currentTab === 'stock' && reportStore.stockValuation" class="tab-content">
      <section class="kpi-grid">
        <StatCard
          label="Valeur du stock (achat)"
          :amount="reportStore.stockValuation.summary.totalCostValue"
          meta="Actif immobilisé en entrepôt"
        />
        <StatCard
          label="Valeur potentielle de vente"
          :amount="reportStore.stockValuation.summary.totalRetailValue"
          meta="Au tarif de vente B2B"
        />
        <StatCard
          label="Marge potentielle globale"
          :amount="reportStore.stockValuation.summary.totalPotentialMargin"
          :meta="`Taux : ${reportStore.stockValuation.summary.potentialMarginRate} %`"
        />
        <StatCard
          label="Unités physiques en stock"
          :value="reportStore.stockValuation.summary.totalPhysicalUnits.toLocaleString('fr-FR')"
          :meta="`${reportStore.stockValuation.summary.totalSkus} références actives`"
        />
      </section>

      <FilterBar
        :search="stockSearchQuery"
        search-placeholder="Rechercher référence, désignation..."
        :filters="stockFilterChips"
        :show-reset="Boolean(stockSearchQuery || stockSelectedCategory !== 'ALL' || filterLowStockOnly)"
        @update:search="stockSearchQuery = $event"
        @select-chip="toggleStockChip"
        @reset="resetStockFilters"
      >
        <template #actions>
          <Select
            v-model="stockSelectedCategory"
            size="dense"
            variant="filled"
            :options="stockCategoryOptions"
            class="compact-select"
          />
        </template>
      </FilterBar>

      <DataTable
        :columns="stockColumns"
        :data="filteredStockItems"
        empty-title="Aucun article correspondant"
        empty-message="Ajustez la recherche ou la catégorie sélectionnée."
      >
        <template #cell-reference="{ row }">
          <span class="font-mono strong-text">{{ row.reference }}</span>
        </template>
        <template #cell-category="{ row }">
          <Badge tone="neutral">{{ row.category }}</Badge>
        </template>
        <template #cell-physicalQuantity="{ row }">
          <span class="tabular-num">{{ row.physicalQuantity }} {{ row.unit }}</span>
        </template>
        <template #cell-availableQuantity="{ row }">
          <span class="tabular-num strong-text">{{ row.availableQuantity }}</span>
        </template>
        <template #cell-purchasePrice="{ row }">
          <Money :amount="row.purchasePrice" />
        </template>
        <template #cell-salePrice="{ row }">
          <Money :amount="row.salePrice" />
        </template>
        <template #cell-costValue="{ row }">
          <span class="strong-text"><Money :amount="row.costValue" /></span>
        </template>
        <template #cell-status="{ row }">
          <StatusPill :status="row.isLowStock ? 'LOW_STOCK' : 'IN_STOCK'" size="dense" />
        </template>
      </DataTable>
    </div>

    <!-- ============================================================== -->
    <!-- TAB 4: AGING RECEIVABLES (BALANCE ÂGÉE)                        -->
    <!-- ============================================================== -->
    <div v-else-if="currentTab === 'receivables' && reportStore.receivables" class="tab-content">
      <section class="kpi-grid">
        <StatCard
          label="Total créances clients"
          :amount="reportStore.receivables.summary.totalDebt"
          :tone="Number(reportStore.receivables.summary.totalDebt) > 0 ? 'warning' : 'neutral'"
          :meta="`${reportStore.receivables.summary.debtorCount} client(s) débiteur(s)`"
        />
        <StatCard
          label="Total plafonds autorisés"
          :amount="reportStore.receivables.summary.totalCreditLimit"
          meta="Plafond global consenti"
        />
        <StatCard
          label="Taux d'utilisation global"
          :value="`${reportStore.receivables.summary.globalUtilizationRate} %`"
          meta="Ratio encours / crédit total"
        />
        <StatCard
          label="Créances à risque (+60j)"
          :amount="reportStore.receivables.summary.buckets.days61to90 + reportStore.receivables.summary.buckets.over90Days"
          :tone="(reportStore.receivables.summary.buckets.days61to90 + reportStore.receivables.summary.buckets.over90Days) > 0 ? 'danger' : 'neutral'"
          meta="Retards importants et contentieux"
        />
      </section>

      <!-- Aging Buckets Row -->
      <section class="kpi-grid">
        <StatCard
          label="0 à 30 jours (normal)"
          :amount="reportStore.receivables.summary.buckets.current0to30"
          :meta="`${getBucketPercent(reportStore.receivables.summary.buckets.current0to30)} % de l'encours`"
        />
        <StatCard
          label="31 à 60 jours (retard léger)"
          :amount="reportStore.receivables.summary.buckets.days31to60"
          :tone="reportStore.receivables.summary.buckets.days31to60 > 0 ? 'warning' : 'neutral'"
          :meta="`${getBucketPercent(reportStore.receivables.summary.buckets.days31to60)} % de l'encours`"
        />
        <StatCard
          label="61 à 90 jours (retard important)"
          :amount="reportStore.receivables.summary.buckets.days61to90"
          :tone="reportStore.receivables.summary.buckets.days61to90 > 0 ? 'warning' : 'neutral'"
          :meta="`${getBucketPercent(reportStore.receivables.summary.buckets.days61to90)} % de l'encours`"
        />
        <StatCard
          label="+ 90 jours (contentieux)"
          :amount="reportStore.receivables.summary.buckets.over90Days"
          :tone="reportStore.receivables.summary.buckets.over90Days > 0 ? 'danger' : 'neutral'"
          :meta="`${getBucketPercent(reportStore.receivables.summary.buckets.over90Days)} % de l'encours`"
        />
      </section>

      <FilterBar
        :search="debtorSearchQuery"
        search-placeholder="Rechercher code client, entreprise, téléphone..."
        :filters="riskChips"
        :show-reset="Boolean(debtorSearchQuery || selectedRiskFilter !== 'ALL')"
        @update:search="debtorSearchQuery = $event"
        @select-chip="selectedRiskFilter = $event"
        @reset="resetDebtorFilters"
      />

      <DataTable
        :columns="receivablesColumns"
        :data="filteredDebtors"
        empty-title="Aucun client débiteur"
        empty-message="Aucune créance en cours ne correspond à vos filtres."
      >
        <template #cell-code="{ row }">
          <router-link :to="`/admin/clients/${row.id}/ledger`" class="table-link font-mono">
            {{ row.code || `CLT-${row.id}` }}
          </router-link>
        </template>
        <template #cell-name="{ row }">
          <div class="stack-cell">
            <span class="strong-text"><bdi dir="auto">{{ row.name }}</bdi></span>
            <span class="muted-xs">{{ row.phone || 'Sans contact' }}</span>
          </div>
        </template>
        <template #cell-wilaya="{ row }">
          <span>{{ row.wilaya || 'Non renseigné' }}</span>
        </template>
        <template #cell-creditLimit="{ row }">
          <Money :amount="row.creditLimit" />
        </template>
        <template #cell-currentBalance="{ row }">
          <span class="strong-text"><Money :amount="row.currentBalance" /></span>
        </template>
        <template #cell-b0="{ row }">
          <Money v-if="row.aging.current0to30 > 0" :amount="row.aging.current0to30" />
          <span v-else class="text-muted">—</span>
        </template>
        <template #cell-b31="{ row }">
          <Money v-if="row.aging.days31to60 > 0" :amount="row.aging.days31to60" />
          <span v-else class="text-muted">—</span>
        </template>
        <template #cell-b61="{ row }">
          <Money v-if="row.aging.days61to90 > 0" :amount="row.aging.days61to90" />
          <span v-else class="text-muted">—</span>
        </template>
        <template #cell-b90="{ row }">
          <Money v-if="row.aging.over90Days > 0" :amount="row.aging.over90Days" />
          <span v-else class="text-muted">—</span>
        </template>
        <template #cell-riskLevel="{ row }">
          <StatusPill
            :status="row.riskLevel"
            :tone="row.riskLevel === 'HIGH' ? 'danger' : row.riskLevel === 'MEDIUM' ? 'warning' : 'success'"
            :label="row.riskLevel === 'HIGH' ? 'Critique' : row.riskLevel === 'MEDIUM' ? 'Surveillance' : 'Normal'"
          />
        </template>
      </DataTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useReportStore } from '../../stores/report.store';
import { formatMoney } from '../../lib/format';
import {
  PageHeader,
  StatCard,
  Card,
  FilterBar,
  DataTable,
  Button,
  Badge,
  StatusPill,
  Money,
  DateTime,
  FormField,
  Input,
  Select,
  EmptyState,
  Skeleton,
  Icon,
  type TableColumn,
  type FilterChip,
} from '../../components/ui';

const router = useRouter();
const reportStore = useReportStore();

const currentTab = ref<'kpis' | 'pnl' | 'stock' | 'receivables'>('kpis');

const currentYear = new Date().getFullYear();
const pnlFromDate = ref(`${currentYear}-01-01`);
const pnlToDate = ref(`${currentYear}-12-31`);

const stockSelectedCategory = ref('ALL');
const stockSearchQuery = ref('');
const filterLowStockOnly = ref(false);

const debtorSearchQuery = ref('');
const selectedRiskFilter = ref('ALL');

const recentOrdersColumns: TableColumn[] = [
  { key: 'order_number', label: 'N° commande', role: 'id' },
  { key: 'client_name', label: 'Client', role: 'text' },
  { key: 'created_at', label: 'Date / heure', role: 'id' },
  { key: 'total_ttc', label: 'Montant TTC', role: 'numeric' },
  { key: 'status', label: 'Statut', role: 'status' },
];

const pnlColumns: TableColumn[] = [
  { key: 'label', label: 'Poste comptable', role: 'text' },
  { key: 'amount', label: 'Montant', role: 'numeric' },
  { key: 'ratio', label: '% CA net', role: 'numeric' },
  { key: 'note', label: 'Détails & justifications', role: 'text' },
];

const stockColumns: TableColumn[] = [
  { key: 'reference', label: 'Référence', role: 'id' },
  { key: 'name', label: 'Désignation', role: 'text' },
  { key: 'category', label: 'Catégorie', role: 'status' },
  { key: 'physicalQuantity', label: 'Physique', role: 'numeric' },
  { key: 'availableQuantity', label: 'Disponible', role: 'numeric' },
  { key: 'purchasePrice', label: 'Prix achat HT', role: 'numeric' },
  { key: 'salePrice', label: 'Prix vente HT', role: 'numeric' },
  { key: 'costValue', label: 'Valorisation coût', role: 'numeric' },
  { key: 'status', label: 'État', role: 'status' },
];

const receivablesColumns: TableColumn[] = [
  { key: 'code', label: 'Code client', role: 'id' },
  { key: 'name', label: 'Client', role: 'text' },
  { key: 'wilaya', label: 'Wilaya', role: 'text' },
  { key: 'creditLimit', label: 'Plafond', role: 'numeric' },
  { key: 'currentBalance', label: 'Solde dû', role: 'numeric' },
  { key: 'b0', label: '0 - 30 j', role: 'numeric' },
  { key: 'b31', label: '31 - 60 j', role: 'numeric' },
  { key: 'b61', label: '61 - 90 j', role: 'numeric' },
  { key: 'b90', label: '+ 90 j', role: 'numeric' },
  { key: 'riskLevel', label: 'Risque', role: 'status' },
];

const stockCategoryOptions = computed(() => [
  { value: 'ALL', label: 'Toutes les catégories' },
  ...(reportStore.stockValuation?.categories || []).map((cat) => ({
    value: cat.name,
    label: `${cat.name} (${cat.skus})`,
  })),
]);

const stockFilterChips = computed<FilterChip[]>(() => [
  { id: 'ALL', label: 'Tous les articles', active: !filterLowStockOnly.value },
  {
    id: 'LOW',
    label: 'Ruptures / alertes',
    count: reportStore.stockValuation?.summary.lowStockCount || 0,
    active: filterLowStockOnly.value,
  },
]);

const riskChips = computed<FilterChip[]>(() => [
  { id: 'ALL', label: 'Tous', active: selectedRiskFilter.value === 'ALL' },
  { id: 'HIGH', label: 'Critique (+90j)', active: selectedRiskFilter.value === 'HIGH' },
  { id: 'MEDIUM', label: 'Surveillance (61-90j)', active: selectedRiskFilter.value === 'MEDIUM' },
  { id: 'NORMAL', label: 'Normal', active: selectedRiskFilter.value === 'NORMAL' },
]);

const pnlRows = computed(() => {
  const s = reportStore.incomeStatement;
  if (!s) return [];
  const netRev = s.revenue.netRevenueHT || 0;
  const pct = (val: number) => (netRev > 0 ? `${((val / netRev) * 100).toFixed(1)} %` : '0,0 %');

  const rows: Array<{
    id: string;
    label: string;
    amount: number | null;
    ratio: string;
    note: string;
    isHeader?: boolean;
    isSubtotal?: boolean;
    isIndent?: boolean;
    isFinal?: boolean;
  }> = [
    {
      id: 'rev-gross',
      label: 'Ventes brutes de marchandises (HT)',
      amount: s.revenue.grossRevenueHT,
      ratio: '100,0 %',
      note: `${s.revenue.ordersCount} commandes livrées`,
      isIndent: true,
    },
  ];

  if (s.revenue.creditNotes > 0) {
    rows.push({
      id: 'rev-cn',
      label: 'Moins : retours marchandise & avoirs',
      amount: -s.revenue.creditNotes,
      ratio: '—',
      note: s.revenue.returnsCount
        ? `${s.revenue.returnsCount} retour(s) client et notes de crédit`
        : 'Notes de crédit accordées aux clients',
      isIndent: true,
    });
  }

  rows.push(
    {
      id: 'rev-net',
      label: 'Chiffre d’affaires net (HT)',
      amount: s.revenue.netRevenueHT,
      ratio: '100,0 %',
      note: 'Base de calcul de la rentabilité commerciale',
      isSubtotal: true,
    },
    {
      id: 'cogs',
      label: 'Coût d’achat net des marchandises vendues (COGS)',
      amount: -s.cogs.total,
      ratio: pct(s.cogs.total),
      note:
        Number(s.cogs.returnedStockCogs) > 0
          ? `Coût brut diminué de ${formatMoney(s.cogs.returnedStockCogs || 0)} (retours remis en stock)`
          : 'Coût d’achat fournisseur des articles vendus',
      isIndent: true,
    },
    {
      id: 'gross-margin',
      label: 'Marge brute commerciale',
      amount: s.grossMargin.amount,
      ratio: `${s.grossMargin.percentage} %`,
      note: 'Marge dégagée sur la revente du matériel',
      isSubtotal: true,
    }
  );

  for (const cat of s.overheadExpenses.categories) {
    rows.push({
      id: `exp-${cat.category}`,
      label: `Charges : ${getCategoryLabel(cat.category)}`,
      amount: -cat.amount,
      ratio: pct(cat.amount),
      note: `${cat.count} opération(s) enregistrée(s)`,
      isIndent: true,
    });
  }

  rows.push(
    {
      id: 'exp-total',
      label: 'Total frais généraux d’exploitation',
      amount: -s.overheadExpenses.total,
      ratio: pct(s.overheadExpenses.total),
      note: 'Ensemble des dépenses de fonctionnement magasin',
      isSubtotal: true,
    },
    {
      id: 'pay-base',
      label: 'Salaires contractuels de base',
      amount: -s.payroll.baseSalaries,
      ratio: pct(s.payroll.baseSalaries),
      note: 'Rémunération de base des collaborateurs',
      isIndent: true,
    }
  );

  if (s.payroll.bonus1Eid > 0) {
    rows.push({
      id: 'pay-b1',
      label: 'Primes de fête / Aïd',
      amount: -s.payroll.bonus1Eid,
      ratio: '—',
      note: 'Gratifications de l’Aïd',
      isIndent: true,
    });
  }
  if (s.payroll.bonus2Performance > 0) {
    rows.push({
      id: 'pay-b2',
      label: 'Primes de rendement & assiduité',
      amount: -s.payroll.bonus2Performance,
      ratio: '—',
      note: 'Incitations commerciales & logistiques',
      isIndent: true,
    });
  }
  if (s.payroll.deductions > 0) {
    rows.push({
      id: 'pay-ded',
      label: 'Retenues & avances sur salaires',
      amount: s.payroll.deductions,
      ratio: '—',
      note: 'Remboursement d’avances perçues',
      isIndent: true,
    });
  }

  rows.push(
    {
      id: 'pay-total',
      label: 'Masse salariale nette totale',
      amount: -s.payroll.total,
      ratio: pct(s.payroll.total),
      note: `${s.payroll.payslipsCount} bulletin(s) émis`,
      isSubtotal: true,
    },
    {
      id: 'net-result',
      label: 'Résultat net d’exploitation',
      amount: s.netProfit.amount,
      ratio: `${s.netProfit.percentage} %`,
      note: s.netProfit.status === 'PROFIT' ? 'Bénéfice d’exploitation réalisé' : 'Déficit comptable',
      isSubtotal: true,
      isFinal: true,
    }
  );

  return rows;
});

onMounted(() => {
  reportStore.fetchDashboardKpis();
});

async function switchTab(tab: 'kpis' | 'pnl' | 'stock' | 'receivables') {
  currentTab.value = tab;
  if (tab === 'kpis' && !reportStore.dashboardKpis) {
    await reportStore.fetchDashboardKpis();
  } else if (tab === 'pnl' && !reportStore.incomeStatement) {
    await reportStore.fetchIncomeStatement(pnlFromDate.value, pnlToDate.value);
  } else if (tab === 'stock' && !reportStore.stockValuation) {
    await reportStore.fetchStockValuation();
  } else if (tab === 'receivables' && !reportStore.receivables) {
    await reportStore.fetchAgingReceivables();
  }
}

async function reloadCurrentTab() {
  if (currentTab.value === 'kpis') await reportStore.fetchDashboardKpis();
  else if (currentTab.value === 'pnl') await reportStore.fetchIncomeStatement(pnlFromDate.value, pnlToDate.value);
  else if (currentTab.value === 'stock') await reportStore.fetchStockValuation();
  else if (currentTab.value === 'receivables') await reportStore.fetchAgingReceivables();
}

async function openLowStockTab() {
  filterLowStockOnly.value = true;
  await switchTab('stock');
}

function toggleStockChip(id: string) {
  filterLowStockOnly.value = id === 'LOW';
}

function resetStockFilters() {
  stockSearchQuery.value = '';
  stockSelectedCategory.value = 'ALL';
  filterLowStockOnly.value = false;
}

function resetDebtorFilters() {
  debtorSearchQuery.value = '';
  selectedRiskFilter.value = 'ALL';
}

async function applyPnlFilter() {
  await reportStore.fetchIncomeStatement(pnlFromDate.value, pnlToDate.value);
}

function setPresetPeriod(preset: 'this-year' | 'this-month' | 'last-month') {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  if (preset === 'this-year') {
    pnlFromDate.value = `${year}-01-01`;
    pnlToDate.value = `${year}-12-31`;
  } else if (preset === 'this-month') {
    pnlFromDate.value = new Date(year, month, 1).toISOString().substring(0, 10);
    pnlToDate.value = new Date(year, month + 1, 0).toISOString().substring(0, 10);
  } else {
    pnlFromDate.value = new Date(year, month - 1, 1).toISOString().substring(0, 10);
    pnlToDate.value = new Date(year, month, 0).toISOString().substring(0, 10);
  }

  applyPnlFilter();
}

const filteredStockItems = computed(() => {
  if (!reportStore.stockValuation) return [];
  return reportStore.stockValuation.items.filter((item) => {
    if (stockSelectedCategory.value !== 'ALL' && item.category !== stockSelectedCategory.value) {
      return false;
    }
    if (filterLowStockOnly.value && !item.isLowStock) {
      return false;
    }
    if (stockSearchQuery.value.trim()) {
      const q = stockSearchQuery.value.toLowerCase();
      const match =
        item.name.toLowerCase().includes(q) ||
        item.reference.toLowerCase().includes(q) ||
        (item.barcode && item.barcode.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });
});

const filteredDebtors = computed(() => {
  if (!reportStore.receivables) return [];
  return reportStore.receivables.clients.filter((c) => {
    if (selectedRiskFilter.value !== 'ALL' && c.riskLevel !== selectedRiskFilter.value) {
      return false;
    }
    if (debtorSearchQuery.value.trim()) {
      const q = debtorSearchQuery.value.toLowerCase();
      const match =
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q)) ||
        (c.wilaya && c.wilaya.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });
});

function getBucketPercent(amt: number) {
  if (!reportStore.receivables || reportStore.receivables.summary.totalDebt === 0) return 0;
  return Math.round((amt / reportStore.receivables.summary.totalDebt) * 100);
}

function getCategoryLabel(cat: string) {
  const map: Record<string, string> = {
    RENT: 'Loyer commercial',
    ELECTRICITY: 'Électricité (Sonelgaz)',
    WATER: 'Eau (ADE / Seaal)',
    FUEL: 'Carburant véhicules & livraisons',
    MAINTENANCE: 'Maintenance & réparations',
    TRANSPORTATION: 'Transport & déplacements',
    SUPPLIES: 'Fournitures bureau & magasin',
    OTHER: 'Autres charges',
  };
  return map[cat] || cat;
}
</script>

<style scoped>
.reports-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.tabs-bar {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  border-bottom: 1px solid var(--color-line);
  overflow-x: auto;
  scrollbar-width: none;
}

.tabs-bar::-webkit-scrollbar {
  display: none;
}

.tab-item {
  border-radius: 0;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.tab-item.is-active {
  color: var(--color-ink);
  border-bottom-color: var(--color-ink);
  font-weight: 600;
}

.skeleton-stack,
.tab-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-4);
}

.alerts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.attention-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.attention-icon {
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

.attention-icon.is-alert {
  background-color: var(--color-warning-tint);
  color: var(--color-warning-text);
}

.attention-copy {
  flex: 1;
  min-width: 0;
}

.attention-title {
  display: block;
  font-size: var(--font-size-base);
  font-weight: 600;
  color: var(--color-ink);
}

.attention-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  margin: 2px 0 0;
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.section-title {
  font-size: var(--font-size-md);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0;
}

.pnl-filter-bar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.date-range-fields {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.filter-btn-align {
  padding-bottom: 1px;
}

.preset-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.compact-select {
  min-width: 210px;
}

.stack-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.strong-text {
  font-weight: 600;
  color: var(--color-ink);
}

.indent-text {
  padding-inline-start: var(--space-3);
}

.muted-xs {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.muted-sm {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.tabular-num {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.table-link {
  color: var(--color-ink);
  font-weight: 600;
  text-decoration: underline;
}

@media (max-width: 900px) {
  .alerts-grid {
    grid-template-columns: 1fr;
  }
}
</style>
