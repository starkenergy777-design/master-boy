import {db} from '../db.js';
import {storage} from '../storage.js';

// Publish the memory changes within the same queue used by runtime persistence.
// A retired writer cannot run the SQL function, and rollback leaves memory alone.
export async function expireRestaurantRegistrations() {
  if(process.env.RESTAURANTS_ENABLED!=='true'||!storage.getStatus().databaseConfigured)return;
  await storage.withRuntimeWriteLock(async()=>{
    const pool=storage.extensionDatabase();
    if(!(await pool.query("SELECT to_regprocedure('public.expire_one_restaurant_registration()') IS NOT NULL AS ready")).rows[0]?.ready)return;
    for(let i=0;i<10;i++){
      const client=await pool.connect();
      let row:{owner_id:string;retained:boolean;replacement_phone:string|null}|undefined;
      try{
        await client.query('BEGIN');
        row=(await client.query('SELECT * FROM public.expire_one_restaurant_registration()')).rows[0];
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);throw error;}
      finally{client.release();}
      if(!row)return;
      const current=db.users.get(row.owner_id);
      if(row.retained){
        // Keep only the anonymized FK anchor in the existing snapshot store.
        db.users.set(row.owner_id,{id:row.owner_id,createdAt:current?.createdAt??new Date().toISOString(),phone:row.replacement_phone!,password:'',roles:[],status:'DELETED'});
        for(const [token,session] of db.sessions)if(session.userId===row.owner_id)db.sessions.delete(token);
      }else{
        db.forgetDeletedAccount(new Set(),new Set([row.owner_id]));
      }
    }
  });
}
