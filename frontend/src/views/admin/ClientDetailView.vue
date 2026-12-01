<template>
  <div class="client-detail-view">
    <PageHeader
      :title="client?.name || 'Fiche client'"
      :breadcrumbs="[
        { label: 'Clients', to: '/admin/clients/pending' },
        { label: client?.code || 'Détail' }
      ]"
    >
      <template v-if="client" #title-extra>
        <StatusPill :status="client.status" />
      </template>

      <template v-if="client" #actions>
        <Button
          variant="secondary"
          size="dense"
          icon="arrow-left"
          @click="router.push('/admin/clients/pending')"
        >
          Retour
        </Button>
        <Button
          variant="primary"
          size="dense"
          icon="book-open"
          @click="router.push(`/admin/clients/${client.id}/ledger`)"
        >
          Grand livre client
        </Button>
      </template>
    </PageHeader>

    <div v-if="loading" class="skeleton-stack">
      <div class="kpi-row">
        <Skeleton height="92px" />
        <Skeleton height="92px" />
        <Skeleton height="92px" />
      </div>
      <Skeleton height="260px" />
    </div>

    <EmptyState
      v-else-if="!client"
      icon="user-x"
      title="Client introuvable"
      message="Ce dossier client n'existe pas ou n'est plus accessible."
      action-label="Retour à la liste"
      @action="router.push('/admin/clients/pending')"
    />

    <template v-else>
      <!-- ERPNext KPI Row -->
      <section class="kpi-row">
        <StatCard
          label="Solde actuel"
          :amount="client.current_balance"
          :tone="Number(client.current_balance) > 0 ? 'warning' : 'neutral'"
          meta="Encours commercial cumulé"
        />
        <StatCard
          label="Plafond de crédit"
          :amount="client.credit_limit"
          meta="Limite autorisée sur commandes à crédit"
        />
        <StatCard
          label="Code & localisation"
          :value="client.code || 'Non attribué'"
          :meta="`${client.wilaya || 'Wilaya non renseignée'} • ${client.phone || 'Téléphone non renseigné'}`"
        />
      </section>

      <!-- Two-Column Detail Cards -->
      <section class="detail-grid">
        <Card title="Coordonnées légales & fiscales">
          <KeyValueList :items="legalKvItems" />
        </Card>

        <Card :title="`Pièces justificatives (${client.documents?.length || 0})`">
          <div v-if="client.documents && client.documents.length > 0" class="doc-list">
            <div v-for="doc in client.documents" :key="doc.id" class="doc-row">
              <div class="doc-meta">
                <Badge tone="neutral">{{ doc.doc_type }}</Badge>
                <span class="doc-date">
                  Téléversé le <DateTime :value="doc.uploaded_at" />
                </span>
              </div>
              <a :href="doc.file_url" target="_blank" rel="noopener" class="doc-open-link">
                <Icon name="external-link" :size="14" />
                <span>Visualiser</span>
              </a>
            </div>
          </div>
          <EmptyState
            v-else
            icon="file-text"
            title="Aucune pièce justificative"
            message="Aucun scan de registre de commerce, NIF ou carte fiscale n'a été déposé pour ce client."
          />
        </Card>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import api from '../../services/api';
import { formatDate } from '../../lib/format';
import {
  PageHeader,
  StatCard,
  Card,
  KeyValueList,
  StatusPill,
  Badge,
  Button,
  DateTime,
  EmptyState,
  Skeleton,
  Icon,
} from '../../components/ui';

const route = useRoute();
const router = useRouter();
const client = ref<any | null>(null);
const loading = ref(false);

const legalKvItems = computed(() => {
  const c = client.value;
  if (!c) return [];
  const items: Array<{ label: string; value: string; mono?: boolean; dir?: 'ltr' | 'auto' }> = [
    { label: 'Responsable', value: c.contact_person || 'Non renseigné' },
    { label: 'Téléphone', value: c.phone || 'Non renseigné', dir: 'ltr' },
    { label: 'Email du compte', value: c.email || c.user_email || 'Non renseigné' },
    { label: 'Registre du Commerce (RC)', value: c.rc || 'Non renseigné', mono: Boolean(c.rc) },
    { label: 'Identifiant Fiscal (NIF)', value: c.nif || 'Non renseigné', mono: Boolean(c.nif) },
    { label: 'Article d’imposition (ART)', value: c.art || 'Non renseigné', mono: Boolean(c.art) },
    { label: 'Identifiant Statistique (NIS)', value: c.nis || 'Non renseigné', mono: Boolean(c.nis) },
    { label: 'Activité', value: c.activite || 'Non renseigné' },
    { label: 'Adresse', value: c.address || 'Non renseigné' },
  ];
  if (c.approved_by_name) {
    items.push({
      label: 'Approuvé par',
      value: `${c.approved_by_name} (${formatDate(c.approved_at)})`,
    });
  }
  return items;
});

onMounted(async () => {
  loading.value = true;
  try {
    const res = await api.get(`/admin/clients/${route.params.id}`);
    client.value = res.data.data;
  } catch (err) {
    console.error('Failed to load client detail', err);
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.client-detail-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.kpi-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-5);
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.doc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
}

.doc-meta {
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

@media (max-width: 900px) {
  .kpi-row,
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
