import React from 'react';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { EmptyState } from './EmptyState';
import { SkeletonTable } from './Skeleton';

/**
 * Reusable accessible semantic DataTable with optional keyboard-operable bulk row selection.
 */
export const DataTable = ({
  caption,
  columns,
  rows,
  rowKey = (row) => row.id,
  selectedIds = [],
  onToggleRow,
  onToggleAll,
  selectable = false,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  emptyIcon,
  onRowClick,
}) => {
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
                      {col.render ? col.render(row) : row[col.key]}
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
};

export default DataTable;
