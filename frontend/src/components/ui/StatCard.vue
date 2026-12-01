<template>
  <div class="ui-stat-card" :class="[`tone-${tone}`, { 'is-clickable': clickable }]">
    <div class="stat-header">
      <span class="stat-label">{{ label }}</span>
      <slot name="action" />
    </div>

    <div class="stat-value">
      <slot>
        <Money
          v-if="amount !== undefined && amount !== null"
          :amount="amount"
          :highlight-negative="highlightNegative"
        />
        <span v-else class="stat-raw">{{ value }}</span>
      </slot>
    </div>

    <p v-if="meta || $slots.meta" class="stat-meta">
      <slot name="meta">{{ meta }}</slot>
    </p>
  </div>
</template>

<script setup lang="ts">
import Money from './Money.vue';

interface Props {
  label: string;
  value?: string | number;
  amount?: number | string | null;
  meta?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  highlightNegative?: boolean;
  clickable?: boolean;
}

withDefaults(defineProps<Props>(), {
  tone: 'neutral',
  highlightNegative: false,
  clickable: false,
});
</script>

<style scoped>
.ui-stat-card {
  background-color: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-card);
  padding: var(--space-4) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  transition: border-color var(--transition-fast), background-color var(--transition-fast);
  min-width: 0;
}

.ui-stat-card.is-clickable {
  cursor: pointer;
}

.ui-stat-card.is-clickable:hover {
  border-color: var(--color-line-strong);
  background-color: var(--color-subtle);
}

.stat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.stat-label {
  font-family: var(--font-sans);
  font-size: var(--font-size-sm);
  font-weight: 400;
  color: var(--color-text-muted);
  line-height: var(--line-height-normal);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-value {
  font-family: var(--font-sans);
  font-size: var(--font-size-xl);
  font-weight: 600;
  color: var(--color-ink);
  line-height: var(--line-height-tight);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stat-value :deep(.ui-money) {
  font-family: var(--font-sans);
  font-size: inherit;
  font-weight: 600;
}

.tone-success .stat-value {
  color: var(--color-success-text);
}

.tone-warning .stat-value {
  color: var(--color-warning-text);
}

.tone-danger .stat-value {
  color: var(--color-danger-text);
}

.tone-info .stat-value {
  color: var(--color-info-text);
}

.stat-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-normal);
  margin: 0;
}
</style>
