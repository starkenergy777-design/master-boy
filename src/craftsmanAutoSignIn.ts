// Browser-native password manager only. The app never persists passwords,
// credential objects or bearer tokens. The local marker identifies the explicitly
// opted-in account, not a credential, and cannot authorize an API request.
const markerKey='mb_craftsman_auto_signin_v1';
type Marker={userId:string;loginDigest:string};
type PasswordEntry=Credential&{id:string;password:string};
type CredentialConstructor=new(input:{id:string;password:string})=>PasswordEntry;
type PasswordCredentialOptions=CredentialRequestOptions&{password:true};
let revision=0;
const craftsmanOnly=(user:{roles?:string[];id?:string}|null|undefined)=>user?.roles?.length===1&&user.roles[0]==='CRAFTSMAN';
function constructor():CredentialConstructor|undefined{
  if(typeof window==='undefined'||!window.isSecureContext)return undefined;
  return (window as unknown as {PasswordCredential?:CredentialConstructor}).PasswordCredential;
}
export function supportsCraftsmanAutoSignIn(){
  return Boolean(constructor()&&typeof navigator.credentials?.store==='function'&&typeof navigator.credentials?.get==='function'&&typeof navigator.credentials?.preventSilentAccess==='function'&&crypto?.subtle);
}
function marker():Marker|null{
  try{const value=JSON.parse(localStorage.getItem(markerKey)??'null');return value&&typeof value.userId==='string'&&value.userId.length<=128&&/^[0-9a-f]{64}$/.test(value.loginDigest)?value:null;}catch{return null;}
}
export function rememberedCraftsman(user?:{id:string;roles:string[]}) {
  const value=marker();
  return Boolean(value&&(!user||craftsmanOnly(user)&&value.userId===user.id));
}
async function digest(id:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function forgetCraftsmanAutoSignIn(explicitLogout=false){
  revision++;
  try{localStorage.removeItem(markerKey);}catch{}
  if(explicitLogout&&typeof navigator!=='undefined')try{void navigator.credentials?.preventSilentAccess?.().catch(()=>{});}catch{}
}
export async function offerCraftsmanAutoSignIn(user:{id:string;roles:string[]},phone:string,password:string,optedIn:boolean){
  forgetCraftsmanAutoSignIn();
  if(!optedIn||!craftsmanOnly(user)||!supportsCraftsmanAutoSignIn())return;
  const current=revision;
  const PasswordCredential=constructor()!;
  try{
    // Native Chrome UI and password-manager settings control actual storage.
    await navigator.credentials.store(new PasswordCredential({id:phone,password}));
    if(current!==revision)return;
    const loginDigest=await digest(phone);
    if(current===revision)localStorage.setItem(markerKey,JSON.stringify({userId:user.id,loginDigest}));
  }catch{/* unsupported/declined native storage never blocks a successful login */}
}
export async function getRememberedCraftsmanCredential(signal?:AbortSignal):Promise<{phone:string;password:string;userId:string}|null>{
  const saved=marker();const current=revision;
  if(!saved||!supportsCraftsmanAutoSignIn()||signal?.aborted)return null;
  try{
    const selected=await navigator.credentials.get({password:true,mediation:'silent',signal} as PasswordCredentialOptions) as PasswordEntry|null;
    if(signal?.aborted||current!==revision||!selected||selected.type!=='password'||typeof selected.id!=='string'||typeof selected.password!=='string'||!selected.password||selected.password.length>1024)return null;
    const matches=await digest(selected.id)===saved.loginDigest;
    const latest=marker();
    if(!matches||signal?.aborted||current!==revision||latest?.userId!==saved.userId||latest?.loginDigest!==saved.loginDigest)return null;
    return {phone:selected.id,password:selected.password,userId:saved.userId};
  }catch{return null;}
}
