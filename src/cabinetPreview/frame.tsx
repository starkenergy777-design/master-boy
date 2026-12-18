import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../index.css';
import {AdminDashboard} from '../screens/AdminDashboard.js';
import {CraftsmanDashboard} from '../screens/CraftsmanDashboard.js';
import {RestaurantOwnerCabinet} from '../restaurants/RestaurantOwnerCabinet.js';
import {RestaurantAdminPanel} from '../restaurants/RestaurantAdminPanel.js';
import {Top15Screen} from '../screens/Top15Screen.js';
import {SupportChatScreen} from '../screens/SupportChatScreen.js';
import {FinancialTermsScreen} from '../screens/FinancialTermsScreen.js';
import {cities,demoCraftUser,demoStaff,language as lang} from './fixtures.js';

// No access to the parent's service worker. StaffGroupChat's own listener is inert here.
Object.defineProperty(navigator,'serviceWorker',{value:undefined});
const role=document.documentElement.dataset.role;
const message={ka:'მხოლოდ სანახავი რეჟიმი. ცვლილება ან გადახდა არ შესრულდება.',ru:'Только просмотр. Изменения и платежи не выполняются.',en:'View only. No changes or payments are performed.'}[lang];
// Links (including tel:) and file inputs are not part of viewing. Native submissions are blocked.
function preventInteraction(event:Event){
 const target=event.target instanceof Element?event.target:null;
 if(event.type==='submit'||target?.closest('a[href],input[type=file]')){
   event.preventDefault();event.stopImmediatePropagation();
   document.dispatchEvent(new Event('cabinet-demo-blocked'));
 }
}
document.addEventListener('click',preventInteraction,true);
document.addEventListener('submit',preventInteraction,true);

function Preview(){
 const [page,setPage]=useState<'cabinet'|'top15'|'chat'|'terms'>('cabinet');
 const [previous,setPrevious]=useState<'cabinet'|'top15'>('cabinet');
 const [notice,setNotice]=useState(false);
 useEffect(()=>{const alert=()=>setNotice(true);document.addEventListener('cabinet-demo-blocked',alert);return()=>document.removeEventListener('cabinet-demo-blocked',alert);},[]);
 function terms(from:'cabinet'|'top15'){setPrevious(from);setPage('terms');}
 const leave=()=>{setPage('cabinet');setNotice(true);};
 return <div className="mb-application min-h-screen bg-slate-950 text-slate-100">
  <div className="mb-site-frame w-full min-w-0 min-h-screen bg-slate-950">
   {notice&&<p role="status" className="sticky top-0 z-50 border border-amber-500 bg-slate-950 p-3 text-amber-300">{message}</p>}
   {role==='admin'?<AdminDashboard lang={lang} currentUser={demoStaff} onOpenSuperAdmin={leave} onUserUpdated={leave} onBack={leave} restaurantPanel={<RestaurantAdminPanel cities={cities} lang={lang} canManageFinances={false}/>}/>
   :role==='restaurant'?<RestaurantOwnerCabinet lang={lang} cities={cities} onBack={leave} onLogout={leave}/>
   :role==='craftsman'?page==='top15'?<Top15Screen lang={lang} onBack={()=>setPage('cabinet')} onSuccess={leave} onOpenFinancialTerms={()=>terms('top15')}/>
   :page==='chat'?<SupportChatScreen lang={lang} onBack={()=>setPage('cabinet')}/>
   :page==='terms'?<FinancialTermsScreen lang={lang} onBack={()=>setPage(previous)}/>
   :<CraftsmanDashboard lang={lang} currentUser={demoCraftUser} onOpenTop15Purchase={()=>setPage('top15')} onOpenSupportChat={()=>setPage('chat')} onOpenFinancialTerms={()=>terms('cabinet')} onLogout={leave} onBack={leave}/>
   :<p role="alert">{message}</p>}
  </div>
 </div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
