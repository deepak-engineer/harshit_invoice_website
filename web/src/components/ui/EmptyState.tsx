import React from 'react';
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState';
import { Button } from '@astryxdesign/core/Button';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Shared accessible empty-state container with optional primary CTA.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="rounded-2xl border border-zinc-200/90 bg-white p-8 dark:border-white/12 dark:bg-[#121216] shadow-card">
    <AstryxEmptyState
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

export default EmptyState;
