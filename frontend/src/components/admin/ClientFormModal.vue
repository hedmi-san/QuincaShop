<template>
  <Modal
    :open="open"
    :title="mode === 'edit' ? 'Modifier la fiche client' : 'Nouveau client'"
    max-width="md"
    @close="$emit('close')"
  >
    <form id="client-upsert-form" class="client-form" @submit.prevent="handleSubmit">
      <!-- Client Type Toggle -->
      <FormField label="Type de client" required>
        <div class="type-toggle-row" role="group" aria-label="Type de client">
          <Button
            type="button"
            :variant="form.clientType === 'B2B' ? 'primary' : 'secondary'"
            size="dense"
            icon="briefcase"
            class="type-btn"
            @click="form.clientType = 'B2B'"
          >
            Entreprise / Commerçant (B2B)
          </Button>
          <Button
            type="button"
            :variant="form.clientType === 'INDIVIDUAL' ? 'primary' : 'secondary'"
            size="dense"
            icon="user"
            class="type-btn"
            @click="form.clientType = 'INDIVIDUAL'"
          >
            Particulier / Artisan
          </Button>
        </div>
      </FormField>

      <FormField
        :label="form.clientType === 'B2B' ? 'Raison sociale / Nom commercial' : 'Nom et prénom'"
        required
      >
        <Input
          v-model="form.name"
          required
          :placeholder="form.clientType === 'B2B' ? 'Ex : SARL Travaux Publics' : 'Ex : Karim Benali'"
        />
      </FormField>

      <div class="form-row-2">
        <FormField label="Téléphone">
          <Input v-model="form.phone" placeholder="Ex : 0550 12 34 56" />
        </FormField>

        <FormField :label="form.clientType === 'B2B' ? 'Responsable / Contact' : 'Email (optionnel)'">
          <Input
            v-if="form.clientType === 'B2B'"
            v-model="form.contactPerson"
            placeholder="Nom du gérant ou acheteur"
          />
          <Input
            v-else
            v-model="form.email"
            type="email"
            placeholder="client@exemple.dz"
          />
        </FormField>
      </div>

      <div class="form-row-2">
        <FormField v-if="form.clientType === 'B2B'" label="Email (optionnel)">
          <Input v-model="form.email" type="email" placeholder="contact@societe.dz" />
        </FormField>

        <FormField label="Wilaya">
          <Input v-model="form.wilaya" placeholder="Ex : Alger, Sétif, Oran..." />
        </FormField>

        <FormField v-if="form.clientType === 'INDIVIDUAL'" label="Adresse">
          <Input v-model="form.address" placeholder="Quartier, commune..." />
        </FormField>
      </div>

      <FormField v-if="form.clientType === 'B2B'" label="Adresse">
        <Input v-model="form.address" placeholder="Zone industrielle, rue, commune..." />
      </FormField>

      <!-- Fiscal Identifiers (B2B only) -->
      <div v-if="form.clientType === 'B2B'" class="fiscal-section">
        <div class="section-sub-label">Identifiants fiscaux (optionnels)</div>
        <div class="form-row-2">
          <FormField label="Registre de Commerce (RC)">
            <Input v-model="form.rc" placeholder="Ex : 16/00-0123456B21" />
          </FormField>
          <FormField label="NIF">
            <Input v-model="form.nif" placeholder="Ex : 002116012345678" />
          </FormField>
        </div>
        <div class="form-row-2">
          <FormField label="NIS">
            <Input v-model="form.nis" placeholder="Numéro d'identification statistique" />
          </FormField>
          <FormField label="Article d'imposition (ART)">
            <Input v-model="form.art" placeholder="Ex : 16123456789" />
          </FormField>
        </div>
        <FormField label="Activité">
          <Input v-model="form.activite" placeholder="Ex : BTP, Plomberie, Ferronnerie..." />
        </FormField>
      </div>

      <!-- Credit & Opening Balance -->
      <div class="form-row-2">
        <FormField
          label="Plafond de crédit autorisé (DA)"
          helper="0 DA = paiement au comptant uniquement."
        >
          <Input
            v-model="form.creditLimit"
            type="number"
            min="0"
            step="1000"
            placeholder="0"
          />
        </FormField>

        <FormField
          v-if="mode === 'create'"
          label="Solde d'ouverture (DA)"
          helper="Positif = dette antérieure, négatif = avoir en sa faveur."
        >
          <Input
            v-model="form.openingBalance"
            type="number"
            step="100"
            placeholder="0"
          />
        </FormField>
      </div>

      <div v-if="errorMsg" class="form-error-banner">
        <Icon name="alert-circle" :size="16" />
        <span>{{ errorMsg }}</span>
      </div>
    </form>

    <template #footer>
      <Button variant="secondary" @click="$emit('close')">Annuler</Button>
      <Button
        type="submit"
        form="client-upsert-form"
        variant="primary"
        icon="check"
        :loading="submitting"
        :disabled="!form.name.trim()"
      >
        {{ mode === 'edit' ? 'Enregistrer les modifications' : 'Créer le client' }}
      </Button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import api from '../../services/api';
import { Modal, FormField, Input, Button, Icon } from '../ui';

interface Props {
  open: boolean;
  mode?: 'create' | 'edit';
  client?: any | null;
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'create',
  client: null,
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', client: any): void;
}>();

const submitting = ref(false);
const errorMsg = ref('');

const form = reactive({
  clientType: 'B2B' as 'B2B' | 'INDIVIDUAL',
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  wilaya: '',
  address: '',
  rc: '',
  nif: '',
  nis: '',
  art: '',
  activite: '',
  creditLimit: 0 as number | string,
  openingBalance: 0 as number | string,
});

function resetForm() {
  errorMsg.value = '';
  if (props.mode === 'edit' && props.client) {
    form.clientType = props.client.client_type === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'B2B';
    form.name = props.client.name || '';
    form.contactPerson = props.client.contact_person || '';
    form.phone = props.client.phone || '';
    form.email = props.client.email || '';
    form.wilaya = props.client.wilaya || '';
    form.address = props.client.address || '';
    form.rc = props.client.rc || '';
    form.nif = props.client.nif || '';
    form.nis = props.client.nis || '';
    form.art = props.client.art || '';
    form.activite = props.client.activite || '';
    form.creditLimit = Number(props.client.credit_limit || 0);
    form.openingBalance = 0;
  } else {
    form.clientType = 'B2B';
    form.name = '';
    form.contactPerson = '';
    form.phone = '';
    form.email = '';
    form.wilaya = '';
    form.address = '';
    form.rc = '';
    form.nif = '';
    form.nis = '';
    form.art = '';
    form.activite = '';
    form.creditLimit = 0;
    form.openingBalance = 0;
  }
}

watch(
  () => [props.open, props.client, props.mode],
  ([isOpen]) => {
    if (isOpen) resetForm();
  },
  { immediate: true }
);

async function handleSubmit() {
  if (!form.name.trim()) return;
  submitting.value = true;
  errorMsg.value = '';

  try {
    const payload: Record<string, any> = {
      clientType: form.clientType,
      name: form.name.trim(),
      contactPerson: form.clientType === 'B2B' ? form.contactPerson.trim() || undefined : undefined,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      wilaya: form.wilaya.trim() || undefined,
      address: form.address.trim() || undefined,
      rc: form.clientType === 'B2B' ? form.rc.trim() || undefined : undefined,
      nif: form.clientType === 'B2B' ? form.nif.trim() || undefined : undefined,
      nis: form.clientType === 'B2B' ? form.nis.trim() || undefined : undefined,
      art: form.clientType === 'B2B' ? form.art.trim() || undefined : undefined,
      activite: form.clientType === 'B2B' ? form.activite.trim() || undefined : undefined,
      creditLimit: Math.max(0, Number(form.creditLimit || 0)),
    };

    if (props.mode === 'edit' && props.client) {
      // Send empty strings as null so staff can clear optional fields
      const patchPayload = {
        clientType: form.clientType,
        name: form.name.trim(),
        contactPerson: form.clientType === 'B2B' ? form.contactPerson.trim() || null : null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        wilaya: form.wilaya.trim() || null,
        address: form.address.trim() || null,
        rc: form.clientType === 'B2B' ? form.rc.trim() || null : null,
        nif: form.clientType === 'B2B' ? form.nif.trim() || null : null,
        nis: form.clientType === 'B2B' ? form.nis.trim() || null : null,
        art: form.clientType === 'B2B' ? form.art.trim() || null : null,
        activite: form.clientType === 'B2B' ? form.activite.trim() || null : null,
        creditLimit: Math.max(0, Number(form.creditLimit || 0)),
      };
      const res = await api.patch(`/admin/clients/${props.client.id}`, patchPayload);
      emit('saved', res.data.data);
    } else {
      const opening = Number(form.openingBalance || 0);
      if (!isNaN(opening) && opening !== 0) {
        payload.openingBalance = opening;
      }
      const res = await api.post('/admin/clients', payload);
      emit('saved', res.data.data);
    }
  } catch (err: any) {
    errorMsg.value =
      err.response?.data?.error?.message ||
      'Impossible d’enregistrer la fiche client.';
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.client-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.type-toggle-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.type-btn {
  width: 100%;
}

.form-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.fiscal-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background-color: var(--color-subtle);
  border: 1px solid var(--color-line);
}

.section-sub-label {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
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

@media (max-width: 640px) {
  .type-toggle-row,
  .form-row-2 {
    grid-template-columns: 1fr;
  }
}
</style>
