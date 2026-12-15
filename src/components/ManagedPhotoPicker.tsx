import React, { useEffect, useId, useRef, useState } from 'react';
import type { Language } from '../types.js';
import { compressDishPhoto } from '../restaurants/compressDishPhoto.js';
import { managedPhotoMessages } from '../photos/managedPhoto.js';

interface Props {
  lang: Language;
  value: Blob | null;
  onChange: (value: Blob | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
  progress?: number | null;
}

export function ManagedPhotoPicker({ lang, value, onChange, onPendingChange, disabled = false, progress }: Props) {
  const t = managedPhotoMessages[lang];
  const inputId = useId();
  const version = useRef(0);
  const [pending, setPending] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => () => { version.current++; }, []);
  useEffect(() => {
    if (!value) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(value);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function select(file: File) {
    const id = ++version.current;
    setPending(true);
    onPendingChange?.(true);
    setError(false);
    try {
      const blob = await compressDishPhoto(file);
      if (version.current === id) onChange(blob);
    } catch {
      if (version.current === id) setError(true);
    } finally {
      if (version.current === id) { setPending(false); onPendingChange?.(false); }
    }
  }

  return <div className="space-y-2 text-sm">
    <label htmlFor={inputId} className="block font-semibold text-slate-200">{t.choose}</label>
    <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || pending}
      aria-describedby={inputId + '-hint'}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void select(file); }}
      className="block w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-slate-200 file:mr-2 file:rounded file:border-0 file:bg-amber-300 file:px-2 file:py-1 file:text-slate-950" />
    <p id={inputId + '-hint'} className="text-slate-400">{t.hint}</p>
    {pending && <p role="status">{t.compress}</p>}
    {error && <p role="alert" className="text-rose-300">{t.invalid}</p>}
    {previewUrl && <div className="flex flex-wrap items-center gap-3">
      <img src={previewUrl} alt={t.preview} loading="lazy" width={80} height={80} className="h-20 w-20 rounded-lg object-cover" />
      <button data-destructive="true" type="button" className="rounded-lg border border-slate-700 p-2 text-slate-200" disabled={disabled || pending}
        onClick={() => { setError(false); onChange(null); }}>{t.remove}</button>
    </div>}
    {typeof progress === 'number' && <div role="status">
      <p>{progress === 100 ? t.saving : t.upload + ': ' + progress + '%'}</p>
      <progress className="w-full" aria-label={t.upload} max={100} value={progress} />
    </div>}
  </div>;
}
