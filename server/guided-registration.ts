import {createHash, randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import {activateFreeOffer, Top15OfferError} from './top15-offers.js';
import type {Craftsman, Top15Membership, Top15OfferSnapshot} from './types.js';
import {FINANCIAL_TERMS_VERSION} from './financial.js';

// Opaque, short-lived workflow tickets contain no profile or authentication data.
// A browser boolean is never sufficient to enter the automatic activation path.
export class GuidedRegistrationError extends Error {
  constructor(public code:string, public status=409) { super(code); }
}
export type GuidedTicket = {id:string; cityId:string; professionId:string; offer:Top15OfferSnapshot|null; amountMinor:number; checkoutBinding?:string; expires:number; busy:boolean; finished:boolean};
export type GuidedOutcome = {status:'ACTIVATED'|'NOT_ACTIVATED'; reason?:string; membershipId?:string; expiresAt?:string};
export const guidedReceiptId = (value:string) => createHash('sha256').update('jarvis-registration\0'+value).digest('hex');
export const validGuidedToken = (value:unknown):value is string => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
export function createGuidedTickets(now=Date.now) {
  const tickets=new Map<string,GuidedTicket>();
  return {
    issue(cityId:string,professionId:string,offer:Top15OfferSnapshot|null,amountMinor=0) {
      for(const [key,ticket] of tickets) if(ticket.expires<=now()) tickets.delete(key);
      if(tickets.size>=2000) throw new GuidedRegistrationError('GUIDED_UNAVAILABLE',503);
      const token=randomBytes(32).toString('hex');
      tickets.set(token,{id:guidedReceiptId(token),cityId,professionId,offer,amountMinor,expires:now()+30*60*1000,busy:false,finished:false});
      return token;
    },
    acquire(value:unknown) {
      const ticket=validGuidedToken(value)?tickets.get(value):undefined;
      if(!ticket || ticket.expires<=now()) throw new GuidedRegistrationError('GUIDED_EXPIRED');
      if(ticket.finished) throw new GuidedRegistrationError('GUIDED_COMPLETED');
      if(ticket.busy) throw new GuidedRegistrationError('GUIDED_IN_PROGRESS');
      ticket.busy=true;
      return ticket;
    },
  };
}

// Called only after the existing registration INSERTs, in their transaction.
// Failure to activate an optional promotion must never roll back the account.
export async function finishGuidedRegistration(sql:PoolClient,ticket:GuidedTicket,c:Craftsman,acceptTop15:boolean) {
  const price=await sql.query("SELECT standard_listing_price_minor FROM public.system_config WHERE id='global_config' FOR SHARE");
  if(!price.rows.length || Number(price.rows[0].standard_listing_price_minor)!==0) throw new GuidedRegistrationError('GUIDED_REGISTRATION_PRICE_CHANGED');
  let membership:Top15Membership|undefined;
  let outcome:GuidedOutcome={status:'NOT_ACTIVATED',reason:!acceptTop15?'TERMS_NOT_ACCEPTED':!ticket.offer?'NO_FREE_OFFER':'ACTIVATION_UNAVAILABLE'};
  if(acceptTop15 && ticket.offer) {
    await sql.query('SAVEPOINT guided_top15');
    try {
      membership=await activateFreeOffer(sql,c.userId,c.id,c.cityId,c.professionId,ticket.offer);
      outcome={status:'ACTIVATED',membershipId:membership.id,expiresAt:membership.expiresAt};
      await sql.query('RELEASE SAVEPOINT guided_top15');
    } catch(error) {
      await sql.query('ROLLBACK TO SAVEPOINT guided_top15');
      await sql.query('RELEASE SAVEPOINT guided_top15');
      // A SQL/provider fault is an unknown activation result, never a guessed reason.
      outcome={status:'NOT_ACTIVATED',reason:error instanceof Top15OfferError?error.code:'ACTIVATION_UNAVAILABLE'};
    }
  }
  await sql.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,metadata,created_at)
    VALUES($1,'USER',$2,'GUIDED_REGISTRATION_COMPLETED','GUIDED_REGISTRATION',$3,$4::jsonb,now())`,
    [ticket.id,c.userId,c.id,JSON.stringify({registrationTermsVersion:FINANCIAL_TERMS_VERSION,top15TermsAccepted:acceptTop15,outcome})]);
  return {outcome,membership};
}

export async function readGuidedOutcome(sql:Pick<PoolClient,'query'>,token:string,userId?:string):Promise<GuidedOutcome|null> {
  const result=await sql.query(`SELECT metadata->'outcome' AS outcome FROM public.audit_logs
    WHERE target_type='GUIDED_REGISTRATION' AND ${userId?'actor_id=$1':'id=$1'} ORDER BY created_at DESC LIMIT 1`,[userId||guidedReceiptId(token)]);
  return result.rows[0]?.outcome || null;
}
