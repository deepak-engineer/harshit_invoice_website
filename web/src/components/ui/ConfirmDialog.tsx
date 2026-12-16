import React from 'react';
import { Button } from '@astryxdesign/core/Button';
import { AppModal } from './AstryxUI';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  isLoading?: boolean;
}

/**
 * Shared accessible confirmation dialog replacing native window.confirm().
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  isLoading = false,
}) => (
  <AppModal
    isOpen={isOpen}
    onClose={onClose}
    title={title}
    purpose="form"
    width={440}
    footer={
      <div className="flex justify-end gap-2.5 w-full">
        <Button variant="secondary" label={cancelLabel} onClick={onClose} isDisabled={isLoading} />
        <Button
          variant={destructive ? 'destructive' : 'primary'}
          label={confirmLabel}
          isLoading={isLoading}
          onClick={onConfirm}
        />
      </div>
    }
  >
    <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">{message}</p>
  </AppModal>
);

export default ConfirmDialog;
