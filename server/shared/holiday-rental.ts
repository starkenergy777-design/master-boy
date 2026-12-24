import {rentalRegionContains} from './holiday-geo.js';
import {coordinatesFromMapsLink} from '../restaurants/mapsLocation.js';
// Rental listing metadata is separate from platform advertising/registration fees.
export const rentalRegions = [
 ['tbilisi','თბილისი','Тбилиси','Tbilisi'],
 ['adjara','აჭარა','Аджария','Adjara'],
 ['guria','გურია','Гурия','Guria'],
 ['imereti','იმერეთი','Имеретия','Imereti'],
 ['kakheti','კახეთი','Кахетия','Kakheti'],
 ['kvemo-kartli','ქვემო ქართლი','Квемо-Картли','Kvemo Kartli'],
 ['shida-kartli','შიდა ქართლი','Шида-Картли','Shida Kartli'],
 ['mtskheta-mtianeti','მცხეთა-მთიანეთი','Мцхета-Мтианети','Mtskheta-Mtianeti'],
 ['samegrelo-zemo-svaneti','სამეგრელო-ზემო სვანეთი','Самегрело-Земо Сванети','Samegrelo-Zemo Svaneti'],
 ['racha-lechkhumi-kvemo-svaneti','რაჭა-ლეჩხუმი და ქვემო სვანეთი','Рача-Лечхуми и Квемо-Сванети','Racha-Lechkhumi and Kvemo Svaneti'],
 ['samtskhe-javakheti','სამცხე-ჯავახეთი','Самцхе-Джавахети','Samtskhe-Javakheti'],
 ['abkhazia','აფხაზეთი','Абхазия','Abkhazia'],
] as const;
export type RentalDetails = {
 region:string; settlement:string; latitude:number; longitude:number; nightlyMinor:number; oneTimeFeeMinor?:number; depositMinor?:number; openFrom:string; openUntil:string; blockedDates:string[];
};
const dayMs=86400000;
export function isoDate(value:unknown):value is string {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const timestamp=Date.parse(value);
 return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value;
}
export function rentalNights(from:string,until:string):number {
 return isoDate(from)&&isoDate(until)?(Date.parse(until)-Date.parse(from))/dayMs:0;
}
export function georgiaToday(now = new Date()):string {
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tbilisi',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function parseRentalDetails(value:unknown):RentalDetails|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const {region,settlement,nightlyMinor,openFrom,openUntil,blockedDates,latitude,longitude,mapsUrl,oneTimeFeeMinor=0,depositMinor=0}=value as Record<string,unknown>;
 const pair=latitude===undefined&&longitude===undefined?coordinatesFromMapsLink(mapsUrl):[latitude,longitude];
 if(!pair||typeof pair[0]!=='number'||typeof pair[1]!=='number'||!Number.isFinite(pair[0])||!Number.isFinite(pair[1])||Math.abs(pair[0])>90||Math.abs(pair[1])>180)return null;
 if(typeof region!=='string'||!rentalRegions.some(r=>r[0]===region)||!rentalRegionContains(region,pair[0],pair[1])||
   typeof settlement!=='string'||!settlement.trim()||settlement.trim().length>120||/[\u0000-\u001f\u007f]/u.test(settlement)||
   typeof nightlyMinor!=='number'||!Number.isSafeInteger(nightlyMinor)||nightlyMinor<1||nightlyMinor>10000000||
   typeof oneTimeFeeMinor!=='number'||!Number.isSafeInteger(oneTimeFeeMinor)||oneTimeFeeMinor<0||oneTimeFeeMinor>10000000||
   typeof depositMinor!=='number'||!Number.isSafeInteger(depositMinor)||depositMinor<0||depositMinor>10000000||
   !isoDate(openFrom)||!isoDate(openUntil)||rentalNights(openFrom,openUntil)<1||rentalNights(openFrom,openUntil)>366||
   !Array.isArray(blockedDates)||blockedDates.length>366||
   blockedDates.some(d=>!isoDate(d)||d<openFrom||d>=openUntil))return null;
 return {region,settlement:settlement.trim(),latitude:pair[0],longitude:pair[1],nightlyMinor,...(oneTimeFeeMinor?{oneTimeFeeMinor}:{}),...(depositMinor?{depositMinor}:{}),openFrom,openUntil,blockedDates:[...new Set(blockedDates as string[])].sort()};
}
export function rentalAvailable(details:RentalDetails,from:string,until:string):boolean {
 const nights=rentalNights(from,until);
 return nights>=1&&nights<=366&&from>=details.openFrom&&until<=details.openUntil&&
   !details.blockedDates.some(d=>d>=from&&d<until);
}
export type RentalJarvisSelection={kind:'apartment'|'holiday_home';cityId?:string};
export type RentalSearch={region?:string;settlement?:string;maxMinor?:number;guests?:number;from?:string;until?:string};
export function parseRentalSearch(value:Record<string,unknown>):RentalSearch|null {
 const result:RentalSearch={};
 if(value.region!==undefined){if(typeof value.region!=='string'||!rentalRegions.some(r=>r[0]===value.region))return null;result.region=value.region;}
 if(value.settlement!==undefined){if(typeof value.settlement!=='string'||value.settlement.length>120)return null;result.settlement=value.settlement.trim();}
 for(const [key,max] of [['maxMinor',10000000],['guests',100]] as const) {
  const v=value[key]; if(v===undefined)continue;
  if(typeof v!=='string'||!/^\d{1,8}$/.test(v)||Number(v)<1||Number(v)>max)return null;
  result[key]=Number(v);
 }
 if(value.from!==undefined||value.until!==undefined){
  if(!isoDate(value.from)||!isoDate(value.until)||value.from<georgiaToday()||rentalNights(value.from,value.until)<1||rentalNights(value.from,value.until)>366)return null;
  result.from=value.from;result.until=value.until;
 }
 return result;
}
export function rentalMatches(row:{rentalDetails:RentalDetails;capacity?:number},search:RentalSearch):boolean {
 const d=parseRentalDetails(row.rentalDetails);if(!d)return false;
 return (!search.region||d.region===search.region)&&(!search.settlement||d.settlement.toLowerCase().includes(search.settlement.toLowerCase()))&&
   (!search.maxMinor||d.nightlyMinor<=search.maxMinor)&&(!search.guests||(row.capacity??0)>=search.guests)&&
   (!search.from||!search.until||rentalAvailable(d,search.from,search.until));
}

export function rentalHasFutureNight(d:RentalDetails,now=new Date()):boolean {
 const today=georgiaToday(now),from=d.openFrom>today?d.openFrom:today;
 const nights=rentalNights(from,d.openUntil);
 return nights>0&&nights>d.blockedDates.filter(date=>date>=from&&date<d.openUntil).length;
}
export function rentalCost(d:RentalDetails,nights:number) {
 const lodgingMinor=d.nightlyMinor*nights+(d.oneTimeFeeMinor??0);
 const depositMinor=d.depositMinor??0;
 return {lodgingMinor,depositMinor,dueMinor:lodgingMinor+depositMinor};
}
