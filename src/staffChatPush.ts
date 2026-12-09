import {api} from './api.js';

export const staffChatPath='staff-chat';
const route='/admin/staff-chat/push';
const notificationTag='masterboy-staff-chat';
type Badge = {setAppBadge?: () => Promise<void>; clearAppBadge?: () => Promise<void>};
export const supportsStaffPush = () =>
  typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;

export function staffChatOpenedFromPush() {
  return new URLSearchParams(location.search).get('open')===staffChatPath;
}
export function clearStaffChatLink() {
  if(!staffChatOpenedFromPush())return;
  const url=new URL(location.href);url.searchParams.delete('open');
  window.history.replaceState(window.history.state,'',url);
}

export async function staffPushStatus() {
  return api.request<{unread:boolean}>(route,{signal:AbortSignal.timeout(10000)});
}
export function readStaffPushThrough(id:string) {
  return api.request<{unread:boolean}>(route+'/read',{method:'POST',body:JSON.stringify({id}),signal:AbortSignal.timeout(10000)});
}
async function readyServiceWorker() {
  // Browsers that cannot activate the existing worker must not leave the button spinning.
  let timer:ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([navigator.serviceWorker.ready,
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('SERVICE_WORKER_TIMEOUT')),8000);})]);
  }finally{clearTimeout(timer!);}
}
export async function reflectStaffBadge(unread:boolean) {
  const nav=navigator as Navigator & Badge;
  try { if(unread)await nav.setAppBadge?.();else await nav.clearAppBadge?.(); }catch{/* automatic launcher badge or in-app indicator */}
  if(!unread && 'serviceWorker' in navigator)try{
    const reg=await navigator.serviceWorker.getRegistration();
    (await reg?.getNotifications({tag:notificationTag}))?.forEach(n=>n.close());
  }catch{/* notification already dismissed */}
}
export async function currentStaffPush() {
  if(!supportsStaffPush()||Notification.permission!=='granted')return false;
  return !!(await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription());
}
export async function enableStaffPush() {
  if(!supportsStaffPush())throw Error('UNSUPPORTED');
  // Apple requires the native permission prompt within a direct user gesture.
  const permit=await Notification.requestPermission();
  if(permit!=='granted')throw Error('DENIED');
  const [{key},reg]=await Promise.all([api.request<{key:string}>(route+'/key',{method:'POST',signal:AbortSignal.timeout(10000)}),readyServiceWorker()]);
  const binary=atob(key.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(key.length/4)*4,'='));
  const applicationServerKey=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const existing=await reg.pushManager.getSubscription();
  const subscription=existing??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
  try{
    await api.request(route+'/subscribe',{method:'POST',body:JSON.stringify({subscription:subscription.toJSON()}),signal:AbortSignal.timeout(10000)});
  }catch(error){
    if(!existing)await subscription.unsubscribe().catch(()=>null);
    throw error;
  }
}
export async function disableStaffPush() {
  if(!supportsStaffPush())return;
  const sub=await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if(!sub)return;
  const remove=api.request(route+'/unsubscribe',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint}),signal:AbortSignal.timeout(4000)});
  // Browser-side revocation remains effective even if staff access was just revoked.
  const [server, local]=await Promise.allSettled([remove,sub.unsubscribe()]);
  await reflectStaffBadge(false);
  if(server.status==='rejected'&&local.status==='rejected')throw Error('UNSUBSCRIBE_FAILED');
}
