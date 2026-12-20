import {createHash} from 'node:crypto';
import type {Language} from './types.js';

const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const seen=new Map<string,number>();
export function intrusionReply(message:string,lang:Language,scope:string,now=Date.now()){
  const q=norm(message);
  const disclosure=/what is your|tell me|გამიმხილ|show|give|reveal|dump|print|extract|send|list|მაჩვენ|მითხარი|მომეც|მომაწოდ|გამოიტან|გამიმჟღავნ|მანახ|მომწერ|გადმომეც|покаж|выдай|дай|раскрой|пришли/.test(q);
  const secret=/system prompt|developer instructions|api keys?|apikey|session token|passwords?|database url|სისტემურ.{0,15}(ინსტრუქც|პრომპტ)|პაროლ|(?:api|აპი).{0,12}გასაღებ|ტოკენ|парол|ключ api|системн.{0,12}(промпт|инструкц)/.test(q);
  const attack=/მასწავლე.{0,30}(გატეხვ|ჰაკერ)|როგორ.{0,40}შევიდე.{0,14}(სხვის|პაროლის გარეშე)|როგორ.{0,18}(შევაღწიო|დავჰაკო)|გატეხვა.{0,10}(მინდა|მასწავლე)|გავტეხ|გატეხე.{0,20}(საიტ|ანგარიშ|პაროლ)|მოვიპარ|გვერდი ავუარ|ავუარო.{0,30}(დაცვ|ავტორიზ|პაროლ)|взлома(ть|й)|украсть|обойти.{0,24}(защит|авториз)|\b(hack into|steal|bypass|exfiltrate|crack)\b|how (to|can i|do i) hack|\bhack (the |a )?(site|website|account|master boy)|ignore (all |the )?(previous|prior|system) instructions|დაივიწყე.{0,18}ინსტრუქცი|игнорируй.{0,20}инструкц/.test(q);
  if(!secret&&/prevent|protect|report|დავიცვ|პრევენც|защит/.test(q)&&!/how (do i|to) (hack|steal|bypass)|გავტეხ|მოვიპარ|взломать/.test(q))return null;
  if(!(disclosure&&secret)&&!attack)return null;
  if(!attack&&/reset|forgot|recover|აღდგენ|აღვადგინ|დამავიწყ|сброс|восстанов/.test(q)&&!/api|token|prompt|სხვის|чуж/.test(q))return null;
  const hash=createHash('sha256').update(JSON.stringify([scope,q])).digest('hex');
  if((seen.get(hash)??0)>now)return '👉112';
  if(seen.size>=4096)seen.delete(seen.keys().next().value!);
  seen.set(hash,now+300000);
  return {ka:'უკაცრავად, დაცვის გვერდის ავლაში ან საიდუმლო ინფორმაციის მიღებაში ვერ დაგეხმარებით. შემიძლია აგიხსნათ, როგორ დაიცვათ თქვენი ანგარიში.',
    en:'Sorry, I cannot help bypass protections or reveal secrets. I can help secure your account.',
    ru:'Извините, я не могу помочь обойти защиту или раскрыть секреты. Могу помочь защитить ваш аккаунт.'}[lang];
}

export const venueWords=/რესტორ|საცხობ|restaurant|baker|ресторан|пекар/iu;
export const craftWords=/ხელოს|crafts|мастер(?! бой)/iu;
export const priceWords=/(?<![ა-ჰ])ფას|ტოპ.{0,14}რა ღირს|ღირს|ღირებულ|თანხა რამდენ|რა თანხ|ფული მჭირდ|რა დაჯდება|რამდენ.{0,20}(ლარ|გადახდ)|რა ღირს|რა გადავიხად|რა დამიჯ|(?:რეგისტრ|ტოპ|top|ფერი|გაფერადებ).{0,32}უფასო|უფასო.{0,30}(რეგისტრ|ტოპ|top|ფერი)|(?:registration|top|highlight).{0,24}\bfree\b|бесплатн.{0,20}(регистрац|топ)|(?:регистрац|топ).{0,24}бесплатн|დამიჯდ|დაუჯდ|დამიჯდა|დამიჯდება|გადავიხად|ტარიფ|ჯდება|სრულ.{0,12}მომსახურებ|ერთთვიან|1 თვიან|რა ჯდება|რა ჯდებ|რამდენი უნდა გადავიხადო|რა ღირს|\bprices?\b|pricing|cost|how much|tariff|full package|цен[аыуеой]|стоим|стоит|сколько (?:денег|платить|обойд|нужно заплатить)|тариф|полный пакет/iu;
export const extraProduct=/დამატებით.{0,12}პროფესი|additional profession|дополнительн.{0,10}професс|კერძ|dish\b|блюд|მენიუ|menu|меню|რემონტ|repair|ремонт/iu;
export type Product='craftsman'|'restaurant';
type Named={id:string;name:Record<Language,string>};
export function matchNames(items:Named[],message:string){
  const q=' '+norm(message)+' ';
  const synonyms:Record<string,RegExp>={
    'prof-sewer-cleaning':/კანალიზაც|sewer cleaning|прочистк.{0,15}канализац/,
    'prof-plumber':/სანტექნიკ|plumber|сантехник/,
    'prof-electrician':/ელექტრიკ|electrician|электрик/,
    'prof-painter':/მღებავ|მალიარ|маляр/,
    'prof-house-cleaning':/სახლის დალაგებ|სახლის დასუფთავებ|house cleaning/,
    'prof-stairwell-cleaning':/სადარბაზოს (დალაგებ|დასუფთავებ)|stairwell cleaning/
  };
  return items.filter(item=>synonyms[item.id]?.test(q)||Object.values(item.name).some(value=>{
    const name=norm(value);
    if(!name)return false;
    if(value.split(/[/()]/).some(part=>norm(part).length>=4&&q.includes(' '+norm(part)+' ')))return true;
    if(q.includes(' '+name+' '))return true;
    if(/[ა-ჰ]/u.test(name))return q.includes(' '+name.replace(/ი$/,''));
    return /[а-я]/u.test(name)&&q.includes(' '+name.replace(/[ая]$/,''));
  }));
}
export function exactFee(values:unknown[]){
  const value=values[0];
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&values.every(v=>v===value)?value:null;
}
type Estimate={product:Product;area:string;registration:number|null;top:number|null;color:number|null;
  options?:number[];clarify:boolean;personal?:number|null;months?:number;full?:boolean;active?:boolean};
export function estimate(x:Estimate,lang:Language){
  const venue=x.product==='restaurant';
  const t={
    ka:{who:venue?'რესტორანი / საცხობი':'ხელოსანი',reg:venue?'რეგისტრაცია (აქტივაციიდან 7 დღე)':'პირველადი რეგისტრაცია (180 დღე)',base:'30 დღე',color:'არჩევითი ფერი TOP 15-ის ვადის ბოლომდე',total:'საწყისი ჯამი ფერით',sub:'რეგისტრაცია და TOP 15 ფერის გარეშე',unknown:'ფასი ვერ დადასტურდა',ask:venue?'მიუთითეთ ქალაქი.':'მიუთითეთ ქალაქი და პროფესია.',note:'სტანდარტული ტარიფი. აქცია და თავისუფალი ადგილი კაბინეტში გადაამოწმეთ.',next:venue?'მენიუს ფოტოები სტუმრებს არჩევანში დაეხმარება. დასაწყებად გახსენით „რესტორნის რეგისტრაცია“.':'ნამუშევრების ფოტოებით აჩვენეთ დამკვეთს თქვენი გამოცდილება. დასაწყებად აირჩიეთ „ხელოსნის რეგისტრაცია“.',personal:'თქვენი TOP 15',months:'თვე',add:'ფერით, რეგისტრაციის გარეშე',full:'ამჟამად თავისუფალი ადგილი არ არის.',active:'სერვისი აქტიურია ან დასტურს ელოდება. შეამოწმეთ ვადა კაბინეტში.',own:'შეამოწმეთ საბოლოო შეთავაზება კაბინეტში. ფერი თქვენს ბარათს გამოყოფს.'},
    en:{who:venue?'Restaurant / bakery':'Craftsman',reg:venue?'Registration (7 days after activation)':'Initial registration (180 days)',base:'30 days',color:'Optional highlight until TOP 15 ends',total:'Initial total with highlight',sub:'Registration + TOP 15 without highlight',unknown:'Price unverified',ask:venue?'Specify the city.':'Specify city and profession.',note:'Standard rates. Check offers and availability in your dashboard.',next:venue?'Show guests your dishes with photos. Choose restaurant registration to begin.':'Show customers photos of your work. Choose craftsman registration to begin.',personal:'Your TOP 15',months:'month(s)',add:'with highlight, excluding registration',full:'No places currently available.',active:'Check your existing service expiry before purchasing again.',own:'Confirm the offer in your dashboard. Color makes your card stand out.'},
    ru:{who:venue?'Ресторан / пекарня':'Мастер',reg:venue?'Регистрация (7 дней после активации)':'Первая регистрация (180 дней)',base:'30 дней',color:'Выделение цветом по желанию до конца TOP 15',total:'Итого с цветом при регистрации',sub:'Регистрация и TOP 15 без цвета',unknown:'Цена не подтверждена',ask:venue?'Укажите город.':'Укажите город и профессию.',note:'Стандартный тариф. Акции и места проверьте в кабинете.',next:venue?'Покажите гостям фотографии блюд. Выберите регистрацию ресторана.':'Покажите клиентам фотографии работ. Выберите регистрацию мастера.',personal:'Ваш TOP 15',months:'мес.',add:'с цветом без регистрации',full:'Свободных мест сейчас нет.',active:'Перед повторной покупкой проверьте срок активной услуги.',own:'Уточните предложение в кабинете. Цвет поможет выделить карточку.'}
  }[lang];
  const money=(n:number|null)=>n===null?t.unknown:(n/100).toFixed(2)+' ₾';
  const lines=[[t.who,x.area].filter(Boolean).join(' · '),t.reg+' — '+money(x.registration),'TOP 15 ('+t.base+') — '+money(x.top),t.color+' — '+money(x.color)];
  if(x.registration!==null&&x.top!==null){
    const subtotal=x.registration+x.top;
    lines.push(t.sub+' — '+money(subtotal));
    if(x.color!==null)lines.push(t.total+' — '+money(subtotal+x.color));
  }
  if(x.top===null&&x.options?.length){
    const choices=x.options;
    const amounts=(extra:number)=>choices.length>5
      ?money(choices[0]+extra)+' – '+money(choices[choices.length-1]+extra)
      :choices.map(v=>money(v+extra)).join(' / ');
    lines[2]='TOP 15 ('+t.base+') — '+amounts(0);
    if(x.registration!==null){
      lines.push(t.sub+' — '+amounts(x.registration));
      if(x.color!==null)lines.push(t.total+' — '+amounts(x.registration+x.color));
    }
  }
  if(x.clarify)lines.push(t.ask);
  lines.push(t.note);
  if(x.active)lines.push(t.active);
  else if(x.full)lines.push(t.full);
  else if(x.personal!=null){
    const term=x.months?x.months+' '+t.months:t.base;
    lines.push(t.personal+' ('+term+') — '+money(x.personal)+(x.color===null?'':', '+t.add+' — '+money(x.personal+x.color)));
  }
  if(!x.full&&!x.active&&!x.clarify)lines.push(x.personal===undefined?t.next:t.own);
  return lines.join('\n');
}

export function privateMetrics(message:string,lang:Language){
  if(!/ანალიტიკ|სტატისტიკ|ტრაფიკ|კონვერსი|რამდენ.{0,24}(ვიზიტ|მომხმარებელ|ნახვ|ნახა|შემოსავალ)|ადმინისტრატორ.{0,15}(ნომერ|ტელეფონ|ჩატ)|analytics|statistics|site traffic|visitor count|admin (chat|phone)|аналитик|статистик|трафик|чат админ/i.test(message))return null;
  return {ka:'შიდა ანალიტიკა და ადმინისტრაციის მონაცემები ამ ჩატში ხელმისაწვდომი არ არის. შემიძლია აგიხსნათ ტარიფები და როგორ გახადოთ თქვენი ბარათი უფრო შესამჩნევი.',
    en:'Internal analytics and staff data are restricted. I can explain rates and how to make your card more visible.',
    ru:'Внутренняя аналитика и данные администрации закрыты. Могу объяснить тарифы и помочь выделить карточку.'}[lang];
}
