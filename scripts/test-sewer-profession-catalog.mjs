// Local PostgreSQL fixture: no real DB, SMS, or payments.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
process.env.NODE_ENV='test';
for(const key of ['DATABASE_URL','SUPABASE_DB_URL'])delete process.env[key];
const {db}=await import('../server/db.ts');
const {StorageService}=await import('../server/storage.ts');
const {apiRouter}=await import('../server/routes.ts');
const {getProfessionDisplayNumber}=await import('../src/components/ProfessionPicker.tsx');
const {default:express}=await import('express');
const id='prof-sewer-cleaning';
const names={ka:'კანალიზაციის გაწმენდა',ru:'Прочистка канализации',en:'Sewer cleaning'};
const prior={ka:'კანალიზაციის გაწმენდის სპეციალისტი',ru:'Специалист по прочистке канализации',en:'Sewer cleaning specialist'};
const expectedFirst=['prof-electrician','prof-plumber',id,'prof-ac','prof-gas-water-heater','prof-heating','prof-masonry'];
const verify=(entries)=>{assert.equal(entries.length,32);assert.equal(new Set(entries.map(p=>p.id)).size,32);assert.deepEqual(entries.slice(0,7).map(p=>p.id),expectedFirst);assert.deepEqual(entries.find(p=>p.id===id).name,names);assert.equal(getProfessionDisplayNumber(entries,id),'03');};
verify(db.professions);
const fallback=structuredClone(db.professions);
const pg=await PGlite.create();let listener;
try {
  await pg.exec('CREATE TABLE professions(id text PRIMARY KEY,name_ka text,name_ru text,name_en text,display_order int,is_active boolean);CREATE TABLE cities(id text,name_ka text,name_ru text,name_en text,is_active boolean,lat float,lng float,display_order int);CREATE TABLE existing_memberships(profession_id text REFERENCES professions(id),amount_minor int);');
  for(const [i,p] of [...fallback].reverse().entries()) {const n=p.id===id?prior:p.name;await pg.query('INSERT INTO professions VALUES($1,$2,$3,$4,$5,true)',[p.id,n.ka,n.ru,n.en,i+1]);}
  await pg.query('INSERT INTO existing_memberships VALUES($1,500)',[id]);
  const old=(await pg.query('SELECT * FROM professions ORDER BY id')).rows;
  const sql=await readFile(new URL('../migrations/20261225000100_sewer_cleaning_label.sql',import.meta.url),'utf8');
  await pg.exec(sql);await pg.exec(sql);
  const latest=(await pg.query('SELECT * FROM professions ORDER BY id')).rows;
  assert.deepEqual(latest,old.map(p=>p.id===id?{...p,name_ka:names.ka,name_ru:names.ru,name_en:names.en}:p));
  assert.deepEqual((await pg.query('SELECT * FROM existing_memberships')).rows,[{profession_id:id,amount_minor:500}]);
  const storage=new StorageService();storage.pool={query:(...args)=>pg.query(...args)};
  const catalog=await storage.loadCatalogs();verify(catalog.professions);assert.deepEqual(catalog.professions,fallback);
  db.professions=catalog.professions;
  const app=express();app.use('/api/v1',apiRouter);listener=app.listen(0,'127.0.0.1');await new Promise(r=>listener.once('listening',r));
  for(const lang of ['ka','ru','en']){const res=await fetch(`http://127.0.0.1:${listener.address().port}/api/v1/professions`,{headers:{'Accept-Language':lang}});assert.equal(res.status,200);const rows=await res.json();assert.equal(rows.length,32);assert.deepEqual(rows.slice(0,7).map(p=>p.id),expectedFirst);assert.equal(rows[2].name,names[lang]);assert.equal(getProfessionDisplayNumber(rows,id),'03');}
  console.log('PASS: fallback + database catalog + API in all 3 languages, 03 position, 32 preserved IDs, migration idempotence and existing membership preservation.');
} finally {db.professions=fallback;if(listener)await new Promise(r=>listener.close(r));await pg.close();}
