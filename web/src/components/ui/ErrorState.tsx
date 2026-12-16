import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

/**
 * Shared accessible error-state container announcing failure clearly with Retry control.
 */
export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load data',
  message = 'A network or server error occurred while fetching this section.',
  onRetry,
}) => (
  <div
    role="alert"
    className="rounded-2xl border border-red-200 bg-red-50/80 p-6 text-red-900 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-100"
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 text-red-700 dark:text-red-300 mt-0.5" aria-hidden="true" />
        <div>
          <h2 className="font-display text-base font-bold">{title}</h2>
          <p className="text-sm text-red-800 dark:text-red-200 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="md"
          icon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
          label="Retry"
          onClick={onRetry}
        />
      )}
    </div>
  </div>
);

export default ErrorState;
