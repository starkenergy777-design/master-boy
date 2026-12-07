import { useEffect, useState } from 'react';
import { api } from '../api.js';

export const PHOTO_LIMIT = 100_000;
type UploadGrant = { uploadId: string; uploadUrl: string; expiresAt: string };
export type RegistrationGrant = UploadGrant & { proof: string };
type Progress = (percent: number) => void;

export function usePhotoAvailability() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.request<{ enabled: boolean }>('/photos/availability', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setEnabled(result.enabled === true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return enabled;
}

/** Use the signed Storage URL directly; never forward the app session token. */
export function uploadManagedPhoto(grant: UploadGrant, blob: Blob, progress: Progress): Promise<void> {
  return new Promise((resolve, reject) => {
    if (blob.type !== 'image/webp' || !blob.size || blob.size > PHOTO_LIMIT) throw new Error('INVALID_PHOTO');
    const url = new URL(grant.uploadUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('INVALID_UPLOAD_URL');
    const request = new XMLHttpRequest();
    request.open('PUT', url.toString());
    request.withCredentials = false;
    request.timeout = 120_000;
    request.setRequestHeader('Content-Type', 'image/webp');
    request.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) progress(Math.min(99, Math.floor(event.loaded / event.total * 100)));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) { progress(100); resolve(); }
      else reject(new Error('UPLOAD_FAILED'));
    };
    request.onerror = request.ontimeout = request.onabort = () => reject(new Error('UPLOAD_FAILED'));
    progress(0);
    request.send(blob);
  });
}

export async function uploadCraftsmanPhoto<T>(blob: Blob, progress: Progress) {
  const grant = await api.request<UploadGrant>('/craftsmen/me/photo-upload', { method: 'POST' });
  await uploadManagedPhoto(grant, blob, progress);
  return api.request<{ photo: T }>('/craftsmen/me/photo-upload', { method: 'PUT', body: JSON.stringify({ uploadId: grant.uploadId }) });
}

export async function stageRegistrationPhoto(blob: Blob, progress: Progress): Promise<RegistrationGrant> {
  const grant = await api.request<RegistrationGrant>('/photos/registration', { method: 'POST' });
  if (typeof grant.proof !== 'string' || !grant.proof) throw new Error('INVALID_PHOTO_GRANT');
  await uploadManagedPhoto(grant, blob, progress);
  return grant;
}

export function attachRegistrationPhoto({ uploadId, proof }: RegistrationGrant) {
  return api.request('/craftsmen/me/photo-upload/registration', { method: 'POST', body: JSON.stringify({ uploadId, proof }) });
}

export const managedPhotoMessages = {
  ka: { choose: 'აირჩიეთ ფოტო მოწყობილობიდან', remove: 'არჩეული ფოტოს გაუქმება', preview: 'არჩეული ფოტო', compress: 'ფოტო იკუმშება…', hint: 'JPEG, PNG ან WebP, მაქსიმუმ 20 MB.', invalid: 'ფოტო ვერ დამუშავდა. აირჩიეთ სხვა JPEG, PNG ან WebP, მაქსიმუმ 20 MB.', upload: 'ფოტო იტვირთება', saving: 'ფოტო მოწმდება და ინახება…', failed: 'ფოტო ვერ შეინახა. არსებული ფოტო უცვლელია. გთხოვთ, სცადოთ ხელახლა.', pending: 'რეგისტრაცია დასრულდა, მაგრამ ფოტო ჯერ არ შენახულა. სცადეთ ხელახლა ან გააგრძელეთ ფოტოს გარეშე.', retry: 'ფოტოს შენახვის გამეორება', finish: 'გაგრძელება ფოტოს გარეშე' },
  ru: { choose: 'Выберите фото на устройстве', remove: 'Убрать выбранное фото', preview: 'Выбранное фото', compress: 'Сжимаем фото…', hint: 'JPEG, PNG или WebP, до 20 МБ.', invalid: 'Не удалось обработать фото. Выберите другой JPEG, PNG или WebP до 20 МБ.', upload: 'Загружаем фото', saving: 'Проверяем и сохраняем фото…', failed: 'Не удалось сохранить фото. Прежнее фото не изменилось. Повторите попытку.', pending: 'Регистрация завершена, но фото ещё не сохранено. Повторите попытку или продолжите без фото.', retry: 'Сохранить фото ещё раз', finish: 'Продолжить без фото' },
  en: { choose: 'Choose a photo from your device', remove: 'Remove selected photo', preview: 'Selected photo', compress: 'Compressing photo…', hint: 'JPEG, PNG or WebP, up to 20 MB.', invalid: 'Could not process the photo. Choose another JPEG, PNG or WebP up to 20 MB.', upload: 'Uploading photo', saving: 'Verifying and saving photo…', failed: 'Could not save the photo. The existing photo has not been changed. Please try again.', pending: 'Registration succeeded, but the photo is not saved yet. Try again or continue without the photo.', retry: 'Retry saving the photo', finish: 'Continue without photo' },
} as const;
