import type {RestaurantBusinessKind} from '../../server/restaurants/business-kind.js';
import { api } from '../api.js';

export interface Restaurant {
  id: string;
  businessKind?:RestaurantBusinessKind|null;
  cityId: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  description: string;
  isTop15?: boolean;
  highlightUntil?: string;
  isPaidPlacement?: boolean;
}
export interface RestaurantDish {
  id: string;
  name: string;
  description: string;
  priceTetri: number;
  photoObjectKey: string | null;
}
export interface RestaurantPage {
  restaurants: Restaurant[];
  hasMore: boolean;
  rankingWindow?: number;
}

export function getRestaurantAvailability(signal?: AbortSignal) {
  return api.request<{enabled: boolean}>('/restaurants/availability', {signal, cache: 'no-store'});
}

export function getRestaurants(cityId: string, offset = 0, signal?: AbortSignal, rankingWindow?: number) {
  const query = new URLSearchParams({ cityId, offset: String(offset) });
  if (rankingWindow !== undefined) query.set('rankingWindow', String(rankingWindow));
  return api.request<RestaurantPage>('/restaurants?' + query.toString(), {signal});
}

export function getRestaurantDishes(id: string, signal?: AbortSignal) {
  return api.request<RestaurantDish[]>('/restaurants/' + encodeURIComponent(id) + '/dishes', {signal});
}

export function restaurantDirections(restaurant: Pick<Restaurant, 'latitude' | 'longitude'>): string | null {
  const { latitude, longitude } = restaurant;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const query = new URLSearchParams({ api: '1', destination: latitude + ',' + longitude });
  return 'https://www.google.com/maps/dir/?' + query.toString();
}
