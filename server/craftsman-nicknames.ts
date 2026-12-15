// Human names stay unchanged. ASCII handles containing a digit/underscore are
// nicknames; compare case-insensitively in every existing write transaction.
export const isCraftsmanNickname=(name:unknown):name is string=>typeof name==='string'&&/^[a-z][a-z0-9_]{2,31}$/i.test(name.trim())&&/[0-9_]/.test(name);
export class NicknameTaken extends Error { readonly code='NICKNAME_TAKEN'; }
export async function nicknameTaken(sql:{query:(...args:any[])=>Promise<any>},name:string,owner='') {
  const result=await sql.query(`SELECT 1 FROM public.craftsmen WHERE lower(btrim(name))=lower(btrim($1)) AND id<>$2
    UNION ALL SELECT 1 FROM public.payment_intents WHERE status='PENDING'
      AND lower(btrim(provider_checkout->'registration'->'craftsman'->>'name'))=lower(btrim($1))
      AND provider_checkout->'registration'->'craftsman'->>'id'<>$2 LIMIT 1`,[name,owner]);
  return result.rows.length>0;
}
export async function assertNicknameAvailable(sql:{query:(...args:any[])=>Promise<any>},name:string,owner:string) {
  if(!isCraftsmanNickname(name))return;
  await sql.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['masterboy:nickname:'+name.trim().toLowerCase()]);
  const own=await sql.query('SELECT name FROM public.craftsmen WHERE id=$1',[owner]);
  if(own.rows[0]?.name?.trim().toLowerCase()===name.trim().toLowerCase())return;
  if(await nicknameTaken(sql,name,owner))throw new NicknameTaken('This nickname is taken. Choose another.');
}
