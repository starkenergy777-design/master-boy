import crypto from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {AccountingError,periodBounds,profitShareMinor,netPay,MAX_MINOR} from './model.js';
export type Sql=Pick<Pool,'query'>|Pick<PoolClient,'query'>;
export async function audit(sql:Sql,actor:string,action:string,target:string){
 await sql.query('INSERT INTO masterboy_accounting.audit(id,actor,action,target) VALUES($1,$2,$3,$4)',[crypto.randomUUID(),actor,action,target]);
}
export async function tx<T>(pool:Pool,fn:(sql:PoolClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
export async function openPeriod(sql:Sql,period:string){await sql.query("INSERT INTO masterboy_accounting.periods(period,state) VALUES($1,'OPEN') ON CONFLICT DO NOTHING",[period]);const p=(await sql.query('SELECT * FROM masterboy_accounting.periods WHERE period=$1 FOR UPDATE',[period])).rows[0];if(p?.state!=='OPEN')throw new AccountingError('PERIOD_CLOSED',409);return p;}
export async function employees(sql:Sql){
 const {rows}=await sql.query(`SELECT u.id,u.roles::text[] AS roles,u.admin_share_percent,s.code AS alias,a.last4,a.version,a.verified_version
 FROM public.users u LEFT JOIN masterboy_staff.aliases s ON s.user_id=u.id
 LEFT JOIN masterboy_accounting.accounts a ON a.user_id=u.id
 WHERE u.status='ACTIVE' AND ('ADMIN'=ANY(u.roles::text[]) OR 'SUPER_ADMIN'=ANY(u.roles::text[]) OR 'ACCOUNTANT'=ANY(u.roles::text[])) ORDER BY u.created_at,u.id`);
 return rows.map(r=>({id:r.id,role:r.roles.includes('SUPER_ADMIN')?'SUPER_ADMIN':r.roles.includes('ACCOUNTANT')?'ACCOUNTANT':'ADMIN',
 nickname:r.roles.includes('SUPER_ADMIN')?'Master Boy':r.alias??'Staff '+String(r.id).slice(-6),sharePercent:r.roles.includes('ACCOUNTANT')?20:r.admin_share_percent==null?null:Number(r.admin_share_percent),
 last4:r.last4??null,verified:!!r.version&&r.version===r.verified_version}));
}
// Read independent product ledgers without touching their original rows or fields containing personal details.
// The observed period groups by creation date (not settlement or recognition date). Refund totals are cumulative.
const SOURCES=[
 {table:'public.payment_intents',sql:`SELECT 'craftsman' AS category,coalesce(provider_checkout->>'kind','UNCLASSIFIED') AS product,
 count(*) AS orders,sum(amount_minor::bigint) AS gross,sum(COALESCE((provider_checkout->>'verifiedRefundMinor')::bigint,0)) AS refunds
 FROM public.payment_intents WHERE provider_checkout->>'environment'='live' AND provider='prov-bog' AND status='SUCCEEDED'
 AND provider_transaction_id IS NOT NULL AND amount_minor>0 AND created_at >= $1::date AND created_at < $2::date GROUP BY 2`},
 {table:'masterboy_restaurant_top15.orders',sql:`SELECT 'restaurant' AS category,'top15' AS product,count(*) AS orders,sum(gross_minor::bigint) AS gross,sum(refunded_minor::bigint) AS refunds FROM masterboy_restaurant_top15.orders WHERE environment='live' AND bank_id IS NOT NULL AND gross_minor>0 AND state IN ('ACTIVE','EXPIRED','REFUNDED','REVIEW','STALE') AND created_at >= $1::date AND created_at < $2::date`},
 {table:'masterboy_restaurant_top15.registration_orders',sql:`SELECT 'restaurant' AS category,'registration' AS product,count(*) AS orders,sum(settled_minor::bigint) AS gross,sum(refunded_minor::bigint) AS refunds FROM masterboy_restaurant_top15.registration_orders WHERE environment='live' AND bank_id IS NOT NULL AND settled_minor>0 AND created_at >= $1::date AND created_at < $2::date`},
 {table:'masterboy_card_color.orders',sql:`SELECT kind AS category,'color' AS product,count(*) AS orders,sum(gross_minor::bigint) AS gross,sum(refunded_minor::bigint) AS refunds FROM masterboy_card_color.orders WHERE environment='live' AND bank_id IS NOT NULL AND gross_minor>0 AND created_at >= $1::date AND created_at < $2::date GROUP BY kind`},
 {table:'masterboy_events.orders',sql:`SELECT kind AS category,product,count(*) AS orders,sum(settled_minor::bigint) AS gross,sum(refunded_minor::bigint) AS refunds FROM masterboy_events.orders WHERE environment='live' AND bank_id IS NOT NULL AND settled_minor>0 AND created_at >= $1::date AND created_at < $2::date GROUP BY kind,product`}
];
const asInt=(v:unknown)=>{const n=Number(v??0);if(!Number.isSafeInteger(n))throw new AccountingError('AMOUNT_OUT_OF_RANGE',409);return n;};
export async function report(sql:Sql,period:string){
 const bounds=periodBounds(period), missing:string[]=[], observedReceipts:any[]=[];
 // Source rows can have refund/settlement updates in later months, therefore never close from these totals.
 for(const source of SOURCES){
  const present=(await sql.query('SELECT to_regclass($1) IS NOT NULL AS present',[source.table])).rows[0]?.present;
  if(!present){missing.push(source.table);continue;}
  const {rows}=await sql.query(source.sql,[bounds.from,bounds.to]);
  for(const r of rows)if(asInt(r.orders)>0)observedReceipts.push({category:r.category,product:r.product,orders:asInt(r.orders),grossMinor:asInt(r.gross),refundMinor:asInt(r.refunds)});
 }
 const periodRow=(await sql.query('SELECT state,approved_basis_minor,source_snapshot,closed_at FROM masterboy_accounting.periods WHERE period=$1',[period])).rows[0];
 const totals=(await sql.query(`SELECT COALESCE(sum(amount_minor) FILTER (WHERE credit='REVENUE'),0) AS revenue,
 COALESCE(sum(amount_minor) FILTER (WHERE debit='REVENUE'),0) AS revenue_reversals,
 COALESCE(sum(amount_minor) FILTER(WHERE debit='EXPENSE'),0) AS expense,
 COALESCE(sum(amount_minor) FILTER(WHERE credit='EXPENSE'),0) AS expense_reversals,
 COALESCE(sum(amount_minor) FILTER(WHERE debit='BANK'),0) AS cash_in,
 COALESCE(sum(amount_minor) FILTER(WHERE credit='BANK'),0) AS cash_out
 FROM masterboy_accounting.entries WHERE period=$1`,[period])).rows[0];
 const revenueMinor=asInt(totals.revenue)-asInt(totals.revenue_reversals),expenseMinor=asInt(totals.expense)-asInt(totals.expense_reversals);
 const profitMinor=revenueMinor-expenseMinor;
 const approved=periodRow?.state==='CLOSED'?asInt(periodRow.approved_basis_minor):null;
 const balances=(await sql.query(`SELECT account,SUM(debits) AS debit_minor,SUM(credits) AS credit_minor FROM (
 SELECT debit AS account,amount_minor AS debits,0::bigint AS credits FROM masterboy_accounting.entries WHERE date < $1::date
 UNION ALL SELECT credit,0::bigint,amount_minor FROM masterboy_accounting.entries WHERE date < $1::date
 ) a GROUP BY account ORDER BY account`,[bounds.to])).rows.map(r=>({account:r.account,debitMinor:asInt(r.debit_minor),creditMinor:asInt(r.credit_minor),balanceMinor:asInt(r.debit_minor)-asInt(r.credit_minor)}));
 const {rows:payroll}=await sql.query('SELECT user_id,kind,gross_minor,withholding_minor,pension_minor,rule_reference FROM masterboy_accounting.payroll WHERE period=$1 ORDER BY user_id',[period]);
 return {period,balances,periodState:periodRow?.state??'OPEN',observedReceipts,missingSources:missing,observedReceiptsProvisional:true,recognizedRevenueMinor:revenueMinor,recognizedExpenseMinor:expenseMinor,provisionalProfitMinor:profitMinor,cashInMinor:asInt(totals.cash_in),cashOutMinor:asInt(totals.cash_out),approvedBasisMinor:approved,suggestedAccountantShareMinor:profitShareMinor(profitMinor),accountantShareMinor:approved===null?null:profitShareMinor(approved),payroll:payroll.map(r=>({userId:r.user_id,kind:r.kind,grossMinor:asInt(r.gross_minor),taxMinor:asInt(r.withholding_minor),pensionMinor:asInt(r.pension_minor),netMinor:netPay(asInt(r.gross_minor),asInt(r.withholding_minor),asInt(r.pension_minor)),ruleReference:r.rule_reference})),snapshot:periodRow?.source_snapshot??null,closedAt:periodRow?.closed_at??null};
}
export async function assertCurrentFinanceRole(sql:Sql,id:string,superOnly=false){const r=(await sql.query('SELECT roles::text[] AS roles,status FROM public.users WHERE id=$1 FOR SHARE',[id])).rows[0];if(!r||r.status!=='ACTIVE'||!(r.roles.includes('SUPER_ADMIN')||(!superOnly&&r.roles.length===1&&r.roles[0]==='ACCOUNTANT')))throw new AccountingError('FORBIDDEN',403);return r.roles as string[];}
export async function verifyBatchRecipients(sql:Sql,payload:any){for(const line of payload.lines??[]){if(!line.userId)continue;const a=(await sql.query(`SELECT a.version,a.verified_version,u.status,u.roles::text[] roles FROM masterboy_accounting.accounts a JOIN public.users u ON u.id=a.user_id WHERE a.user_id=$1 FOR SHARE OF a,u`,[line.userId])).rows[0];if(!a||a.status!=='ACTIVE'||!a.roles.some((r:string)=>['ADMIN','ACCOUNTANT','SUPER_ADMIN'].includes(r))||a.version!==line.accountVersion||a.verified_version!==a.version)throw new AccountingError('RECIPIENT_CHANGED',409);}}
