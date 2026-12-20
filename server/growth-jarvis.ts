import {readGrowthSnapshot} from './growth-analytics.js';
import {storage} from './storage.js';
import {db} from './db.js';
import type {Language} from './types.js';
export const growthAnalyticsIntent=(q:string)=>/აქტიური ხელოს|რამდენ.{0,24}(ხელოსან|რესტორან|საცხობ|დაბლოკილ|პროფილ)|total craftsmen|how many.{0,25}(craftsmen|restaurants|users)|сколько.{0,24}(мастер|ресторан|пользовател)|ნახვებ|ვიზიტებ|კლიკ|დაწკაპუნ|შემოსავალ|რამდენ.{0,24}(შემოვიდა|ეწვია|ნახა|მომხმარებელ|ძებნ|შეკვეთ)|რეგისტრაციებ|საიტ.{0,18}(შეჯამ|ანგარიშ|მაჩვენებ)|გაყიდვებ|გადახდების რაოდენ|page views|clicks|revenue|site report|signups|registrations|просмотр|клик|выручк|продаж|ანალიტიკ|სტატისტიკ|ვიზიტორ|მონახულ|ტრაფიკ|კონვერსი|მოთხოვნა.{0,20}ქალაქ|უშედეგო.{0,20}ძიებ|ძებნ(?:ის|აში).{0,24}(?:შედეგ|რაოდენ|მაჩვენებელ)|რეგისტრაციის.{0,24}(?:ეტაპ|შეცდომ|მაჩვენებელ|რაოდენ)|რამდენ.{0,30}(?:დარეგისტრირდ|მოძებნ|დააჭირ|დარეკ|გადაიხად)|მარკეტინგ|რატომ.{0,30}(?:არ მოდიან|არ რეგისტრირდ|არ ყიდულობ)|analytics|statistics|traffic|visitor|visits|conversion|funnel|marketing|search demand|empty searches|registration errors|how many.{0,30}(?:registered|searched|clicked|paid)|аналитик|статистик|трафик|посещени|посетител|конверси|воронк|маркетинг|спрос|пуст.{0,15}поиск|ошиб.{0,20}регистрац/i.test(q);
export function growthPeriod(q:string){return /(?:დღეს|დღევანდელ|today|сегодня)/i.test(q)?1:/(?:30\s*(?:დღ|day|дн)|თვე|month|месяц)/i.test(q)?30:7;}
export const growthAgentGuidance='dashboard gives current totals, independent of the selected period. totalRevenueGEL is the sum of successful platform payment intents, not net profit or verified live-only sales. Growth analytics is freshly read for verified ADMIN and SUPER_ADMIN only. It contains aggregate browser-days (one observed browser per event per Georgia day, not unique humans), source/step/search/contact-click data and current supply and positive LIVE order counts. Clicks do not confirm calls or sales. Data collection begins at startedAt; do not infer earlier zero or claim missing rates. A search combination breakdown is limited to the top 100. Do not invent causes from correlations; distinguish confirmed orders from observed registration responses. If available=false, state measurement could not be verified. Never disclose or infer individual browser identity, visitor IP, password, financial credentials, private staff activity or data outside the verified role.';
export async function growthForStaff(role:string,question:string,lang:Language){
 if(role!=='ADMIN'&&role!=='SUPER_ADMIN')return undefined;
 if(!growthAnalyticsIntent(question))return undefined;
 const profiles=[...db.craftsmen.values()];
 const registered=profiles.filter(c=>c.status!=='DELETED');
 const blocked=registered.filter(c=>c.status==='BLOCKED').length;
 const dashboard={
   registeredCraftsmen:registered.length,unblockedCraftsmen:registered.length-blocked,
   deletedCraftsmen:profiles.length-registered.length,blockedCraftsmen:blocked,
   activeCraftsmen:registered.filter(c=>c.status==='ACTIVE').length,
   activeTop15Slots:db.getActiveTop15Memberships().length,
   ...(role==='SUPER_ADMIN'?{totalRevenueGEL:[...db.paymentIntents.values()].filter(p=>p.status==='SUCCEEDED').reduce((n,p)=>n+p.amountMinor,0)/100,
   activeSessions:db.sessions.size,
   configLocked:db.configLock.locked,configLockedUntil:db.configLock.lockedUntil}:{}),
   totalDisputes:db.aiReports.filter(r=>r.type==='DISPUTE').length
 };
 try{
  return {available:true,dashboard,measurementUnit:'observed browser-days (Asia/Tbilisi), not individual people',capturedAt:new Date().toISOString(),
   ...await readGrowthSnapshot(storage.extensionDatabase(),db,growthPeriod(question),lang,process.env.RESTAURANTS_ENABLED==='true')};
 }catch{return {available:false,dashboard,capturedAt:new Date().toISOString()};}
}
