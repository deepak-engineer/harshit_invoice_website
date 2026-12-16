import React from 'react';
import { Card, type CardProps } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Dialog, DialogHeader, type DialogProps } from '@astryxdesign/core/Dialog';
import { Layout as AstryxLayout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import type { LucideIcon } from 'lucide-react';

export { StatusBadge } from './StatusBadge';
export { StatCard } from './StatCard';
export { EmptyState, EmptyState as EmptyView } from './EmptyState';
export { ErrorState } from './ErrorState';
export { ConfirmDialog } from './ConfirmDialog';
export { DataTable } from './DataTable';
export { FilterBar } from './FilterBar';
export { BulkActionBar } from './BulkActionBar';
export { Skeleton, SkeletonCardGrid, SkeletonTable, SkeletonList } from './Skeleton';

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: LucideIcon;
}

/**
 * Architectural page header with mono eyebrow, display heading, and action bar.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  actions,
  icon: IconComponent,
}) => (
  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-1">
    <div className="space-y-1">
      {eyebrow && (
        <div className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-600 dark:text-zinc-300">
          {eyebrow}
        </div>
      )}
      <div className="flex items-center gap-3">
        {IconComponent && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-[#3E0F8D] shadow-theme-xs dark:border-white/12 dark:bg-zinc-900 dark:text-[#9564DD]">
            <IconComponent className="w-5 h-5" aria-hidden="true" />
          </div>
        )}
        <div>
          <Heading level={1} className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
            {title}
          </Heading>
          {subtitle && (
            <Text type="supporting" color="secondary" className="block text-sm text-zinc-600 dark:text-zinc-300 mt-0.5">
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

export interface AppCardProps {
  children?: React.ReactNode;
  className?: string;
  padding?: CardProps['padding'];
  elevation?: CardProps['elevation'];
  variant?: CardProps['variant'];
}

/**
 * Architectural card surface pairing theme palette with Astryx Card.
 */
export const AppCard: React.FC<AppCardProps> = ({
  children,
  className = '',
  padding = 5,
  elevation = 'low',
  variant = 'default',
}) => (
  <Card
    variant={variant}
    padding={padding}
    elevation={elevation}
    className={`rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white dark:bg-[#121216] shadow-card ${className}`}
  >
    {children}
  </Card>
);

export interface AppModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: DialogProps['width'];
  purpose?: DialogProps['purpose'];
  children?: React.ReactNode;
  footer?: React.ReactNode;
  headerEnd?: React.ReactNode;
}

/**
 * Shared accessible modal wrapper built on @astryxdesign/core Dialog + Layout.
 */
export const AppModal: React.FC<AppModalProps> = ({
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

export interface LoadingViewProps {
  label?: string;
}

export const LoadingView: React.FC<LoadingViewProps> = ({ label = 'Loading workspace data...' }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-16" role="status" aria-live="polite">
    <Spinner size="lg" />
    <span className="font-mono text-xs uppercase tracking-widest text-zinc-600 dark:text-zinc-300">
      {label}
    </span>
  </div>
);
