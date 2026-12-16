import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { AppModal } from '../../components/ui/AstryxUI';
import api, { extractApiError } from '../../utils/api';
import toast from 'react-hot-toast';

export interface PhotoUploadEmployee extends Record<string, unknown> {
  id: number;
  name: string;
}

export interface PhotoUploadModalProps {
  employee: PhotoUploadEmployee;
  onClose: () => void;
  onComplete: () => void;
}

const PhotoUploadModal: React.FC<PhotoUploadModalProps> = ({
  employee,
  onClose,
  onComplete,
}) => {
  const [processing, setProcessing] = useState<boolean>(false);
  const [preview, setPreview] = useState<string | null>(null);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          setPreview(reader.result);
        }
      };
      reader.readAsDataURL(selectedFile);
    }
  };

  const uploadPhoto = async (): Promise<void> => {
    if (!preview) {
      toast.error('Please select a photo first');
      return;
    }
    setProcessing(true);
    try {
      await api.put(`/admin/employees/${employee.id}`, {
        ...employee,
        photo: preview,
      });
      toast.success('Photo uploaded successfully');
      onComplete();
    } catch (error) {
      console.error(error);
      toast.error(extractApiError(error, 'Failed to upload photo'));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <AppModal
      isOpen={true}
      onClose={onClose}
      title={`Upload Photo: ${employee.name}`}
      width={440}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button
            variant="primary"
            isLoading={processing}
            isDisabled={!preview}
            icon={<Upload className="w-4 h-4" />}
            label={processing ? 'Uploading...' : 'Upload Photo'}
            onClick={uploadPhoto}
          />
        </div>
      }
    >
      <div className="flex flex-col items-center py-2">
        {preview ? (
          <div className="relative mb-2">
            <img
              src={preview}
              alt="Preview"
              className="w-48 h-48 object-cover rounded-2xl shadow-md border border-zinc-200 dark:border-white/10"
            />
            <div className="absolute -top-2 -right-2">
              <IconButton
                variant="destructive"
                size="sm"
                label="Remove photo"
                icon={<X className="w-3.5 h-3.5" />}
                onClick={() => setPreview(null)}
              />
            </div>
          </div>
        ) : (
          <label className="w-full h-48 flex flex-col items-center justify-center border-2 border-dashed border-zinc-300 dark:border-white/15 rounded-2xl cursor-pointer bg-zinc-50 dark:bg-white/[0.03] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors group">
            <Upload className="w-8 h-8 text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors mb-2" />
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Click to select photo
            </span>
            <span className="text-xs font-mono text-zinc-400 mt-1">PNG, JPG up to 5MB</span>
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
          </label>
        )}
      </div>
    </AppModal>
  );
};

export default PhotoUploadModal;
