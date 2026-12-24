import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  coordinatesFromMapsLink, parseDishInput, parseRestaurantInput, registerRestaurantOwner,
  getOwnedRestaurant, updateOwnedRestaurant, listOwnedDishes, createOwnedDish, updateOwnedDish,
  removeOwnedDish, withOwnedDish, listManagedRestaurants, setManagedRestaurantStatus,
} from '../server/restaurants/owner.js';
import { listRestaurants, listRestaurantDishes } from '../server/restaurants/catalog.js';

assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/@41.9,41.7,17z'),[41.9,41.7]);
assert.equal(parseRestaurantInput({cityId:'a',name:'Name',address:'Street',phone:'555012345',latitude:41,longitude:44,description:'first\nsecond'}).description,'first\nsecond');
assert.equal(parseDishInput({name:'dish',priceTetri:100,description:'first\nsecond'}).description,'first\nsecond');
assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/search/?api=1&query=41.9,41.7'), [41.9,41.7]);
assert.deepEqual(coordinatesFromMapsLink('https://www.google.com/maps/place/Demo/@41.1,41.1,17z/data=!3d41.9!4d41.7'), [41.9,41.7]);
assert.equal(coordinatesFromMapsLink('https://google.com.example.test/maps?q=41.9,41.7'), null);
assert.equal(coordinatesFromMapsLink('https://maps.app.goo.gl/demo'), null);
assert.throws(() => parseRestaurantInput({cityId:'a',name:'Name',address:'Street',phone:'+995555012345',latitude:101,longitude:1}), {code:'INVALID_RESTAURANT_LOCATION'});
assert.throws(() => parseDishInput({name:'dish',priceTetri:1.1}), {code:'INVALID_RESTAURANT_DISH'});

const db = new PGlite();
const sql = file => readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
for (const file of ['001_initial_schema.sql','003_advertisements_schema.sql','004_runtime_storage.sql','20261207143001_restaurant_owners.sql','20261207143100_restaurant_top15.sql','20261224000100_restaurant_business_kind.sql','20261218000300_restaurant_staff_management.sql']) {
  await db.exec((await sql(file)).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
}
await db.exec(`INSERT INTO public.users (id,phone,password_hash,roles) VALUES
  ('staff','+995555010001','placeholder',ARRAY['SUPER_ADMIN']::public.user_role[]),
  ('admin','+995555010099','placeholder',ARRAY['ADMIN']::public.user_role[]),
  ('craft','+995555010002','original',ARRAY['CRAFTSMAN']::public.user_role[]);
  INSERT INTO public.cities (id,name_ka,name_ru,name_en,lat,lng,is_active)
  VALUES ('city1','city','city','city',41.9,41.7,true),('inactive','city','city','city',41.9,41.7,false);
  SET ROLE masterboy_app;`);

// This isolated test runs against the same PostgreSQL engine in WASM. PGlite
// uses one connection; the adapter serializes pool leases, just as a size-1
// pool would. The venue lock is additionally asserted in the issued SQL.
let tail = Promise.resolve();
const queries = [];
const pool = { query: (...args)=>db.query(...args), async connect() {
  let release;
  const prev = tail;
  tail = new Promise(resolve=>{release=resolve;});
  await prev;
  return { query: (query,args)=>{queries.push(query);return db.query(query,args);}, release };
}};
const venue = {businessKind:'RESTAURANT',cityId:'city1',name:'Restaurant A',address:'Street',phone:'+995555012345',latitude:41.9,longitude:41.7,description:''};
const meal = {name:'Meal',description:'Description',priceTetri:200,isAvailable:true,displayOrder:0};
const id1 = {userId:'owner1',restaurantId:'venue1',accountPhone:'+995555010003',passwordHash:'existing-hash-function'};
const id2 = {userId:'owner2',restaurantId:'venue2',accountPhone:'+995555010004',passwordHash:'existing-hash-function'};
try {
  await assert.rejects(registerRestaurantOwner(pool,{...id1,accountPhone:'+995555010002'},venue),{code:'PHONE_ALREADY_ASSIGNED'});
  await assert.rejects(registerRestaurantOwner(pool,id1,{...venue,cityId:'inactive'}),{code:'INVALID_RESTAURANT_CITY'});
  assert.equal((await db.query("select count(*)::int as n from public.users where id='owner1'")).rows[0].n,0,'account rolls back if venue cannot be created');
  assert.equal((await registerRestaurantOwner(pool,id1,{...venue,status:'ACTIVE'})).restaurant.status,'DRAFT');
  assert.equal((await registerRestaurantOwner(pool,id2,{...venue,businessKind:'BAKERY',name:'Bakery B'})).restaurant.status,'DRAFT');
  assert.equal((await db.query("select password_hash,roles::text as roles from public.users where id='craft'")).rows[0].password_hash,'original');
  assert.equal((await listRestaurants(pool,'city1')).restaurants.length,0);
  assert.equal((await getOwnedRestaurant(pool,'owner1')).id,'venue1');
  assert.equal((await getOwnedRestaurant(pool,'owner2')).id,'venue2');
  assert.equal((await getOwnedRestaurant(pool,'owner2')).businessKind,'BAKERY');
  assert.throws(()=>updateOwnedRestaurant(pool,'owner2',{...venue,businessKind:'INVALID'}),{code:'INVALID_RESTAURANT_BUSINESS_KIND'});
  assert.equal((await updateOwnedRestaurant(pool,'owner2',{...venue,businessKind:undefined})).businessKind,'BAKERY');
  await db.exec("BEGIN; SELECT set_config('masterboy.restaurant_owner_id','owner1',true)");
  assert.equal((await db.query("UPDATE public.restaurants SET business_kind='RESTAURANT' WHERE id='venue2' RETURNING id")).rows.length,0);
  await db.exec('ROLLBACK');
  assert.equal((await getOwnedRestaurant(pool,'owner2')).businessKind,'BAKERY');
  await db.exec("BEGIN; SELECT set_config('masterboy.restaurant_owner_id','owner2',true)");
  await assert.rejects(db.query("UPDATE public.restaurants SET business_kind='INVALID' WHERE id='venue2'"),{code:'23514'});
  await db.exec('ROLLBACK');

  await assert.rejects(getOwnedRestaurant(pool,'craft'),{code:'RESTAURANT_OWNER_REQUIRED'});
  await assert.rejects(createOwnedDish(pool,'craft','dish',meal),{code:'RESTAURANT_OWNER_REQUIRED'});
  assert.equal((await updateOwnedRestaurant(pool,'owner1',{...venue,name:'Updated',status:'ACTIVE'})).status,'DRAFT');
  const dish = await createOwnedDish(pool,'owner1','dish', {...meal,photoObjectKey:'injected/photo.webp'});
  assert.equal(dish.photoObjectKey,null);
  await assert.rejects(updateOwnedDish(pool,'owner2','dish',meal),{code:'RESTAURANT_DISH_NOT_FOUND'});
  await assert.rejects(removeOwnedDish(pool,'owner2','dish'),{code:'RESTAURANT_DISH_NOT_FOUND'});
  assert.equal((await listOwnedDishes(pool,'owner2')).length,0);
  assert.deepEqual(await withOwnedDish(pool,'owner1','dish',async (client, row) => {
    const scope = await client.query("SELECT current_setting('masterboy.restaurant_owner_id',true) AS actor");
    assert.equal(scope.rows[0].actor,'owner1');
    return row;
  }),dish);
  await assert.rejects(removeOwnedDish(pool,'owner1','dish',async () => { throw new Error('retirement failed'); }),
    {message:'retirement failed'});
  assert.equal((await listOwnedDishes(pool,'owner1')).length,1);
  await assert.rejects(listManagedRestaurants(pool,'owner1'),{code:'RESTAURANT_REVIEW_FORBIDDEN'});
  await assert.rejects(setManagedRestaurantStatus(pool,'owner1','venue1','ACTIVE'),{code:'RESTAURANT_REVIEW_FORBIDDEN'});
  await assert.rejects(db.query("SELECT * FROM public.review_masterboy_restaurant('owner1','venue1','ACTIVE')"),{code:'42501'});
  await assert.rejects(db.query("UPDATE public.restaurants SET status='ACTIVE' WHERE id='venue1'"),{code:'42501'});
  assert.equal((await listManagedRestaurants(pool,'staff')).total,2);
  assert.equal((await listManagedRestaurants(pool,'admin')).total,2);
  assert.deepEqual((await listManagedRestaurants(pool,'admin')).statusCounts,{active:0,draft:2,blocked:0});
  assert.equal((await setManagedRestaurantStatus(pool,'admin','venue1','ACTIVE')).status,'ACTIVE');
  assert.equal((await setManagedRestaurantStatus(pool,'staff','venue1','ACTIVE')).status,'ACTIVE');
  await assert.rejects(updateOwnedRestaurant(pool,'owner1',{...venue,cityId:'inactive'}),
    {code:'REVIEW_REQUIRED_TO_CHANGE_RESTAURANT_CITY'});
  assert.equal((await listRestaurants(pool,'city1')).restaurants.length,1);
  assert.equal((await listRestaurantDishes(pool,'venue1')).length,1);
  await updateOwnedDish(pool,'owner1','dish',{...meal,isAvailable:false});
  assert.equal((await listRestaurantDishes(pool,'venue1')).length,0);
  for (let i=1;i<=48;i++) await createOwnedDish(pool,'owner1',`dish-${i}`,meal);
  const results = await Promise.allSettled([createOwnedDish(pool,'owner1','dish-49',meal),createOwnedDish(pool,'owner1','dish-50',meal)]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  assert.equal(results[1].reason.code,'RESTAURANT_DISH_LIMIT');
  assert.equal((await listOwnedDishes(pool,'owner1')).length,50);
  assert.ok(queries.some(query=>query.includes('FOR NO KEY UPDATE')));
  await setManagedRestaurantStatus(pool,'admin','venue1','BLOCKED');
  assert.equal((await listRestaurants(pool,'city1')).restaurants.length,0);
  assert.equal((await getOwnedRestaurant(pool,'owner1')).status,'BLOCKED');
  await assert.rejects(updateOwnedRestaurant(pool,'owner1',venue),{code:'RESTAURANT_NOT_EDITABLE'});
  await assert.rejects(removeOwnedDish(pool,'owner1','dish'),{code:'RESTAURANT_NOT_EDITABLE'});
  await db.exec('RESET ROLE; SET ROLE anon;');
  await assert.rejects(db.query('SELECT * FROM public.restaurants'),{code:'42501'});
  await assert.rejects(db.query("SELECT * FROM public.review_masterboy_restaurant('staff','venue1','ACTIVE')"),{code:'42501'});
  await db.exec('RESET ROLE;');
  await assert.rejects(db.query("DELETE FROM public.users WHERE id='owner1'"),
    error => error.code === '23503' || error.code === '23001');
  console.log('Restaurant owner test passed: atomic signup, role isolation, menu constraints, RLS, review and preservation.');
} finally { await db.close(); }
