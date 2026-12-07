import { api } from '../api.js';

export interface Restaurant {
  id: string;
  cityId: string;
  name: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  description: string;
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
}

export function getRestaurants(cityId: string, offset = 0) {
  const query = new URLSearchParams({ cityId, offset: String(offset) });
  return api.request<RestaurantPage>('/restaurants?' + query.toString());
}

export function getRestaurantDishes(id: string) {
  return api.request<RestaurantDish[]>('/restaurants/' + encodeURIComponent(id) + '/dishes');
}

export function restaurantDirections(restaurant: Pick<Restaurant, 'latitude' | 'longitude'>): string | null {
  const { latitude, longitude } = restaurant;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const query = new URLSearchParams({ api: '1', destination: latitude + ',' + longitude });
  return 'https://www.google.com/maps/dir/?' + query.toString();
}
