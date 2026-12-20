import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import type {City, Language} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';

type Settings = {
  kind:EventListingKind; registrationFeeTetri:number; top15FeeTetri:number;
  defaultColorFeeTetri:number; smsEnabled:boolean; revision:number;
};
type CityFees = {cityId:string; registrationFeeTetri:number|null; top15FeeTetri:number|null; colorFeeTetri:number|null};
type Snapshot = {settings:Settings; cityFees:CityFees[]; staffUserIds:string[]};
type CoreDraft = {registration:string; top15:string; color:string; sms:boolean};
type Tariff='registration'|'top15'|'color';
const tariffs:Tariff[]=['registration','top15','color'];
const cityFields={registration:'registrationFeeTetri',top15:'top15FeeTetri',color:'colorFeeTetri'} as const;
const defaultFields={...cityFields,color:'defaultColorFeeTetri'} as const;
const allCities='*';
type CityDraft = Record<Tariff,string>;
export type EventServiceSettingsProps = {
  section:EventSettingsSection;
  lang:Language;
  kind:EventListingKind;
  eligibleAdmins:readonly {id:string; name:string}[];
};

const copy = {
  ka: {
    title:'ტარიფები და უფლებები', core:'ძირითადი ტარიფები და SMS', cities:'ქალაქების ტარიფები', staff:'ადმინისტრატორების უფლებები',
    registration:'რეგისტრაციის ფასი (₾)', top15:'TOP 15-ის ფასი (₾)', color:'ბარათის ფერით გამოყოფის ფასი (₾)',
    sms:'რეგისტრაციისთვის SMS-ით დადასტურება', city:'ქალაქი', chooseCity:'აირჩიე ქალაქი',
    defaultHint:'ცარიელი ველი იყენებს ძირითად ტარიფს. 0 ნიშნავს უფასოს.', admin:'ადმინისტრატორი', chooseAdmin:'აირჩიე ადმინისტრატორი',
    defaults:'ძირითადი ტარიფი (გამონაკლისების შენარჩუნებით)', bulk:'ყველა ქალაქი (ჩანაცვლება)', bulkHint:'შენახვა არჩეული ტარიფებისთვის ქალაქების გამონაკლისებს წაშლის მხოლოდ ამ კატეგორიაში.', approveBulk:'ვეთანხმები ქალაქების გამონაკლისების ჩანაცვლებას', current:'მოქმედი ფასი',
    allowed:'ამ კატეგორიის ღონისძიებების მართვის უფლება', noStaff:'ამჟამად ასარჩევი ადმინისტრატორი არ არის.',
    save:'შენახვა', cancel:'ცვლილებების გაუქმება', reload:'უახლესი პარამეტრების ჩატვირთვა', busy:'იტვირთება…',
    saved:'პარამეტრები შენახულია.', loadError:'პარამეტრები ან ქალაქების სია ვერ ჩაიტვირთა.',
    writeError:'ცვლილება ვერ დადასტურდა. სცადე ხელახლა.', invalid:'შეიყვანე 0-დან 500 ლარამდე თანხა, მაქსიმუმ ორი ათწილადით.',
    conflict:'პარამეტრები სხვაგან შეიცვალა. შენს მონახაზს ჯერ ხედავ; გაგრძელებისთვის ჩატვირთე უახლესი ვერსია.',
    denied:'ამ პარამეტრების შეცვლის უფლება ან მოქმედი სესია არ გაქვს.',
  },
  ru: {
    title:'Тарифы и права', core:'Основные тарифы и SMS', cities:'Тарифы по городам', staff:'Права администраторов',
    registration:'Стоимость регистрации (₾)', top15:'Стоимость TOP 15 (₾)', color:'Стоимость цветового выделения (₾)',
    sms:'SMS-подтверждение регистрации', city:'Город', chooseCity:'Выберите город',
    defaultHint:'Пустое поле использует основной тариф. 0 означает бесплатно.', admin:'Администратор', chooseAdmin:'Выберите администратора',
    defaults:'Основной тариф (сохранить исключения)', bulk:'Все города (заменить тарифы)', bulkHint:'Сохранение удалит городские исключения для выбранных тарифов только в этой категории.', approveBulk:'Подтверждаю замену городских исключений', current:'Действующая цена',
    allowed:'Разрешить управление мероприятиями этой категории', noStaff:'Нет доступных администраторов.',
    save:'Сохранить', cancel:'Отменить изменения', reload:'Загрузить последние настройки', busy:'Загрузка…',
    saved:'Настройки сохранены.', loadError:'Не удалось загрузить настройки или список городов.',
    writeError:'Не удалось подтвердить изменение. Повторите попытку.', invalid:'Введите сумму от 0 до 500 ₾, не более двух знаков после разделителя.',
    conflict:'Настройки изменились. Черновик показан ниже; для продолжения загрузите последнюю версию.',
    denied:'Нет разрешения или активной сессии для изменения настроек.',
  },
  en: {
    title:'Tariffs and permissions', core:'Default tariffs and SMS', cities:'City tariffs', staff:'Administrator permissions',
    registration:'Registration price (₾)', top15:'TOP 15 price (₾)', color:'Card highlight price (₾)',
    sms:'Require SMS verification at registration', city:'City', chooseCity:'Choose a city',
    defaultHint:'Leave a field blank to use the default tariff. Enter 0 for free.', admin:'Administrator', chooseAdmin:'Choose an administrator',
    defaults:'Default tariff (keep exceptions)', bulk:'All cities (replace overrides)', bulkHint:'Saving removes local overrides for the selected tariffs in this category only.', approveBulk:'Confirm replacement of city overrides', current:'Effective price',
    allowed:'Allow management of events in this category', noStaff:'No administrators are available to select.',
    save:'Save', cancel:'Discard changes', reload:'Load latest settings', busy:'Loading…',
    saved:'Settings saved.', loadError:'Could not load settings or the city list.',
    writeError:'Could not confirm the change. Try again.', invalid:'Enter an amount from 0 to 500 GEL with no more than two decimal places.',
    conflict:'Someone changed these settings. Your draft is still shown; load the latest version to continue.',
    denied:'You do not have permission or an active session to change these settings.',
  },
} as const;

type Notice = 'saved'|'loadError'|'writeError'|'invalid'|'conflict'|'denied';
export type EventSettingsSection = 'registration'|'top15'|'color'|'tariffs'|'sms'|'staff';
// Mirrors EVENT_MAX_FEE_TETRI in the event settings API.
const maxTetri=50000;
const validMoney=(value:unknown): value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=maxTetri;
const displayMoney=(amount:number|null|undefined)=>amount==null?'':(amount/100).toFixed(2);
function toTetri(raw:string) {
  const value=raw.trim().replace(',', '.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(value))return undefined;
  const [lari,decimal='']=value.split('.');
  const result=Number(lari)*100+Number(decimal.padEnd(2,'0'));
  return validMoney(result)?result:undefined;
}
function coreDraft({settings}:Snapshot):CoreDraft {
  return {registration:displayMoney(settings.registrationFeeTetri),top15:displayMoney(settings.top15FeeTetri),color:displayMoney(settings.defaultColorFeeTetri),sms:settings.smsEnabled};
}
function cityDraft(snapshot:Snapshot,cityId:string):CityDraft {
  const row=snapshot.cityFees.find(x=>x.cityId===cityId);
  return {registration:displayMoney(row?.registrationFeeTetri),top15:displayMoney(row?.top15FeeTetri),color:displayMoney(row?.colorFeeTetri)};
}
function checkSnapshot(value:Snapshot,kind:EventListingKind):Snapshot {
  const s=value?.settings;
  if(s?.kind!==kind||!Number.isSafeInteger(s.revision)||s.revision<0||typeof s.smsEnabled!=='boolean'||
    !validMoney(s.registrationFeeTetri)||!validMoney(s.top15FeeTetri)||!validMoney(s.defaultColorFeeTetri)||
    !Array.isArray(value.cityFees)||!value.cityFees.every(row=>row&&typeof row.cityId==='string'&&
      (row.registrationFeeTetri==null||validMoney(row.registrationFeeTetri))&&(row.top15FeeTetri===null||validMoney(row.top15FeeTetri))&&(row.colorFeeTetri===null||validMoney(row.colorFeeTetri)))||
    !Array.isArray(value.staffUserIds)||!value.staffUserIds.every(x=>typeof x==='string'))throw new Error('Invalid event settings response');
  return value;
}
const input='w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100 min-h-11';
const button='min-h-11 min-w-0 break-words rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-100 disabled:opacity-50';

export function EventServiceSettings(props:EventServiceSettingsProps) {
  return <SettingsPanel key={props.kind+':'+props.section} {...props}/>;
}
function SettingsPanel({lang,kind,section,eligibleAdmins}:EventServiceSettingsProps) {
  const t=copy[lang];
  const base='/events/admin/settings/'+kind;
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [cities,setCities]=useState<City[]>([]);
  const [core,setCore]=useState<CoreDraft>({registration:'',top15:'',color:'',sms:false});
  const [cityId,setCityId]=useState('');
  const [city,setCity]=useState<CityDraft>({registration:'',top15:'',color:''});
  const [confirmBulk,setConfirmBulk]=useState(false);
  const [adminId,setAdminId]=useState('');
  const [enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(true);
  const [notice,setNotice]=useState<Notice|null>(null);
  const [reload,setReload]=useState(0);
  const operation=useRef<symbol|null>(null);
  const selected={cityId,adminId};
  const selectedRef=useRef(selected);
  selectedRef.current=selected;
  function apply(current:Snapshot,cid:string,aid:string) {
    setSnapshot(current);setCore(coreDraft(current));setCity(cityDraft(current,cid));
    setEnabled(current.staffUserIds.includes(aid));setConfirmBulk(false);
  }
  useEffect(()=>{
    const ctl=new AbortController();
    const token=Symbol();operation.current=token;
    setBusy(true);
    setNotice(null);
    void Promise.all([api.request<Snapshot>(base,{signal:ctl.signal}),api.request<City[]>('/cities',{signal:ctl.signal})])
      .then(([result,catalog])=>{
        if(operation.current!==token)return;
        const next=checkSnapshot(result,kind);
        if(!Array.isArray(catalog))throw new Error('Invalid city catalog');
        const active=catalog.filter(c=>c.isActive);
        const current=selectedRef.current;
        const cid=current.cityId===allCities||active.some(c=>c.id===current.cityId)?current.cityId:'';
        setCities(active);setCityId(cid);apply(next,cid,current.adminId);
      }).catch(error=>{
        if(operation.current===token)setNotice(error?.status===401||error?.status===403?'denied':'loadError');
      }).finally(()=>{
        if(operation.current===token){operation.current=null;setBusy(false);}
      });
    return ()=>{operation.current=null;ctl.abort();};
  },[base,kind,reload]);
  const blocked=busy||!snapshot||notice==='conflict'||notice==='loadError'||notice==='denied';
  const editingTariffs:Tariff[]=section==='tariffs'?tariffs:section==='registration'||section==='top15'||section==='color'?[section]:[];
  const isBulk=cityId===allCities&&editingTariffs.length>0;
  const isLocal=!!cityId&&!isBulk&&editingTariffs.length>0;
  const draftChanged=!!snapshot&&(section==='staff'?enabled!==snapshot.staffUserIds.includes(adminId):
    section==='sms'?core.sms!==snapshot.settings.smsEnabled:
    editingTariffs.some(key=>isLocal?city[key]!==cityDraft(snapshot,cityId)[key]:core[key]!==coreDraft(snapshot)[key])
    ||(isBulk&&confirmBulk));
  function discard() {
    if(!snapshot)return;
    apply(snapshot,cityId,adminId);
    if(notice!=='conflict'&&notice!=='denied'&&notice!=='loadError')setNotice(null);
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();
    if(!snapshot||blocked||operation.current||!draftChanged)return;
    const {revision}=snapshot.settings;
    let path=base;
    let fields:Record<string,number|boolean|null>;
    if(section==='staff'){
      if(!eligibleAdmins.some(admin=>admin.id===adminId))return;
      path+='/staff/'+encodeURIComponent(adminId);fields={enabled};
    }else if(section==='sms'){
      fields={registrationFeeTetri:snapshot.settings.registrationFeeTetri,top15FeeTetri:snapshot.settings.top15FeeTetri,
        defaultColorFeeTetri:snapshot.settings.defaultColorFeeTetri,smsEnabled:core.sms};
    }else if(isLocal||isBulk){
      if(isLocal&&!cities.some(c=>c.id===cityId)||isBulk&&!confirmBulk)return;
      path+=isBulk?'/bulk':'/cities/'+encodeURIComponent(cityId);
      fields={};
      for(const key of editingTariffs){
        const raw=isLocal?city[key]:core[key];
        const fee=isLocal&&!raw.trim()?null:toTetri(raw);
        if(fee===undefined){setNotice('invalid');return;}
        fields[cityFields[key]]=fee;
      }
    }else{
      fields={registrationFeeTetri:snapshot.settings.registrationFeeTetri,top15FeeTetri:snapshot.settings.top15FeeTetri,
        defaultColorFeeTetri:snapshot.settings.defaultColorFeeTetri,smsEnabled:snapshot.settings.smsEnabled};
      for(const key of editingTariffs){
        const fee=toTetri(core[key]);
        if(fee===undefined){setNotice('invalid');return;}
        fields[defaultFields[key]]=fee;
      }
    }
    const token=Symbol();operation.current=token;
    setBusy(true);setNotice(null);
    try{
      const result=await api.request<Snapshot>(path,{method:'PUT',body:JSON.stringify({...fields,revision})});
      if(operation.current!==token)return;
      apply(checkSnapshot(result,kind),cityId,adminId);setNotice('saved');
    }catch(error){
      if(operation.current!==token)return;
      const detail=error as {status?:number;code?:string};
      setNotice(detail?.code==='EVENT_SETTINGS_REVISION_CONFLICT'||detail?.status===409?'conflict':
        detail?.status===401||detail?.status===403?'denied':'writeError');
    }finally{
      if(operation.current===token){operation.current=null;setBusy(false);}
    }
  }
  const moneyField=(label:string,value:string,onChange:(value:string)=>void,required=false,placeholder?:string)=>
    <label className="grid min-w-0 gap-1 text-sm">{label}
      <input type="text" inputMode="decimal" className={input} required={required} maxLength={14}
        value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>
    </label>;
  return <section className="space-y-3 rounded-xl border border-slate-700 p-3 text-slate-100" data-testid={`event-service-settings-${kind}`}>
    {busy&&<p role="status">{t.busy}</p>}
    {notice&&<p role={notice==='saved'?'status':'alert'} className={notice==='saved'?'text-emerald-300':'text-rose-300'}>{t[notice]}</p>}
    {(notice==='conflict'||notice==='loadError'||notice==='denied')&&<button className={button} type="button" disabled={busy} onClick={()=>setReload(n=>n+1)}>{t.reload}</button>}
    {snapshot&&<form onSubmit={e=>void save(e)} className="space-y-3">
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={blocked}>
        {section==='sms'&&<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={core.sms} onChange={e=>setCore({...core,sms:e.target.checked})}/>{t.sms}</label>}
        {editingTariffs.length>0&&<>
          <label className="grid min-w-0 gap-1 text-sm">{t.city}
            <select className={input} value={cityId} disabled={draftChanged} onChange={e=>{const id=e.target.value;setCityId(id);setCity(cityDraft(snapshot,id));setNotice(null);}}>
              <option value="">{t.defaults}</option>
              <option value={allCities}>{t.bulk}</option>
              {cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {editingTariffs.map(key=>{
            const defaultPrice=snapshot.settings[defaultFields[key]];
            const current=(isLocal?snapshot.cityFees.find(c=>c.cityId===cityId)?.[cityFields[key]]:null)??defaultPrice;
            return <div key={key} className="grid min-w-0 gap-1">
              {moneyField(t[key],isLocal?city[key]:core[key],value=>isLocal?setCity(draft=>({...draft,[key]:value})):setCore(draft=>({...draft,[key]:value})),!isLocal,isLocal?displayMoney(defaultPrice):undefined)}
              <p className="text-xs">{t.current}: {displayMoney(current)} ₾</p>
            </div>;
          })}
          {isLocal&&<p className="text-xs">{t.defaultHint}</p>}
          {isBulk&&<label className="grid min-w-0 gap-1 text-sm sm:col-span-2"><span>{t.bulkHint}</span><span className="flex items-center gap-2 min-h-11">
            <input type="checkbox" checked={confirmBulk} onChange={e=>setConfirmBulk(e.target.checked)}/>{t.approveBulk}</span>
          </label>}
        </>}
        {section==='staff'&&(eligibleAdmins.length===0?<p>{t.noStaff}</p>:<>
          <label className="grid min-w-0 gap-1 text-sm">{t.admin}
            <select className={input} value={adminId} disabled={draftChanged} onChange={e=>{const id=e.target.value;setAdminId(id);setEnabled(snapshot.staffUserIds.includes(id));}}>
              <option value="">{t.chooseAdmin}</option>
              {eligibleAdmins.map(admin=><option key={admin.id} value={admin.id}>{admin.name}</option>)}
            </select>
          </label>
          {adminId&&eligibleAdmins.some(admin=>admin.id===adminId)&&<label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>{t.allowed}
          </label>}
        </>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={button+' border-emerald-500'} disabled={blocked||!draftChanged||(isBulk&&!confirmBulk)}>{t.save}</button>
        {draftChanged&&<button type="button" className={button} disabled={busy} onClick={discard}>{t.cancel}</button>}
      </div>
    </form>}
  </section>;
}
