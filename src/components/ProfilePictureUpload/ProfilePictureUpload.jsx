/* components/ProfilePictureUpload/ProfilePictureUpload.jsx */
import { useState, useRef, useId } from 'react';
import Icon from '../Icon/Icon';
import { uploadProfilePicture, deleteProfilePicture } from '../../api/client';

export default function ProfilePictureUpload({ currentUrl, onUpdate, size = 80 }) {
  const [uploading, setUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState(currentUrl);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileInputRef = useRef(null);
  const inputId = useId();

  async function handleUpload(event) {
    const file = event.target.files[0];

    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setError('Image must be under 2MB');
      setMessage('');
      event.target.value = '';
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Use JPEG, PNG, WebP, or GIF');
      setMessage('');
      event.target.value = '';
      return;
    }

    const formData = new FormData();

    formData.append('file', file);

    setUploading(true);
    setError('');
    setMessage('');

    try {
      const result = await uploadProfilePicture(formData);

      if (result.success) {
        setImageUrl(result.profile_picture_url);
        if (onUpdate) onUpdate(result.profile_picture_url);
        setMessage('Profile photo uploaded successfully.');
      } else {
        setError('The profile photo could not be uploaded. Please try again.');
      }
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function handleDelete() {
    if (!imageUrl) return;

    setUploading(true);
    setError('');
    setMessage('');

    try {
      const result = await deleteProfilePicture();
      if (result?.success === false) {
        throw new Error(result?.error || 'Failed to delete');
      }

      setImageUrl(null);
      if (onUpdate) onUpdate(null);
      setMessage('Profile photo removed.');
    } catch (err) {
      setError(err?.message || 'Failed to delete');
    } finally {
      setUploading(false);
    }
  }

  const sizeClass = ({ 48: 'ab-profile-picture--48', 64: 'ab-profile-picture--64', 80: 'ab-profile-picture--80', 96: 'ab-profile-picture--96', 120: 'ab-profile-picture--120', 160: 'ab-profile-picture--160' })[size] || 'ab-profile-picture--80';

  return (
    <div className="flex flex-col items-center gap-4" role="group" aria-label="Profile photo" aria-busy={uploading}>
      <div className={`ab-profile-picture relative overflow-hidden rounded-full border-2 border-border bg-background shadow-sm ${sizeClass}`}>
        {imageUrl ? (
          <img src={imageUrl} alt="Profile" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-primary-50 text-primary-700">
            <Icon name="user" />
          </div>
        )}

        {uploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/60">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-text hover:bg-background disabled:opacity-60" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
          <Icon name="camera" /> Upload
        </button>

        {imageUrl && (
          <button type="button" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-muted hover:bg-background disabled:opacity-60" onClick={handleDelete} disabled={uploading}>
            <Icon name="trash" /> Remove
          </button>
        )}

        <label htmlFor={inputId} className="w-full max-w-sm text-xs font-semibold text-text">Choose a profile photo</label>
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleUpload}
          className="block w-full max-w-sm cursor-pointer rounded-xl border border-dashed border-border bg-background p-3 text-sm text-text file:mr-3 file:rounded-lg file:border-0 file:bg-primary-100 file:px-3 file:py-2 file:font-semibold file:text-primary-800 hover:file:bg-primary-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700"
        />
      </div>

      {error && <div className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">{error}</div>}
      {message && <div className="rounded-xl border border-success-border bg-success-soft px-4 py-3 text-sm font-medium text-secondary-800" role="status">{message}</div>}
      {uploading && <span className="sr-only" role="status">Updating profile photo…</span>}
    </div>
  );
} 
