import {useEffect,useRef,useState} from 'react';
import {portalCopy} from '../restaurants/portalCopy.js';
import {coordinatesFromMapsLink} from '../../server/restaurants/mapsLocation.js';
import {restaurantDirections} from '../restaurants/catalog.js';
import type {Language} from '../types.js';
import {parseRentalDetails,rentalRegions,type RentalDetails} from '../../server/shared/holiday-rental.js';
export type RentalDraft={region:string;settlement:string;latitude:string;longitude:string;mapsUrl:string;locationMode:'coords'|'map';nightly:string;oneTimeFee:string;deposit:string;openFrom:string;openUntil:string;blocked:string};
export const rentalDraft=(r?:RentalDetails):RentalDraft=>({region:r?.region??'',settlement:r?.settlement??'',latitude:r?String(r.latitude):'',longitude:r?String(r.longitude):'',mapsUrl:'',locationMode:r?'coords':'map',nightly:r?String(r.nightlyMinor/100):'',oneTimeFee:r?String((r.oneTimeFeeMinor??0)/100):'0',deposit:r?String((r.depositMinor??0)/100):'0',openFrom:r?.openFrom??'',openUntil:r?.openUntil??'',blocked:r?.blockedDates?.join(', ')??''});
export function prepareRental(d:RentalDraft) {
 if(![d.nightly,d.oneTimeFee,d.deposit].every(v=>/^\d{1,6}(?:\.\d{1,2})?$/.test(v.trim())))return null;
 if(d.locationMode==='coords'&&(!d.latitude.trim()||!d.longitude.trim()))return null;
 return parseRentalDetails({...d.locationMode==='map'?{mapsUrl:d.mapsUrl}:{latitude:Number(d.latitude),longitude:Number(d.longitude)},region:d.region,settlement:d.settlement,nightlyMinor:Math.round(Number(d.nightly)*100),oneTimeFeeMinor:Math.round(Number(d.oneTimeFee)*100),depositMinor:Math.round(Number(d.deposit)*100),openFrom:d.openFrom,openUntil:d.openUntil,blockedDates:d.blocked.split(/[,\s]+/).filter(Boolean)});
}
export const rentalCopy={
 ka:{region:'რეგიონი',settlement:'ქალაქი / სოფელი / კურორტი',nightly:'ფასი ერთ ღამეზე (₾)',from:'თავისუფალია თარიღიდან',until:'გასვლის ბოლო შესაძლო თარიღი',blocked:'დაკავებული ღამეები (თარიღები YYYY-MM-DD, მძიმით)',choose:'აირჩიე რეგიონი',guests:'სტუმრები',arrival:'შესვლა',departure:'გასვლა',max:'მაქსიმალური ფასი (₾/ღამე)',total:'საცხოვრებლის სრული ღირებულება (დეპოზიტის გარეშე)',oneTimeFee:'ერთჯერადი სავალდებულო საფასური (₾)',deposit:'დასაბრუნებელი დეპოზიტი (₾)',due:'ჯამი დეპოზიტის ჩათვლით',confirm:'თავისუფალი თარიღები და საბოლოო პირობები დაადასტურეთ გამქირავებელთან.',invalid:'შეამოწმე რეგიონისა და კოორდინატების შესაბამისობა, ფასები და თარიღები.',anchor:'უახლოესი ქალაქი (პლატფორმის ტარიფისთვის)'},
 ru:{region:'Регион',settlement:'Город / село / курорт',nightly:'Цена за ночь (₾)',from:'Свободно с',until:'Последняя возможная дата выезда',blocked:'Занятые ночи (YYYY-MM-DD через запятую)',choose:'Выберите регион',guests:'Гости',arrival:'Заезд',departure:'Выезд',max:'Максимум (₾/ночь)',total:'Полная стоимость проживания без депозита',oneTimeFee:'Обязательный разовый сбор (₾)',deposit:'Возвратный депозит (₾)',due:'Итого с депозитом',confirm:'Уточните свободные даты и окончательные условия у арендодателя.',invalid:'Проверьте регион, координаты, цену и даты.',anchor:'Ближайший город (для тарифа платформы)'},
 en:{region:'Region',settlement:'City / village / resort',nightly:'Price per night (₾)',from:'Available from',until:'Last possible checkout date',blocked:'Occupied nights (YYYY-MM-DD, comma separated)',choose:'Choose region',guests:'Guests',arrival:'Check-in',departure:'Check-out',max:'Maximum price (₾/night)',total:'Total accommodation price (excluding deposit)',oneTimeFee:'Required one-time fee (₾)',deposit:'Refundable deposit (₾)',due:'Total including deposit',confirm:'Confirm availability and final conditions directly with the host.',invalid:'Check the region, matching coordinates, price and dates.',anchor:'Nearest city (for platform fee)'},
} as const;
export const regionName=(id:string,lang:Language)=>rentalRegions.find(r=>r[0]===id)?.[lang==='ka'?1:lang==='ru'?2:3]??id;
export function RentalFields({lang,value,onChange,className}:{lang:Language;value:RentalDraft;onChange:(value:RentalDraft)=>void;className:string}) {
 const [locating,setLocating]=useState(false),[locationError,setLocationError]=useState(false);
 const current=useRef({value,onChange});current.current={value,onChange};
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const t=rentalCopy[lang],geo=portalCopy[lang],change=(key:keyof RentalDraft,v:string)=>onChange({...value,[key]:v});
 const pair=value.locationMode==='map'?coordinatesFromMapsLink(value.mapsUrl):value.latitude.trim()&&value.longitude.trim()?[Number(value.latitude),Number(value.longitude)]:null;
 const map=pair?restaurantDirections({latitude:pair[0],longitude:pair[1]}):null;
 function gps(){
  if(!navigator.geolocation){setLocationError(true);return;}
  setLocating(true);setLocationError(false);
  navigator.geolocation.getCurrentPosition(({coords})=>{if(!alive.current)return;setLocating(false);current.current.onChange({...current.current.value,locationMode:'coords',latitude:String(coords.latitude),longitude:String(coords.longitude)});},()=>{if(!alive.current)return;setLocating(false);setLocationError(true);},{enableHighAccuracy:false,timeout:10000,maximumAge:0});
 }
 return <div className="grid min-w-0 gap-2 sm:grid-cols-2">
  <label>{t.region}<select name="rental-region" className={className} required value={value.region} onChange={e=>change('region',e.target.value)}><option value="">{t.choose}</option>{rentalRegions.map(r=><option key={r[0]} value={r[0]}>{regionName(r[0],lang)}</option>)}</select></label>
  <label>{t.settlement}<input name="rental-settlement" className={className} maxLength={120} required value={value.settlement} onChange={e=>change('settlement',e.target.value)}/></label>
  <fieldset className="grid gap-2 sm:col-span-2">
   <legend>{geo.locationHelp}</legend>
   <div className="flex flex-wrap gap-2">
    <button type="button" aria-pressed={value.locationMode==='map'} className={className} onClick={()=>change('locationMode','map')}>{geo.mapsMethod}</button>
    <button type="button" aria-pressed={value.locationMode==='coords'} className={className} onClick={()=>onChange({...value,locationMode:'coords',...(map&&pair?{latitude:String(pair[0]),longitude:String(pair[1])}:{})})}>{geo.manualLocation}</button>
    <button type="button" disabled={locating} className={className} onClick={gps}>{geo.currentLocation}</button>
   </div>
   {value.locationMode==='map'?<label>{geo.mapsMethod}<input name="rental-mapsUrl" className={className} required type="url" maxLength={2048} value={value.mapsUrl} onChange={e=>change('mapsUrl',e.target.value)}/><small>{geo.mapsHelp}</small></label>:<>
    <label>{geo.latitude}<input name="rental-latitude" className={className} required type="number" min="-90" max="90" step="any" value={value.latitude} onChange={e=>change('latitude',e.target.value)}/></label>
    <label>{geo.longitude}<input name="rental-longitude" className={className} required type="number" min="-180" max="180" step="any" value={value.longitude} onChange={e=>change('longitude',e.target.value)}/></label>
   </>}
   {locationError&&<p role="alert">{geo.locationDenied}</p>}
   {map&&<a href={map} target="_blank" rel="noopener noreferrer">{geo.previewMap}</a>}
  </fieldset>
  <small className="sm:col-span-2"><a href="https://www.geoboundaries.org/" target="_blank" rel="noopener noreferrer">geoBoundaries / Wikimedia · CC BY 3.0</a></small>
  <RentalPricingFields lang={lang} value={value} className={className} onChange={onChange}/>
 </div>;
}

export function RentalPricingFields({lang,value,onChange,className}:{lang:Language;value:RentalDraft;onChange:(value:RentalDraft)=>void;className:string}){
 const t=rentalCopy[lang],change=(key:keyof RentalDraft,v:string)=>onChange({...value,[key]:v});
 return <div className="grid gap-2 sm:grid-cols-2 sm:col-span-2">
  <label>{t.nightly}<input name="rental-nightly" className={className} required type="number" min="0.01" max="100000" step="0.01" value={value.nightly} onChange={e=>change('nightly',e.target.value)}/></label>
  <label>{t.oneTimeFee}<input name="rental-oneTimeFee" className={className} required type="number" min="0" max="100000" step="0.01" value={value.oneTimeFee} onChange={e=>change('oneTimeFee',e.target.value)}/></label>
  <label>{t.deposit}<input name="rental-deposit" className={className} required type="number" min="0" max="100000" step="0.01" value={value.deposit} onChange={e=>change('deposit',e.target.value)}/></label>
  <label>{t.from}<input name="rental-openFrom" className={className} required type="date" value={value.openFrom} onChange={e=>change('openFrom',e.target.value)}/></label>
  <label>{t.until}<input name="rental-openUntil" className={className} required type="date" min={value.openFrom||undefined} value={value.openUntil} onChange={e=>change('openUntil',e.target.value)}/></label>
  <label className="sm:col-span-2">{t.blocked}<textarea name="rental-blocked" className={className} maxLength={4380} value={value.blocked} onChange={e=>change('blocked',e.target.value)}/></label>
 </div>;
}
