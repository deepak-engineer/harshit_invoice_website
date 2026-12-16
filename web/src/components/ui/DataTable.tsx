import React from 'react';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { EmptyState } from './EmptyState';
import { SkeletonTable } from './Skeleton';

export type RowKeyValue = string | number;

export interface DataTableColumn<TRow> {
  key: string;
  header: React.ReactNode;
  headerClass?: string;
  cellClass?: string;
  render?: (row: TRow) => React.ReactNode;
}

export interface DataTableProps<TRow extends object> {
  caption?: string;
  columns: ReadonlyArray<DataTableColumn<TRow>>;
  rows: ReadonlyArray<TRow>;
  rowKey?: (row: TRow) => RowKeyValue;
  selectedIds?: ReadonlyArray<RowKeyValue>;
  onToggleRow?: (id: RowKeyValue, checked: boolean) => void;
  onToggleAll?: (checked: boolean, ids: RowKeyValue[]) => void;
  selectable?: boolean;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
  onRowClick?: (row: TRow) => void;
}

function defaultRowKey(row: object): RowKeyValue {
  const idPair = Object.entries(row).find(([k]) => k === 'id');
  const val: unknown = idPair?.[1];
  if (typeof val === 'number' || typeof val === 'string') {
    return val;
  }
  return JSON.stringify(row);
}

function readCellField(row: object, key: string): React.ReactNode {
  const match = Object.entries(row).find(([k]) => k === key);
  const value: unknown = match?.[1];
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

/**
 * Reusable accessible semantic DataTable with optional keyboard-operable bulk row selection.
 */
export function DataTable<TRow extends object>({
  caption,
  columns,
  rows,
  rowKey = defaultRowKey,
  selectedIds = [],
  onToggleRow,
  onToggleAll,
  selectable = false,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  emptyIcon,
  onRowClick,
}: DataTableProps<TRow>): React.JSX.Element {
  if (loading) {
    return <SkeletonTable rows={5} columns={Math.max(4, columns.length)} />;
  }

  if (!rows || rows.length === 0) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />;
  }

  const allSelected =
    selectable && rows.length > 0 && rows.every((r) => selectedIds.includes(rowKey(r)));

  return (
    <div className="rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
      <div className="w-full overflow-x-auto">
        <table className="w-full text-left border-collapse" aria-label={caption}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-zinc-200/80 dark:border-white/12 bg-zinc-50/80 dark:bg-white/[0.03] font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              {selectable && (
                <th scope="col" className="w-10 px-4 py-3">
                  <CheckboxInput
                    label={`Select all ${caption || 'rows'}`}
                    isLabelHidden
                    value={allSelected}
                    onChange={(checked) => onToggleAll?.(checked, rows.map(rowKey))}
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-4 py-3 font-semibold ${col.headerClass || ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200/70 dark:divide-white/10">
            {rows.map((row) => {
              const id = rowKey(row);
              const isSelected = selectedIds.includes(id);
              return (
                <tr
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${
                    onRowClick ? 'cursor-pointer' : ''
                  } hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors ${
                    isSelected ? 'bg-[#3E0F8D]/5 dark:bg-[#9564DD]/10' : ''
                  }`}
                >
                  {selectable && (
                    <td
                      className="px-4 py-3 align-middle"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <CheckboxInput
                        label={`Select row ${id}`}
                        isLabelHidden
                        value={isSelected}
                        onChange={(checked) => onToggleRow?.(id, checked)}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 text-sm text-zinc-800 dark:text-zinc-200 align-middle ${col.cellClass || ''}`}
                    >
                      {col.render ? col.render(row) : readCellField(row, col.key)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default DataTable;
