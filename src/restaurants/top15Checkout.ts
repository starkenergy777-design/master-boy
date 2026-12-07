const key='mb_restaurant_top15_order_v1';
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function rememberRestaurantReturn():string|null {
  const id=new URLSearchParams(window.location.search).get('restaurant_order');
  if(!id||!idPattern.test(id))return null;
  localStorage.setItem(key,id);
  return id;
}
export function savedRestaurantOrder():string|null {
  const id=localStorage.getItem(key);
  return id&&idPattern.test(id)?id:null;
}
export function clearRestaurantOrder(id:string) {
  if(savedRestaurantOrder()===id)localStorage.removeItem(key);
}
export function redirectRestaurantCheckout(order:{id:string;redirectUrl:string|null}) {
  if(!idPattern.test(order.id)||!order.redirectUrl)throw new Error('INVALID_RESTAURANT_CHECKOUT');
  const url=new URL(order.redirectUrl);
  if(url.protocol!=='https:'||url.port||url.username||url.password||
    !['payment.bog.ge','payment-sandbox.bog.ge'].includes(url.hostname))throw new Error('INVALID_RESTAURANT_CHECKOUT');
  localStorage.setItem(key,order.id);
  window.location.assign(url.href);
}
