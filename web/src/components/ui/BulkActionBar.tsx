import React from 'react';
import { X } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';

export interface BulkActionBarProps {
  selectedCount: number;
  onClear?: () => void;
  children?: React.ReactNode;
}

/**
 * Keyboard-accessible bulk action bar announcing selection counts via aria-live.
 */
export const BulkActionBar: React.FC<BulkActionBarProps> = ({ selectedCount, onClear, children }) => {
  if (!selectedCount) return null;

  return (
    <div
      role="region"
      aria-label="Bulk selection actions"
      aria-live="polite"
      className="rounded-2xl border border-[#3E0F8D]/30 bg-[#3E0F8D]/6 dark:border-[#9564DD]/40 dark:bg-[#9564DD]/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3">
        <span className="font-mono text-xs font-bold text-[#3E0F8D] dark:text-[#E4DA72]">
          {selectedCount} selected
        </span>
        {onClear && (
          <Button
            variant="ghost"
            size="sm"
            icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
            label="Clear"
            onClick={onClear}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
};

export default BulkActionBar;
