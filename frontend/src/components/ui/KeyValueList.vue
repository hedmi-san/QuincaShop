<template>
  <dl class="ui-key-value-list" :class="[{ 'is-dense': dense }, columns === 2 ? 'cols-2' : '']">
    <div
      v-for="(item, idx) in items"
      :key="item.key || item.label || idx"
      class="kv-item"
    >
      <dt class="kv-key">{{ item.label }}</dt>
      <dd class="kv-value" :class="{ 'font-mono': item.mono }" :dir="item.dir">
        <slot :name="`value-${item.key || idx}`" :value="item.value">
          <span v-if="isEmpty(item.value)" class="unspecified-label">
            Non renseigné
          </span>
          <span v-else>{{ item.value }}</span>
        </slot>
      </dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
export interface KeyValueItem {
  key?: string;
  label: string;
  value?: any;
  mono?: boolean;
  dir?: 'ltr' | 'rtl' | 'auto';
}

interface Props {
  items: KeyValueItem[];
  dense?: boolean;
  columns?: 1 | 2;
}

withDefaults(defineProps<Props>(), {
  dense: false,
  columns: 1,
});

function isEmpty(val: any) {
  return val === null || val === undefined || val === '' || val === '-';
}
</script>

<style scoped>
.ui-key-value-list {
  display: flex;
  flex-direction: column;
  width: 100%;
  margin: 0;
  border-top: 1px solid var(--color-line);
}

.ui-key-value-list.cols-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--space-5);
}

.kv-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--color-line);
  font-size: var(--font-size-base);
}

.is-dense .kv-item {
  padding: var(--space-2) 0;
  font-size: var(--font-size-sm);
}

.kv-key {
  color: var(--color-text-secondary);
  font-weight: 500;
  flex: 1;
}

.kv-value {
  color: var(--color-ink);
  font-weight: 500;
  text-align: right;
  margin: 0;
}

.unspecified-label {
  color: var(--color-text-tertiary);
  font-style: italic;
  font-weight: 400;
}

@media (max-width: 640px) {
  .kv-item {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
  }
  .kv-value {
    text-align: left;
  }
}
</style>

