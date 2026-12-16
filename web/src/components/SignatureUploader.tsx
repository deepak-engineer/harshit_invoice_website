import React from 'react';
import { UploadCloud, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { IconButton } from '@astryxdesign/core/IconButton';

export interface SignatureUploaderProps {
  signature: string | null | undefined;
  setSignature: (dataUrl: string) => void;
  label?: string;
  inline?: boolean;
}

const SignatureUploader: React.FC<SignatureUploaderProps> = ({
  signature,
  setSignature,
  label = 'Upload Signature',
  inline = false,
}) => {
  const processFile = (file: File): void => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image size should be less than 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === 'string') {
        setSignature(event.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>): void => e.preventDefault();

  const onDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  return (
    <div className={inline ? 'w-full max-w-[200px]' : 'w-full'}>
      {!inline && (
        <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
          {label}
        </label>
      )}

      {!signature ? (
        <div
          onDragOver={onDragOver}
          onDrop={onDrop}
          className={
            inline
              ? 'border border-dashed border-zinc-300 dark:border-white/20 rounded-xl p-2 flex flex-col items-center justify-center bg-zinc-50 dark:bg-white/[0.03] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer relative h-20'
              : 'border-2 border-dashed border-zinc-300 dark:border-white/20 rounded-2xl p-6 flex flex-col items-center justify-center bg-zinc-50 dark:bg-white/[0.03] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer relative'
          }
        >
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
          <UploadCloud
            className={
              inline
                ? 'w-5 h-5 text-zinc-400 dark:text-zinc-500 mb-1'
                : 'w-8 h-8 text-zinc-400 dark:text-zinc-500 mb-2'
            }
          />
          <p
            className={
              inline
                ? 'text-xs font-medium text-zinc-500 dark:text-zinc-400 text-center'
                : 'text-sm font-medium text-zinc-700 dark:text-zinc-300'
            }
          >
            {inline ? 'Click or Drag Signature' : 'Drag & drop signature here'}
          </p>
          {!inline && (
            <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">
              or click to browse (Max: 2MB)
            </p>
          )}
        </div>
      ) : (
        <div
          className={`relative group ${
            inline
              ? 'inline-block'
              : 'border border-zinc-200 dark:border-white/10 rounded-2xl p-4 bg-white flex flex-col items-center justify-center'
          }`}
        >
          <img
            src={signature}
            alt="Signature"
            className={`${inline ? 'h-16' : 'max-h-24'} object-contain bg-white rounded-lg px-2 py-1`}
          />
          <div className={`absolute ${inline ? '-top-2 -right-2' : 'top-2 right-2'} opacity-90 group-hover:opacity-100 transition-opacity`}>
            <IconButton
              type="button"
              variant="destructive"
              size="sm"
              label="Remove Signature"
              tooltip="Remove Signature"
              icon={<X className="w-3.5 h-3.5" />}
              onClick={(e) => {
                e.preventDefault();
                setSignature('');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SignatureUploader;
