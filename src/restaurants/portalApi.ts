import type {RestaurantBusinessKind} from '../../server/restaurants/business-kind.js';
import { api } from '../api.js';
import type { User } from '../types.js';
export type Venue = {
  id: string; cityId: string; name: string; address: string; phone: string; businessKind?:RestaurantBusinessKind|null;
  latitude: number; longitude: number; description: string; status: 'ACTIVE' | 'DRAFT' | 'BLOCKED';
};
export type VenueInput = Pick<Venue, 'cityId' | 'name' | 'address' | 'phone' | 'description'> &
  ({latitude: number; longitude: number} | {mapsUrl: string}) & {businessKind:RestaurantBusinessKind};
export type Dish = {
  id: string; name: string; description: string; priceTetri: number;
  isAvailable: boolean; displayOrder: number; photoObjectKey: string | null;
};
export type DishInput = Omit<Dish, 'id' | 'photoObjectKey'>;
export type UploadGrant = {uploadId: string; uploadUrl: string; expiresAt: string};

export type RestaurantRegistrationPrice={amountMinor:number;termsVersion?:string;paymentAvailable:boolean};
export type RestaurantRegistrationPayment={id:string;state:'PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';amountMinor:number;redirectUrl:string|null};
export const getRestaurantRegistrationPrice=(cityId:string,signal?:AbortSignal)=>
  api.request<RestaurantRegistrationPrice>('/auth/restaurant/registration-price?cityId='+encodeURIComponent(cityId),{signal});
export const getRestaurantRegistrationPayment=(id:string,signal?:AbortSignal)=>
  api.request<Pick<RestaurantRegistrationPayment,'id'|'state'>>('/auth/restaurant/registration-payment/'+encodeURIComponent(id),{signal});
export const registerOwner = (form: VenueInput & {accountPhone: string; password: string; registrationSmsProof?: string; expectedAmountMinor?:number;acceptedTermsVersion?:string}) =>
  api.request<{sessionEstablished?: boolean; user?: User;payment?:RestaurantRegistrationPayment}>('/auth/restaurant/register', {method:'POST', body:JSON.stringify(form)});
export const loadVenue = (signal?: AbortSignal) => api.request<Venue>('/restaurants/me', {signal});
export const saveVenue = (form: VenueInput) => api.request<Venue>('/restaurants/me', {method:'PUT', body:JSON.stringify(form)});
export const loadDishes = (signal?: AbortSignal) => api.request<Dish[]>('/restaurants/me/dishes', {signal});
export const saveDish = (form: DishInput, id?: string) => api.request<Dish>(id ? '/restaurants/me/dishes/' + encodeURIComponent(id) : '/restaurants/me/dishes', {method:id?'PUT':'POST',body:JSON.stringify(form)});
export const removeDish = (id: string) => api.request('/restaurants/me/dishes/' + encodeURIComponent(id), {method:'DELETE'});
export const dishPhotoPath = (id: string) => '/restaurants/me/dishes/' + encodeURIComponent(id) + '/photo-upload';
