import { api } from '../api.js';
import type { User } from '../types.js';
export type Venue = {
  id: string; cityId: string; name: string; address: string; phone: string;
  latitude: number; longitude: number; description: string; status: 'ACTIVE' | 'DRAFT' | 'BLOCKED';
};
export type VenueInput = Pick<Venue, 'cityId' | 'name' | 'address' | 'phone' | 'description'> &
  ({latitude: number; longitude: number} | {mapsUrl: string});
export type Dish = {
  id: string; name: string; description: string; priceTetri: number;
  isAvailable: boolean; displayOrder: number; photoObjectKey: string | null;
};
export type DishInput = Omit<Dish, 'id' | 'photoObjectKey'>;
export type UploadGrant = {uploadId: string; uploadUrl: string; expiresAt: string};

export const registerOwner = (form: VenueInput & {accountPhone: string; password: string; registrationSmsProof?: string}) =>
  api.request<{sessionEstablished: boolean; user: User}>('/auth/restaurant/register', {method:'POST', body:JSON.stringify(form)});
export const loadVenue = (signal?: AbortSignal) => api.request<Venue>('/restaurants/me', {signal});
export const saveVenue = (form: VenueInput) => api.request<Venue>('/restaurants/me', {method:'PUT', body:JSON.stringify(form)});
export const loadDishes = (signal?: AbortSignal) => api.request<Dish[]>('/restaurants/me/dishes', {signal});
export const saveDish = (form: DishInput, id?: string) => api.request<Dish>(id ? '/restaurants/me/dishes/' + encodeURIComponent(id) : '/restaurants/me/dishes', {method:id?'PUT':'POST',body:JSON.stringify(form)});
export const removeDish = (id: string) => api.request('/restaurants/me/dishes/' + encodeURIComponent(id), {method:'DELETE'});
export const dishPhotoPath = (id: string) => '/restaurants/me/dishes/' + encodeURIComponent(id) + '/photo-upload';
