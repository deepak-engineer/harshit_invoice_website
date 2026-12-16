import React from 'react';
import { Search, RotateCcw } from 'lucide-react';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  children?: React.ReactNode;
  onReset?: () => void;
  hasActiveFilters?: boolean;
}

/**
 * Shared search & filter toolbar with accessible labels and optional reset control.
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search...',
  searchLabel = 'Search records',
  children,
  onReset,
  hasActiveFilters = false,
}) => (
  <div className="rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white dark:bg-[#121216] p-3.5 shadow-card flex flex-wrap items-center gap-3">
    {onSearchChange && (
      <div className="flex-1 min-w-[200px]">
        <TextInput
          type="search"
          label={searchLabel}
          isLabelHidden
          value={searchValue}
          onChange={(val) => onSearchChange(val)}
          placeholder={searchPlaceholder}
          startIcon={<Search className="w-4 h-4" aria-hidden="true" />}
          hasClear
          width="100%"
        />
      </div>
    )}
    {children}
    {hasActiveFilters && onReset && (
      <Button
        variant="ghost"
        size="sm"
        icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
        label="Reset"
        onClick={onReset}
      />
    )}
  </div>
);

export default FilterBar;
