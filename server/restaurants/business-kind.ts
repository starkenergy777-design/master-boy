// This classification is descriptive only: it never changes ownership,
// a reservation, a payment, a city, or a price.
export type RestaurantBusinessKind = 'RESTAURANT' | 'BAKERY';
export function isRestaurantBusinessKind(value:unknown):value is RestaurantBusinessKind {
  return value==='RESTAURANT'||value==='BAKERY';
}
export function restaurantBusinessKind(value:unknown):RestaurantBusinessKind|null {
  return isRestaurantBusinessKind(value)?value:null;
}
