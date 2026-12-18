import {readGrowthSnapshot} from './growth-analytics.js';
import {storage} from './storage.js';
import {db} from './db.js';
import type {Language} from './types.js';
export const growthAnalyticsIntent=(q:string)=>/ანალიტიკ|სტატისტიკ|ვიზიტორ|მონახულ|ტრაფიკ|კონვერსი|მოთხოვნა.{0,20}ქალაქ|უშედეგო.{0,20}ძიებ|ძებნ(?:ის|აში).{0,24}(?:შედეგ|რაოდენ|მაჩვენებელ)|რეგისტრაციის.{0,24}(?:ეტაპ|შეცდომ|მაჩვენებელ|რაოდენ)|რამდენ.{0,30}(?:დარეგისტრირდ|მოძებნ|დააჭირ|დარეკ|გადაიხად)|მარკეტინგ|რატომ.{0,30}(?:არ მოდიან|არ რეგისტრირდ|არ ყიდულობ)|analytics|statistics|traffic|visitor|visits|conversion|funnel|marketing|search demand|empty searches|registration errors|how many.{0,30}(?:registered|searched|clicked|paid)|аналитик|статистик|трафик|посещени|посетител|конверси|воронк|маркетинг|спрос|пуст.{0,15}поиск|ошиб.{0,20}регистрац/i.test(q);
export function growthPeriod(q:string){return /(?:დღეს|დღევანდელ|today|сегодня)/i.test(q)?1:/(?:30\s*(?:დღ|day|дн)|თვე|month|месяц)/i.test(q)?30:7;}
export const growthAgentGuidance='Growth analytics is freshly read for verified ADMIN and SUPER_ADMIN only. It contains aggregate browser-days (one observed browser per event per Georgia day, not unique humans), source/step/search/contact-click data and current supply and positive LIVE order counts. Clicks do not confirm calls or sales. Data collection begins at startedAt; do not infer earlier zero or claim missing rates. A search combination breakdown is limited to the top 100. Do not invent causes from correlations; distinguish confirmed orders from observed registration responses. If available=false, state measurement could not be verified. Never disclose or infer individual browser identity, visitor IP, password, financial credentials, private staff activity or data outside the verified role.';
export async function growthForStaff(role:string,question:string,lang:Language){
 if(role!=='ADMIN'&&role!=='SUPER_ADMIN')return undefined;
 if(!growthAnalyticsIntent(question))return undefined;
 try{
  return {available:true,measurementUnit:'observed browser-days (Asia/Tbilisi), not individual people',capturedAt:new Date().toISOString(),
   ...await readGrowthSnapshot(storage.extensionDatabase(),db,growthPeriod(question),lang,process.env.RESTAURANTS_ENABLED==='true')};
 }catch{return {available:false,capturedAt:new Date().toISOString()};}
}
