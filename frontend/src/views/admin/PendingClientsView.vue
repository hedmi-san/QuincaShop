<template>
  <div class="clients-directory-view">
    <PageHeader
      title="Clients & comptes"
      subtitle="Répertoire unifié des clients en ligne et au comptoir (entreprises B2B et particuliers), soldes et agréments."
    >
      <template #actions>
        <Button variant="secondary" size="dense" icon="refresh-cw" @click="fetchClients">
          Actualiser
        </Button>
        <Button variant="primary" size="dense" icon="plus" @click="showCreateModal = true">
          Nouveau client
        </Button>
      </template>
    </PageHeader>

    <div class="directory-filters">
      <FilterBar
        :search="searchQuery"
        search-placeholder="Rechercher nom, société, code, téléphone, wilaya..."
        :filters="filterChips"
        :show-reset="Boolean(searchQuery || activeSegment !== 'ALL' || clientTypeFilter !== 'ALL')"
        @update:search="onSearchUpdate"
        @select-chip="setSegment"
        @reset="resetFilters"
      />
      <div class="type-filter-wrap">
        <Select
          v-model="clientTypeFilter"
          size="dense"
          variant="filled"
          :options="clientTypeOptions"
          @change="fetchClients"
        />
      </div>
    </div>

    <!-- Inline feedback notice -->
    <div v-if="feedbackMsg" class="feedback-banner" :class="`tone-${feedbackType}`">
      <div class="feedback-content">
        <Icon :name="feedbackType === 'success' ? 'check-circle' : 'alert-circle'" :size="16" />
        <span>{{ feedbackMsg }}</span>
      </div>
      <Button
        variant="ghost"
        size="dense"
        icon="x"
        icon-only
        aria-label="Fermer le message"
        @click="feedbackMsg = ''"
      />
    </div>

    <DataTable
      :columns="columns"
      :data="clients"
      :loading="loading"
      row-clickable
      empty-title="Aucun client trouvé"
      empty-message="Aucun client ne correspond aux filtres sélectionnés. Vous pouvez créer un client comptoir ou réinitialiser les filtres."
      empty-action-label="Nouveau client"
      @row-click="openReviewDrawer"
      @empty-action="showCreateModal = true"
    >
      <template #cell-name="{ row }">
        <div class="company-cell">
          <div class="company-title-row">
            <span class="company-name"><bdi dir="auto">{{ row.name }}</bdi></span>
            <Badge v-if="row.is_default" tone="neutral">Comptoir anonyme</Badge>
            <Badge v-else-if="row.client_type === 'INDIVIDUAL'" tone="neutral">Particulier</Badge>
            <Badge v-else tone="brand">B2B</Badge>
          </div>
          <div class="company-meta-row">
            <span v-if="row.code" class="code-tag font-mono">{{ row.code }}</span>
            <span v-else class="text-muted-xs">Code non attribué</span>
            <span class="meta-dot">•</span>
            <span v-if="row.is_default" class="text-muted-xs">Passager</span>
            <span v-else-if="row.user_id && row.user_must_change_password && !row.last_login_at" class="channel-tag is-pending">
              Activation en attente
            </span>
            <span v-else-if="row.user_id" class="channel-tag is-online">
              Portail actif
            </span>
            <span v-else class="channel-tag is-offline">
              Comptoir uniquement
            </span>
          </div>
        </div>
      </template>

      <template #cell-contact="{ row }">
        <div class="contact-cell">
          <span class="contact-name">{{ row.contact_person || row.user_full_name || 'Non renseigné' }}</span>
          <span class="contact-sub">
            <Phone v-if="row.phone" :value="row.phone" />
            <span v-else>Non renseigné</span>
          </span>
        </div>
      </template>

      <template #cell-wilaya="{ row }">
        <span>{{ row.wilaya || 'Non renseigné' }}</span>
      </template>

      <template #cell-balance="{ row }">
        <div class="balance-cell">
          <template v-if="Number(row.current_balance) < 0">
            <span class="avoir-label">Avoir : <Money :amount="Math.abs(Number(row.current_balance))" /></span>
          </template>
          <template v-else>
            <span :class="{ 'debt-strong': Number(row.current_balance) > 0 }">
              <Money :amount="row.current_balance || 0" />
            </span>
          </template>
          <span class="credit-sub">
            Plafond : <Money :amount="row.credit_limit || 0" />
          </span>
        </div>
      </template>

      <template #cell-status="{ row }">
        <StatusPill :status="row.status" />
      </template>

      <template #cell-actions="{ row }">
        <div class="row-actions" @click.stop>
          <template v-if="authStore.isAdmin && (row.status === 'PENDING' || row.status === 'REJECTED')">
            <Button
              variant="primary"
              size="dense"
              icon="check"
              @click="openApproveModal(row)"
            >
              Valider
            </Button>
          </template>

          <Button
            v-else-if="row.status === 'ACTIVE' && !row.is_default"
            variant="secondary"
            size="dense"
            icon="banknote"
            @click="openQuickPaymentModal(row)"
          >
            Versement
          </Button>

          <Button
            v-if="authStore.isAdmin && row.status === 'PENDING'"
            variant="ghost"
            size="dense"
            icon="x"
            icon-only
            aria-label="Rejeter le dossier"
            title="Rejeter le dossier"
            @click="openReasonModal(row, 'REJECT')"
          />

          <Button
            v-if="authStore.isAdmin && row.status === 'ACTIVE' && !row.is_default"
            variant="ghost"
            size="dense"
            icon="pause-circle"
            icon-only
            aria-label="Suspendre le compte"
            title="Suspendre le compte"
            @click="openReasonModal(row, 'SUSPEND')"
          />

          <Button
            v-if="authStore.isAdmin && row.status === 'SUSPENDED'"
            variant="secondary"
            size="dense"
            icon="play-circle"
            @click="handleReactivate(row)"
          >
            Réactiver
          </Button>

          <Button
            variant="ghost"
            size="dense"
            icon="book-open"
            icon-only
            aria-label="Grand livre client"
            title="Grand livre client"
            @click="router.push(`/admin/clients/${row.id}/ledger`)"
          />

          <Button
            variant="secondary"
            size="dense"
            icon="eye"
            icon-only
            aria-label="Ouvrir la fiche client"
            title="Ouvrir la fiche client"
            @click="goToDetail(row.id)"
          />
        </div>
      </template>
    </DataTable>

    <!-- Create Offline Client Modal (shared primitive) -->
    <ClientFormModal
      :open="showCreateModal"
      mode="create"
      @close="showCreateModal = false"
      @saved="onClientCreated"
    />

    <!-- Quick Versement Modal -->
    <Modal
      :open="Boolean(paymentClient)"
      :title="`Encaisser un versement — ${paymentClient?.name || ''}`"
      max-width="sm"
      @close="paymentClient = null"
    >
      <form v-if="paymentClient" id="quick-payment-form" class="modal-form" @submit.prevent="submitQuickPayment">
        <div class="quick-bal-summary">
          <span class="text-muted-xs">Solde actuel :</span>
          <strong v-if="Number(paymentClient.current_balance) < 0" class="avoir-label">
            Avoir <Money :amount="Math.abs(Number(paymentClient.current_balance))" />
          </strong>
          <strong v-else>
            <Money :amount="paymentClient.current_balance || 0" />
          </strong>
        </div>

        <FormField label="Montant encaissé (DA)" required>
          <Input
            v-model="quickPaymentForm.amount"
            type="number"
            min="1"
            step="0.01"
            required
            placeholder="Ex : 25000"
          />
        </FormField>

        <FormField label="Mode de règlement" required>
          <Select v-model="quickPaymentForm.method" :options="paymentMethodOptions" />
        </FormField>

        <FormField label="Référence / N° chèque ou bordereau">
          <Input v-model="quickPaymentForm.reference" placeholder="Optionnel" />
        </FormField>

        <div v-if="quickPaymentError" class="form-error-banner">
          <Icon name="alert-circle" :size="16" />
          <span>{{ quickPaymentError }}</span>
        </div>
      </form>

      <template #footer>
        <Button variant="secondary" @click="paymentClient = null">Annuler</Button>
        <Button
          type="submit"
          form="quick-payment-form"
          variant="primary"
          icon="check"
          :loading="submitting"
          :disabled="!Number(quickPaymentForm.amount)"
        >
          Enregistrer le versement
        </Button>
      </template>
    </Modal>

    <!-- Review Client Modal (with Duplicate Offline Matching & Link Flow for PENDING signups) -->
    <Modal
      :open="Boolean(reviewClient)"
      :title="reviewClient?.name || 'Dossier client'"
      max-width="lg"
      @close="reviewClient = null"
    >
      <div v-if="reviewClient" class="review-content">
        <div class="review-status-bar">
          <StatusPill :status="reviewClient.status" />
          <Badge v-if="reviewClient.code" tone="neutral">{{ reviewClient.code }}</Badge>
          <Badge tone="neutral">
            {{ reviewClient.client_type === 'INDIVIDUAL' ? 'Particulier' : 'Entreprise B2B' }}
          </Badge>
          <Button
            variant="ghost"
            size="dense"
            icon="external-link"
            @click="goToDetail(reviewClient.id)"
          >
            Ouvrir la fiche complète
          </Button>
        </div>

        <!-- Duplicate Detection & Link Existing Offline Client (PENDING online registrations) -->
        <Card
          v-if="authStore.isAdmin && reviewClient.status === 'PENDING' && reviewClient.user_id"
          title="Lier à une fiche client existante (éviter les doublons)"
        >
          <div class="link-existing-box">
            <p class="modal-lead">
              Si ce client achetait déjà au magasin avant de s’inscrire en ligne, reliez son compte à sa fiche comptoir existante pour conserver son solde et son historique.
            </p>

            <div v-if="loadingMatches" class="text-muted-xs">Recherche de fiches comptoir similaires...</div>

            <div v-else-if="potentialMatches.length > 0" class="matches-list">
              <div v-for="cand in potentialMatches" :key="cand.id" class="match-row">
                <div class="match-info">
                  <div class="match-title">
                    <strong><bdi dir="auto">{{ cand.name }}</bdi></strong>
                    <Badge tone="neutral">{{ cand.code }}</Badge>
                    <Badge v-for="reason in cand.matchReasons" :key="reason" tone="accent">
                      {{ reason }}
                    </Badge>
                  </div>
                  <div class="text-muted-xs">
                    Tél : {{ cand.phone || 'Non renseigné' }} • Solde :
                    <Money :amount="cand.current_balance || 0" />
                    • Plafond :
                    <Money :amount="cand.credit_limit || 0" />
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="dense"
                  icon="link"
                  :loading="linkingTargetId === cand.id"
                  @click="handleLinkToExisting(reviewClient, cand.id)"
                >
                  Lier à cette fiche
                </Button>
              </div>
            </div>

            <div v-else class="text-muted-xs">
              Aucune correspondance automatique détectée par téléphone, email, NIF, RC ou nom.
            </div>

            <!-- Manual fallback picker for any offline client -->
            <div v-if="offlineClientOptions.length > 1" class="manual-link-row">
              <Select
                v-model="manualLinkTargetId"
                size="dense"
                :options="offlineClientOptions"
              />
              <Button
                variant="secondary"
                size="dense"
                icon="link"
                :disabled="!manualLinkTargetId"
                :loading="Boolean(linkingTargetId && linkingTargetId === Number(manualLinkTargetId))"
                @click="handleLinkToExisting(reviewClient, Number(manualLinkTargetId))"
              >
                Lier manuellement
              </Button>
            </div>
          </div>
        </Card>

        <Card title="Identité commerciale & fiscale">
          <KeyValueList :items="reviewKvItems" :columns="2" />
        </Card>

        <Card :title="`Documents justificatifs (${reviewClient.documents?.length || 0})`">
          <div v-if="reviewClient.documents && reviewClient.documents.length > 0" class="docs-list">
            <div v-for="doc in reviewClient.documents" :key="doc.id" class="doc-item-row">
              <div class="doc-item-meta">
                <Badge tone="neutral">{{ doc.doc_type }}</Badge>
                <span class="doc-date">
                  Téléversé le <DateTime :value="doc.uploaded_at" />
                </span>
              </div>
              <a :href="doc.file_url" target="_blank" rel="noopener" class="doc-open-link">
                <Icon name="external-link" :size="14" />
                <span>Ouvrir</span>
              </a>
            </div>
          </div>
          <EmptyState
            v-else
            icon="file-x"
            title="Aucun document téléversé"
            message="Aucun justificatif (RC, NIF ou pièce d'identité) n'est joint à cette fiche."
          />
        </Card>
      </div>

      <template v-if="authStore.isAdmin && reviewClient" #footer>
        <Button variant="secondary" @click="reviewClient = null">Fermer</Button>
        <Button
          v-if="reviewClient.status === 'PENDING'"
          variant="danger"
          icon="x"
          @click="openReasonModal(reviewClient, 'REJECT')"
        >
          Rejeter le dossier
        </Button>
        <Button
          v-if="reviewClient.status === 'PENDING' || reviewClient.status === 'REJECTED'"
          variant="primary"
          icon="check"
          @click="openApproveModal(reviewClient)"
        >
          Valider comme nouveau client
        </Button>
      </template>
    </Modal>

    <!-- Approve Client Modal -->
    <Modal
      :open="Boolean(approvingClient)"
      title="Valider le compte professionnel"
      max-width="sm"
      @close="approvingClient = null"
    >
      <form v-if="approvingClient" id="approve-client-form" class="modal-form" @submit.prevent="confirmApprove">
        <p class="modal-lead">
          Activez l'accès aux tarifs B2B et attribuez le code officiel pour
          <strong>{{ approvingClient.name }}</strong>.
        </p>

        <FormField label="Code client attribué" required>
          <Input v-model="approveForm.code" required placeholder="CLT-0002" />
        </FormField>

        <FormField
          label="Plafond de crédit autorisé (DA)"
          required
          helper="Saisissez 0 DA pour imposer un règlement au comptant uniquement."
        >
          <Input
            v-model="approveForm.creditLimit"
            type="number"
            min="0"
            step="1000"
            required
          />
        </FormField>
      </form>

      <template #footer>
        <Button variant="secondary" @click="approvingClient = null">Annuler</Button>
        <Button
          type="submit"
          form="approve-client-form"
          variant="primary"
          icon="check"
          :loading="submitting"
        >
          Activer le compte
        </Button>
      </template>
    </Modal>

    <!-- Reject / Suspend Confirm Dialog -->
    <ConfirmDialog
      :open="Boolean(reasonModal.client)"
      :title="reasonModal.mode === 'REJECT' ? 'Rejeter la demande d’agrément' : 'Suspendre le compte client'"
      :message="
        reasonModal.mode === 'REJECT'
          ? 'Le motif indiqué sera notifié au demandeur afin qu’il puisse corriger son dossier.'
          : 'Le client ne pourra plus passer de nouvelles commandes tant que son compte reste suspendu.'
      "
      :entity-name="reasonModal.client?.name"
      :confirm-label="reasonModal.mode === 'REJECT' ? 'Confirmer le rejet' : 'Confirmer la suspension'"
      require-reason
      reason-label="Motif explicatif"
      reason-placeholder="Ex : Copie du Registre de Commerce illisible ou numéro NIF manquant..."
      is-destructive
      :loading="submitting"
      @confirm="confirmReasonAction"
      @cancel="reasonModal.client = null"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import api from '../../services/api';
import { useAuthStore } from '../../stores/auth.store';
import ClientFormModal from '../../components/admin/ClientFormModal.vue';
import {
  PageHeader,
  FilterBar,
  DataTable,
  Card,
  KeyValueList,
  EmptyState,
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

const router = useRouter();
const authStore = useAuthStore();

const clients = ref<any[]>([]);
const loading = ref(false);
const activeSegment = ref('ALL');
const clientTypeFilter = ref('ALL');
const searchQuery = ref('');
const counts = reactive({
  all_count: 0,
  pending_count: 0,
  active_count: 0,
  rejected_count: 0,
  suspended_count: 0,
  debtors_count: 0,
  online_count: 0,
  offline_count: 0,
});

const showCreateModal = ref(false);
const reviewClient = ref<any | null>(null);
const loadingMatches = ref(false);
const potentialMatches = ref<any[]>([]);
const allOfflineClients = ref<any[]>([]);
const manualLinkTargetId = ref<string | number>('');
const linkingTargetId = ref<number | null>(null);

const approvingClient = ref<any | null>(null);
const approveForm = reactive({
  code: '',
  creditLimit: 200000 as number | string,
});

const paymentClient = ref<any | null>(null);
const quickPaymentError = ref('');
const quickPaymentForm = reactive({
  amount: '' as string | number,
  method: 'CASH' as 'CASH' | 'CHECK' | 'TRANSFER',
  reference: '',
});

const reasonModal = reactive({
  client: null as any | null,
  mode: 'REJECT' as 'REJECT' | 'SUSPEND',
});

const submitting = ref(false);
const feedbackMsg = ref('');
const feedbackType = ref<'success' | 'error'>('success');
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

const columns: TableColumn[] = [
  { key: 'name', label: 'Client & canal', role: 'text' },
  { key: 'contact', label: 'Contact', role: 'text' },
  { key: 'wilaya', label: 'Wilaya', role: 'text' },
  { key: 'balance', label: 'Solde & plafond', role: 'numeric' },
  { key: 'status', label: 'Statut', role: 'status' },
  { key: 'actions', label: 'Actions', role: 'actions' },
];

const clientTypeOptions = [
  { value: 'ALL', label: 'Tous types' },
  { value: 'B2B', label: 'Entreprises (B2B)' },
  { value: 'INDIVIDUAL', label: 'Particuliers / Artisans' },
];

const paymentMethodOptions = [
  { value: 'CASH', label: 'Espèces' },
  { value: 'CHECK', label: 'Chèque bancaire' },
  { value: 'TRANSFER', label: 'Virement bancaire' },
];

const filterChips = computed<FilterChip[]>(() => [
  { id: 'ALL', label: 'Tous', count: counts.all_count, active: activeSegment.value === 'ALL' },
  { id: 'ACTIVE', label: 'Actifs', count: counts.active_count, active: activeSegment.value === 'ACTIVE' },
  { id: 'PENDING', label: 'En attente', count: counts.pending_count, active: activeSegment.value === 'PENDING' },
  { id: 'DEBTORS', label: 'Débiteurs', count: counts.debtors_count, active: activeSegment.value === 'DEBTORS' },
  { id: 'OFFLINE', label: 'Comptoir', count: counts.offline_count, active: activeSegment.value === 'OFFLINE' },
  { id: 'ONLINE', label: 'En ligne', count: counts.online_count, active: activeSegment.value === 'ONLINE' },
  { id: 'SUSPENDED', label: 'Suspendus', count: counts.suspended_count, active: activeSegment.value === 'SUSPENDED' },
  { id: 'REJECTED', label: 'Rejetés', count: counts.rejected_count, active: activeSegment.value === 'REJECTED' },
]);

const offlineClientOptions = computed(() => [
  { value: '', label: '— Choisir une autre fiche comptoir —' },
  ...allOfflineClients.value.map((c) => ({
    value: c.id,
    label: `[${c.code || '#' + c.id}] ${c.name} (${c.phone || 'Sans tél.'})`,
  })),
]);

const reviewKvItems = computed(() => {
  const c = reviewClient.value;
  if (!c) return [];
  return [
    { label: 'Code client', value: c.code || 'En attente d’attribution', mono: Boolean(c.code) },
    { label: 'Responsable', value: c.contact_person || c.user_full_name || 'Non renseigné' },
    { label: 'Téléphone', value: c.phone || 'Non renseigné', dir: 'ltr' as const },
    { label: 'Email', value: c.email || c.user_email || 'Non renseigné' },
    { label: 'Wilaya', value: c.wilaya || 'Non renseigné' },
    { label: 'Adresse', value: c.address || 'Non renseigné' },
    { label: 'Activité', value: c.activite || 'Non renseigné' },
    { label: 'N° RC', value: c.rc || 'Non renseigné', mono: Boolean(c.rc) },
    { label: 'N° NIF', value: c.nif || 'Non renseigné', mono: Boolean(c.nif) },
    { label: 'N° ART / NIS', value: `${c.art || '—'} / ${c.nis || '—'}`, mono: true },
  ];
});

onMounted(() => {
  fetchClients();
});

async function fetchClients() {
  loading.value = true;
  try {
    const params: Record<string, any> = {
      search: searchQuery.value.trim() || undefined,
      clientType: clientTypeFilter.value !== 'ALL' ? clientTypeFilter.value : undefined,
      pageSize: 100,
    };

    if (['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED'].includes(activeSegment.value)) {
      params.status = activeSegment.value;
    } else if (activeSegment.value === 'DEBTORS') {
      params.debtorsOnly = 'true';
    } else if (activeSegment.value === 'ONLINE' || activeSegment.value === 'OFFLINE') {
      params.channel = activeSegment.value;
    }

    const res = await api.get('/admin/clients', { params });
    clients.value = res.data.data || [];
    if (res.data.meta?.counts) {
      Object.assign(counts, res.data.meta.counts);
    }
  } catch (err) {
    console.error('Failed to fetch clients', err);
  } finally {
    loading.value = false;
  }
}

function setSegment(segment: string) {
  activeSegment.value = segment;
  fetchClients();
}

function onSearchUpdate(val: string) {
  searchQuery.value = val;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    fetchClients();
  }, 300);
}

function resetFilters() {
  searchQuery.value = '';
  activeSegment.value = 'ALL';
  clientTypeFilter.value = 'ALL';
  fetchClients();
}

async function onClientCreated(created: any) {
  showCreateModal.value = false;
  feedbackType.value = 'success';
  feedbackMsg.value = `Client « ${created.name} » (${created.code}) créé avec succès.`;
  await fetchClients();
}

async function openReviewDrawer(client: any) {
  reviewClient.value = client;
  potentialMatches.value = [];
  manualLinkTargetId.value = '';

  if (authStore.isAdmin && client.status === 'PENDING' && client.user_id) {
    loadingMatches.value = true;
    try {
      const [matchRes, offlineRes] = await Promise.all([
        api.get(`/admin/clients/${client.id}/matches`),
        api.get('/admin/clients', { params: { channel: 'OFFLINE', pageSize: 100 } }),
      ]);
      potentialMatches.value = matchRes.data.data || [];
      allOfflineClients.value = (offlineRes.data.data || []).filter((c: any) => !c.is_default);
    } catch {
      potentialMatches.value = [];
    } finally {
      loadingMatches.value = false;
    }
  }
}

async function handleLinkToExisting(pendingClient: any, targetClientId: number) {
  if (!targetClientId) return;
  linkingTargetId.value = targetClientId;
  try {
    const res = await api.post(`/admin/clients/${pendingClient.id}/link-existing`, {
      targetClientId,
      mergeMissingFields: true,
    });
    const linked = res.data.data;
    feedbackType.value = 'success';
    feedbackMsg.value = `Inscription « ${pendingClient.name} » reliée à la fiche existante « ${linked.name} » (${linked.code}).`;
    reviewClient.value = null;
    await fetchClients();
  } catch (err: any) {
    feedbackType.value = 'error';
    feedbackMsg.value = err.response?.data?.error?.message || 'Impossible de lier les deux fiches.';
  } finally {
    linkingTargetId.value = null;
  }
}

function openQuickPaymentModal(client: any) {
  paymentClient.value = client;
  quickPaymentError.value = '';
  quickPaymentForm.amount = Number(client.current_balance) > 0 ? Number(client.current_balance) : '';
  quickPaymentForm.method = 'CASH';
  quickPaymentForm.reference = '';
}

async function submitQuickPayment() {
  if (!paymentClient.value) return;
  const amount = Number(quickPaymentForm.amount);
  if (!amount || amount <= 0) return;
  submitting.value = true;
  quickPaymentError.value = '';
  try {
    const res = await api.post(`/admin/clients/${paymentClient.value.id}/payments`, {
      amount,
      method: quickPaymentForm.method,
      reference: quickPaymentForm.reference.trim() || undefined,
    });
    feedbackType.value = 'success';
    feedbackMsg.value = `Versement ${res.data.data.payment_number} enregistré pour « ${paymentClient.value.name} ».`;
    paymentClient.value = null;
    await fetchClients();
  } catch (err: any) {
    quickPaymentError.value = err.response?.data?.error?.message || 'Impossible d’enregistrer le versement.';
  } finally {
    submitting.value = false;
  }
}

async function openApproveModal(client: any) {
  reviewClient.value = null;
  approvingClient.value = client;
  approveForm.creditLimit = Number(client.credit_limit || 200000);

  if (client.code) {
    approveForm.code = client.code;
  } else {
    try {
      const res = await api.get('/admin/clients/next-code');
      approveForm.code = res.data.data?.nextCode || '';
    } catch {
      approveForm.code = '';
    }
  }
}

async function confirmApprove() {
  if (!approvingClient.value) return;
  submitting.value = true;
  try {
    const res = await api.patch(`/admin/clients/${approvingClient.value.id}/approve`, {
      code: approveForm.code.trim() || undefined,
      creditLimit: Number(approveForm.creditLimit),
    });
    feedbackType.value = 'success';
    feedbackMsg.value = `Le compte « ${approvingClient.value.name} » a été activé avec le code ${res.data.data.code}.`;
    approvingClient.value = null;
    await fetchClients();
  } catch (err: any) {
    feedbackType.value = 'error';
    feedbackMsg.value = err.response?.data?.error?.message || 'Erreur lors de la validation du dossier.';
  } finally {
    submitting.value = false;
  }
}

function openReasonModal(client: any, mode: 'REJECT' | 'SUSPEND') {
  reviewClient.value = null;
  reasonModal.client = client;
  reasonModal.mode = mode;
}

async function confirmReasonAction(reason: string) {
  if (!reasonModal.client || !reason.trim()) return;
  submitting.value = true;
  try {
    const endpoint =
      reasonModal.mode === 'REJECT'
        ? `/admin/clients/${reasonModal.client.id}/reject`
        : `/admin/clients/${reasonModal.client.id}/suspend`;

    await api.patch(endpoint, { reason: reason.trim() });
    feedbackType.value = 'success';
    feedbackMsg.value =
      reasonModal.mode === 'REJECT'
        ? `Dossier « ${reasonModal.client.name} » rejeté.`
        : `Compte « ${reasonModal.client.name} » suspendu.`;
    reasonModal.client = null;
    await fetchClients();
  } catch (err: any) {
    feedbackType.value = 'error';
    feedbackMsg.value = err.response?.data?.error?.message || 'Erreur lors de l’opération.';
  } finally {
    submitting.value = false;
  }
}

async function handleReactivate(client: any) {
  try {
    await api.patch(`/admin/clients/${client.id}/reactivate`);
    feedbackType.value = 'success';
    feedbackMsg.value = `Compte « ${client.name} » réactivé.`;
    await fetchClients();
  } catch {
    feedbackType.value = 'error';
    feedbackMsg.value = 'Erreur lors de la réactivation du compte.';
  }
}

function goToDetail(id: number) {
  reviewClient.value = null;
  router.push(`/admin/clients/${id}`);
}
</script>

<style scoped>
.clients-directory-view {
  display: flex;
  flex-direction: column;
}

.directory-filters {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.directory-filters > :first-child {
  flex: 1;
  min-width: 260px;
}

.type-filter-wrap {
  min-width: 190px;
}

.feedback-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  margin-bottom: var(--space-4);
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.feedback-banner.tone-success {
  background-color: var(--color-success-tint);
  color: var(--color-success-text);
  border: 1px solid var(--color-success-border);
}

.feedback-banner.tone-error {
  background-color: var(--color-danger-tint);
  color: var(--color-danger-text);
  border: 1px solid var(--color-danger-border);
}

.feedback-content {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.company-cell,
.contact-cell,
.balance-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.company-title-row,
.company-meta-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.company-name {
  font-weight: 600;
  color: var(--color-ink);
}

.code-tag,
.text-muted-xs,
.contact-sub,
.credit-sub,
.meta-dot {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.channel-tag {
  font-size: var(--font-size-xs);
  font-weight: 500;
}

.channel-tag.is-online {
  color: var(--color-success-text);
}

.channel-tag.is-pending {
  color: var(--color-warning-text);
}

.channel-tag.is-offline {
  color: var(--color-text-secondary);
}

.contact-name {
  font-weight: 500;
  color: var(--color-ink);
}

.debt-strong {
  font-weight: 600;
  color: var(--color-ink);
}

.avoir-label {
  font-weight: 600;
  color: var(--color-success-text);
}

.row-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1);
}

.review-content,
.link-existing-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.review-status-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.matches-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.match-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-warning-tint);
  border: 1px solid var(--color-warning-border);
  flex-wrap: wrap;
}

.match-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.match-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.manual-link-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.manual-link-row > :first-child {
  flex: 1;
  min-width: 220px;
}

.docs-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.doc-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
}

.doc-item-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.doc-date {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.doc-open-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 500;
  color: var(--color-ink);
  text-decoration: none;
}

.doc-open-link:hover {
  text-decoration: underline;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.modal-lead {
  font-size: var(--font-size-sm);
  color: var(--color-text-secondary);
  margin: 0;
}

.quick-bal-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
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
</style>
