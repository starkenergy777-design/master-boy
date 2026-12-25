import type {Language} from '../types.js';
import {api} from '../api.js';
import {cityLabel,type CatalogCity} from './portalUtils.js';
import {gelAmount,tbilisiInputValue} from './portalMoney.js';
import type {useTariffDialog} from '../components/TariffDialog.js';

type Conflict={cityId:string;amountMinor:number;id:string;limit:number;startsAt:string;endsAt:string};
export const tariffCopy={
 ka:{reason:'0-ლარიანი TOP 15 ყველა უფლებამოსილი ბიზნესისთვის უფასოა. ამ ქალაქებში უფასო აქციის ვადა და ლიმიტი ვეღარ იმოქმედებს.',stop:'გამორთე ჩამოთვლილი აქციები და შეინახე ფასები',limit:'ლიმიტი',zero:'TOP 15 უკვე უფასოა. შეზღუდული აქციის ჩასართავად მიუთითეთ საბაზო ფასი, რომელიც აქციის მიღმა იმოქმედებს.',missing:'ამ ქალაქში TOP 15-ის საბაზო ფასი ჯერ არ არის მითითებული.',used:'ლიმიტი უკვე გამოყენებული ადგილების რაოდენობაზე ნაკლები ვერ იქნება.',locked:'პარამეტრების ცვლილება დროებით დაბლოკილია.'},
 ru:{reason:'При нулевой цене TOP 15 бесплатен для всех подходящих заведений. Сроки и лимиты этих акций перестанут действовать.',stop:'Отключить указанные акции и сохранить цены',limit:'Лимит',zero:'TOP 15 уже бесплатен. Для ограниченной акции задайте базовую цену вне акции.',missing:'В этом городе ещё нет базовой цены TOP 15.',used:'Лимит не может быть меньше числа уже использованных мест.',locked:'Изменение настроек временно заблокировано.'},
 en:{reason:'A zero TOP 15 price applies to every eligible venue. The dates and limits of these free promotions would no longer apply.',stop:'Disable listed promotions and save prices',limit:'Limit',zero:'TOP 15 is already free. Set a standard price for placements outside the limited promotion.',missing:'This city has no standard TOP 15 price yet.',used:'The limit cannot be smaller than the number of places already used.',locked:'Configuration changes are temporarily locked.'}
};
export async function saveRestaurantPrices(path:string,body:object,lang:Language,cities:CatalogCity[],ask:ReturnType<typeof useTariffDialog>['ask']){
 const send=(data:object)=>api.request(path,{method:'PUT',body:JSON.stringify(data)});
 try{await send(body);}
 catch(error){
  const e=error as {code?:string;data?:{conflicts?:Conflict[]}};
  const conflicts=e.data?.conflicts;
  if(e.code!=='RESTAURANT_TOP15_CONFIRM_PAUSE'||!Array.isArray(conflicts)||!conflicts.length)throw error;
  const t=tariffCopy[lang];
  const details=conflicts.map(row=>{
   const city=cities.find(c=>c.id===row.cityId);
   const date=(stamp:string)=>tbilisiInputValue(stamp).replace('T',' ');
   return [city?cityLabel(city,lang):row.cityId,gelAmount(row.amountMinor)+' ₾ → 0 ₾',date(row.startsAt)+' – '+date(row.endsAt),t.limit+' '+row.limit].join(' · ');
  });
  if(await ask({reason:t.reason,details,confirm:t.stop})===null)return false;
  await send({...body,confirmPause:conflicts});
 }
 return true;
}
