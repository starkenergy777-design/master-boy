import type {Pool,PoolClient} from 'pg';
import type {ColorKind} from './card-color.js';
const schema='masterboy_card_color';
type Query=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
// Safe read-only decoration: missing optional schema or database outage must
// never break ordinary search or affect its ordering.
export async function highlightedIds(q:Query,kind:ColorKind,ids:string[]):Promise<Set<string>>{
 if(!ids.length)return new Set();
 try{
  const {rows}=await q.query(`SELECT membership_id FROM ${schema}.grants WHERE kind=$1 AND enabled AND membership_id=ANY($2::text[])
  UNION SELECT membership_id FROM ${schema}.orders WHERE kind=$1 AND state='PAID' AND membership_id=ANY($2::text[])`,[kind,ids]);
  return new Set(rows.map(r=>r.membership_id));
 }catch{return new Set();}
}
