import React from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout as AstryxLayout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import { EmptyState } from '@astryxdesign/core/EmptyState';

const STATUS_VARIANT_MAP = {
  PAID: 'green',
  APPROVED: 'green',
  COMPLETED: 'green',
  PRESENT: 'green',
  ACTIVE: 'green',
  VERIFIED: 'green',
  'READY TO HANDOVER': 'green',
  WORKING: 'yellow',
  HALF_DAY: 'yellow',
  'HALF DAY': 'yellow',
  PENDING: 'yellow',
  INCOMPLETE: 'yellow',
  DRAFT: 'gray',
  REQUIREMENTS: 'purple',
  'UNDER SURVEILLANCE': 'blue',
  REJECTED: 'red',
  ABSENT: 'red',
  INACTIVE: 'red',
  BLOCKED: 'red',
  'N/A': 'neutral',
};

/**
 * Standardized domain status badge backed by @astryxdesign/core Badge.
 */
export const StatusBadge = ({ status, label, icon }) => {
  const normalized = String(status || 'N/A').trim().toUpperCase();
  const variant = STATUS_VARIANT_MAP[normalized] || 'neutral';
  return (
    <Badge
      variant={variant}
      label={label || status || 'N/A'}
      icon={icon}
    />
  );
};

/**
 * Architectural page header with mono eyebrow, display heading, and Astryx action bar.
 */
export const PageHeader = ({ eyebrow, title, subtitle, actions, icon: IconComponent }) => (
  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-1">
    <div className="space-y-1">
      {eyebrow && (
        <div className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
          {eyebrow}
        </div>
      )}
      <div className="flex items-center gap-3">
        {IconComponent && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-[#3E0F8D] shadow-theme-xs dark:border-white/10 dark:bg-zinc-900 dark:text-[#9564DD]">
            <IconComponent className="w-5 h-5" />
          </div>
        )}
        <div>
          <Heading level={1} className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
            {title}
          </Heading>
          {subtitle && (
            <Text type="supporting" color="secondary" className="block text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
              {subtitle}
            </Text>
          )}
        </div>
      </div>
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto md:justify-end">
        {actions}
      </div>
    )}
  </div>
);

/**
 * Architectural card surface pairing theme.md obsidian/ivory palette with Astryx Card.
 */
export const AppCard = ({ children, className = '', padding = 5, elevation = 'low', variant = 'default' }) => (
  <Card
    variant={variant}
    padding={padding}
    elevation={elevation}
    className={`rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card ${className}`}
  >
    {children}
  </Card>
);

/**
 * Metric KPI tile used across dashboards.
 */
export const StatCard = ({ label, value, icon: IconComponent, accentClass = '', hint }) => (
  <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 md:p-6 shadow-card hover:shadow-card-hover transition-all dark:border-white/10 dark:bg-[#121216]">
    <div className="flex items-center justify-between gap-3">
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/70 bg-zinc-50 text-zinc-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-100 ${accentClass}`}
      >
        {IconComponent && <IconComponent className="w-5 h-5" />}
      </div>
      {hint && (
        <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          {hint}
        </span>
      )}
    </div>
    <div className="mt-5">
      <div className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        {label}
      </div>
      <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
        {value}
      </div>
    </div>
  </div>
);

/**
 * Shared accessible modal wrapper built on @astryxdesign/core Dialog + Layout.
 */
export const AppModal = ({
  isOpen,
  onClose,
  title,
  subtitle,
  width = 520,
  purpose = 'form',
  children,
  footer,
  headerEnd,
}) => (
  <Dialog
    isOpen={isOpen}
    onOpenChange={(open) => {
      if (!open) onClose();
    }}
    width={width}
    purpose={purpose}
  >
    <AstryxLayout
      header={
        <DialogHeader
          title={title}
          subtitle={subtitle}
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
          endContent={headerEnd}
          hasDivider
        />
      }
      content={
        <LayoutContent>
          <div className="py-2 custom-scrollbar">{children}</div>
        </LayoutContent>
      }
      footer={footer ? <LayoutFooter hasDivider>{footer}</LayoutFooter> : undefined}
    />
  </Dialog>
);

export const LoadingView = ({ label = 'Loading workspace data...' }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-16">
    <Spinner size="lg" />
    <span className="font-mono text-xs uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
      {label}
    </span>
  </div>
);

export const EmptyView = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="rounded-2xl border border-zinc-200/85 bg-white p-8 dark:border-white/10 dark:bg-[#121216] shadow-card">
    <EmptyState
      icon={icon}
      title={title}
      description={description}
      actions={
        actionLabel && onAction ? (
          <Button variant="primary" label={actionLabel} onClick={onAction} />
        ) : undefined
      }
    />
  </div>
);
