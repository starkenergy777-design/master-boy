import assert from 'node:assert/strict';
import {readdir,readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';

for(const key of ['DATABASE_URL','SUPABASE_DB_URL','SUPABASE_DB_CA_CERT','GEMINI_API_KEY','OPENAI_API_KEY','BOG_ACCOUNTING_READ_ENABLED','BOG_ACCOUNTING_CLIENT_ID','BOG_ACCOUNTING_CLIENT_SECRET','BOG_ACCOUNTING_IBAN'])delete process.env[key];
Object.assign(process.env,{NODE_ENV:'test',ACCOUNTING_VAULT_KEY:'a'.repeat(64),MB_ACCOUNTING_SIMULATION:'true',MB_ACCOUNTING_SIMULATED_BALANCE_MINOR:'90000',MB_ACCOUNTING_SIMULATED_FEE_MINOR:'50'});
function iban(bank='BG',digits='0000000000000001'){let r=0;for(const c of bank+digits+'GE00'){for(const n of /[A-Z]/.test(c)?String(c.charCodeAt(0)-55):c)r=(r*10+Number(n))%97;}return 'GE'+String(98-r).padStart(2,'0')+bank+digits;}
const actualFetch=globalThis.fetch;
let external=0;
globalThis.fetch=async(input,opts)=>{
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
 if(['127.0.0.1','localhost'].includes(url.hostname))return actualFetch(input,opts);
 if(url.hostname==='account.bog.ge'&&url.pathname.endsWith('/token'))return new Response(JSON.stringify({access_token:'synthetic-bank-token'}));
 if(url.hostname==='api.businessonline.ge'){
  if(url.pathname.includes('/accounts/'))return new Response(JSON.stringify({AvailableBalance:900,CurrentBalance:900}));
  if(url.pathname.includes('/statement/summary/'))return Response.json({globalSummary:{accountNumber:iban('BG','0000000000000009'),currency:'GEL',periodStartDate:'2026-11-30',periodEndDate:'2026-12-31'},dailySummaries:[{date:'2026-11-30',balance:0},{date:'2026-12-01',balance:1000,creditSum:1000,debitSum:0,entryCount:1},{date:'2026-12-02',balance:900,creditSum:0,debitSum:100,entryCount:1},{date:'2026-12-31',balance:900,creditSum:0,debitSum:0,entryCount:0}]});
  if(url.pathname.includes('/statement/'))return new Response(JSON.stringify({totalCount:2,records:[{entryId:'1001',entryDate:'2026-12-01',entryAmountCredit:1000,entryAmountDebit:0},{entryId:'1002',entryDate:'2026-12-02',entryAmountCredit:0,entryAmountDebit:100}]}));
 }
 external++;throw new Error('External connection blocked for synthetic human simulation: '+url.hostname);
};
Object.assign(process.env,{BOG_ACCOUNTING_READ_ENABLED:'true',BOG_ACCOUNTING_CLIENT_ID:'synthetic-client',BOG_ACCOUNTING_CLIENT_SECRET:'synthetic-secret',BOG_ACCOUNTING_IBAN:iban('BG','0000000000000009')});
const {apiRouter}=await import('../server/routes.ts'),{storage}=await import('../server/storage.ts'),{db,hashPassword}=await import('../server/db.ts');
const pg=await PGlite.create();let queue=Promise.resolve(),server,browser,ws;
const pool={async connect(){const before=queue;let release;queue=new Promise(r=>{release=r;});await before;return {query:async(sql,params)=>{const v=await pg.query(sql,params);return {...v,rowCount:/^\s*SELECT\b/i.test(sql)?v.rows.length:v.affectedRows??v.rows.length};},release};},async query(sql,params){const c=await this.connect();try{return await c.query(sql,params);}finally{c.release();}}};
const profile=await mkdtemp(join(tmpdir(),'accounting-human-'));
const results=[],requests=[];function note(name,value){const a={name,value};results.push(a);console.log(JSON.stringify(a));}
const delay=ms=>new Promise(r=>setTimeout(r,ms));let origin;
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 for(const f of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>n.endsWith('.sql')&&!n.startsWith('002_')).sort())await pg.exec((await readFile(new URL('../migrations/'+f,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
 const actors=[['super','SUPER_ADMIN','+995555010611'],['book','ACCOUNTANT','+995555010612'],['admin','ADMIN','+995555010613']];
 for(const [id,role,phone] of actors){const password=hashPassword('synthetic-password-1');await pg.query('INSERT INTO public.users(id,phone,password_hash,roles) VALUES($1,$2,$3,$4::user_role[])',[id,phone,password,'{'+role+'}']);db.users.set(id,{id,phone,roles:[role],status:'ACTIVE',createdAt:new Date().toISOString(),password});}
 await pg.exec('SET ROLE masterboy_app');storage.pool=pool;
 const app=express();app.use(express.json({limit:'1mb'}));app.use('/api/v1',(req,res,next)=>{res.on('finish',()=>requests.push({path:req.path,method:req.method,status:res.statusCode}));next();});app.use('/api/v1',apiRouter);app.use('/api/v1',(_q,s)=>s.status(404).json({code:'NOT_FOUND'}));app.use(express.static(resolve('dist')));app.get('*',(_q,s)=>s.sendFile(resolve('dist/index.html')));
 await new Promise(r=>server=app.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 const evidence=join(profile,'test-invoice.csv');await writeFile(evidence,'transaction,amount\n1001,1000\n1002,100\n');
 browser=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<200;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(50);}}assert.ok(port);
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 const waiting=new Map();let seq=0;ws.onmessage=({data})=>{const r=JSON.parse(data);const p=waiting.get(r.id);if(p){waiting.delete(r.id);r.error?p.reject(Error(r.error.message)):p.resolve(r.result)}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;waiting.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const js=async e=>{const r=await cdp('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const wait=async(e,limit=140)=>{for(let i=0;i<limit;i++){try{if(await js('Boolean('+e+')'))return true;}catch{}await delay(70);}return false;};
 const need=async(e)=>{if(!await wait(e))throw Error('UI timeout '+e+' '+(await js('document.body.innerText.slice(0,1800)')))};
 const J=JSON.stringify;
 const visible='b=>b.getBoundingClientRect().width>0&&b.getBoundingClientRect().height>0';
 const button=async(label,scope='document')=>{const expr='Array.from('+scope+'.querySelectorAll("button")).filter('+visible+').find(b=>b.textContent.trim()==='+J(label)+')';await need(expr);await js(expr+'.click()');};
 const formExpr=label=>'Array.from(document.querySelectorAll("main form, #masterboy-sign-in")).find(f=>[...f.querySelectorAll("button")].some(b=>b.textContent.trim()==='+J(label)+'))';
 const assign=async(selector,value)=>js('(()=>{const e=document.querySelector('+J(selector)+');if(!e)throw Error("missing "+'+J(selector)+');const s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set;s.call(e,'+J(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return e.value})()');
 const submitForm=async(label,fields={})=>{
  const f=formExpr(label);await need(f);await js('(()=>{let d=('+f+').closest("details");if(d)d.open=true;return true})()');
  await js('(()=>{const f='+f+';for(const [k,v] of Object.entries('+J(fields)+')){const e=f.elements.namedItem(k);if(!e)throw Error("missing field "+k);if(e.type==="checkbox"){e.checked=Boolean(v);e.dispatchEvent(new Event("change",{bubbles:true}));continue;}const s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set;s.call(e,String(v));e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}return f.checkValidity()})()');
  const valid=await js(f+'.checkValidity()');if(!valid){note('native_form_invalid_'+label,await js('Array.from(('+f+').elements).filter(e=>e.validity&&!e.validity.valid).map(e=>[e.name,e.validationMessage])'));return null}
  const start=requests.length;await js('('+f+').requestSubmit()');for(let i=0;i<80&&requests.length===start;i++)await delay(60);
  await delay(450);return requests.slice(start).filter(x=>x.method!=='GET');
 };
 const tabs={'ფინანსური მიმოხილვა':['workbench','overview'],'შემოსავლები':['operations','receipts'],'ხარჯები':['operations','expenses'],'საბანკო ამონაწერი':['bank','statement'],'საბანკო ანგარიშები':['bank','accounts'],'ხელფასები და ანაზღაურებები':['staff','payroll'],'გადასახადები და სახელმწიფო ხაზინა':['taxes','tax'],'საშემოსავლო სამსახური':['taxes','rs'],'ინვოისები და დოკუმენტები':['records','documents'],'ფინანსური ანგარიშგება':['records','reports'],'ჯარვისი — AI ბუღალტერი':['assistant','jarvis'],'ფინანსური მართვა':['settings','settings']};
 const section=async label=>{const [group,id]=tabs[label];if(group==='workbench'){await button(label,'document.querySelector("main")');}else{const selector='[data-accounting-group='+group+']';await need('document.querySelector('+J(selector)+')');await js('document.querySelector('+J(selector)+').click()');await delay(100);if(await js('document.querySelector("main h2")?.textContent')!==label){const sub='[data-accounting-tab='+id+']';await need('document.querySelector('+J(sub)+')');await js('document.querySelector('+J(sub)+').click()');}}await need('document.querySelector("main h2")?.textContent==='+J(label));assert.equal(await js('document.querySelectorAll(".acct-back").length'),1);await need('document.querySelector("main input[type=month]")');if(await js('document.querySelector("main input[type=month]").value')!=='2026-12')await assign('main input[type=month]','2026-12');await need('!document.querySelector(".acct-loading")');await delay(180);};
 const back=async()=>{await button('უკან','document.querySelector("main")');await need('document.querySelector("main h2")===null')};
 const ui=()=>js('document.querySelector("main")?.innerText||document.body.innerText');
 const screenshot=async(name)=>{if(!process.env.MB_ACCOUNTING_SCREENSHOTS)return;const r=await cdp('Page.captureScreenshot',{format:'png'});await writeFile('/tmp/mb-acct-'+(process.env.MB_HUMAN_WIDTH||1440)+'-'+name+'.png',Buffer.from(r.data,'base64'));};
 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*']});
 await cdp('Emulation.setDeviceMetricsOverride',{width:Number(process.env.MB_HUMAN_WIDTH||1440),height:950,deviceScaleFactor:1,mobile:Number(process.env.MB_HUMAN_WIDTH||1440)<500});
 await cdp('Page.navigate',{url:origin});await need('document.querySelector(".mb-topbar")');
 note('homepage_login_buttons',await js('[...document.querySelectorAll("button")].filter('+visible+').map(b=>b.textContent.trim()).filter(x=>x.includes("შესვლა"))'));
 const login=async(phone)=>{await button('ხელოსნის შესვლა');await need('document.querySelector("#masterboy-sign-in")');await assign('#masterboy-sign-in-phone',phone);await assign('#masterboy-sign-in-password','synthetic-password-1');await js('document.querySelector("#masterboy-sign-in").requestSubmit()');};
 await login('+995555010612');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await need('!document.querySelector(".acct-loading")');await screenshot('dashboard');note('real_ui_accountant_login',await ui());assert.equal(await js('document.querySelectorAll("[data-accounting-group]").length'),7);assert.ok(await js('!document.querySelector(".mb-topbar")'));if(Number(process.env.MB_HUMAN_WIDTH||1440)>1000)assert.ok(await js('document.querySelector(".mb-site-frame").clientWidth>1000'));
 await section('ფინანსური მიმოხილვა');note('initial_overview',await ui());await back();
 // File input is populated through real browser file chooser simulation, not direct API writes.
 await section('ინვოისები და დოკუმენტები');await cdp('DOM.enable');const dom=await cdp('DOM.getDocument');const node=await cdp('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'main input[type=file]'});await cdp('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[evidence]});note('upload_post',await submitForm('დოკუმენტის ატვირთვა'));await need('document.querySelector("main").innerText.includes("test-invoice.csv")');note('document_evidence_uploaded',true);await back();
 await section('საბანკო ამონაწერი');await submitForm('ამონაწერის მიღება');await need('document.querySelector(".acct-table tbody tr button")');await screenshot('statement');
 // Actual incoming bank row opens income and pre-fills immutable reference; user still confirms.
 await js('document.querySelector(".acct-table tbody tr button").click()');await need('document.querySelector("main h2")?.innerText==="შემოსავლები"');await need('!document.querySelector(".acct-loading")');
 assert.equal(await js('document.querySelector("input[name=sourceKey]").value'),'bank:1001');
 assert.equal(await js('document.querySelector("input[name=amount]").value'),'1000.00');await screenshot('income');
 const docId=await js('document.querySelector("main select[name=documentId]").options[1]?.value');assert.ok(docId);
 const entryBase={date:'2026-12-01',type:'REVENUE_PAID',category:'REGISTRATION',amount:'1000',description:'Synthetic receipt',sourceKey:'bank:1001',documentId:docId};
 note('record_receipt_manual',await submitForm('შემოსავლის დამატება',entryBase));
 assert.equal((await submitForm('შემოსავლის დამატება',entryBase))[0].status,409);
 await need('document.querySelector("form .acct-feedback.is-error")');
 // Exercise real pointer input at mobile/desktop instead of only requestSubmit.
 const dupButton=formExpr('შემოსავლის დამატება')+'.querySelector("button")';
 await js(dupButton+'.scrollIntoView({block:"center",behavior:"instant"})');await delay(150);
 const hit=await js('(()=>{const el='+dupButton+',r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:el.contains(document.elementFromPoint(x,y))}})()');
 assert.ok(hit.hit,'submit is not occluded');const reqStart=requests.length;
 await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:hit.x,y:hit.y,button:'left',clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:hit.x,y:hit.y,button:'left',clickCount:1});
 await need('document.querySelector("form .acct-feedback.is-error")');await delay(250);
 assert.ok(requests.slice(reqStart).some(x=>x.path==='/entries'&&x.status===409));assert.ok(await js('(()=>{let r=document.querySelector("form .acct-feedback.is-error").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()'),'error appears beside actual action in viewport');note('duplicate_feedback_in_view',true);
 assert.equal(await js('document.querySelector("form .acct-feedback.is-error").closest("form").querySelector("button[type=submit],button").innerText'),'შემოსავლის დამატება');
 assert.equal((await submitForm('შემოსავლის დამატება',{...entryBase,sourceKey:'bank:9999'}))[0].status,409);await back();
 await section('ხარჯები');await screenshot('expense');note('record_expense_manual',await submitForm('ჩანაწერის დამატება',{...entryBase,date:'2026-12-02',type:'EXPENSE_PAID',category:'RENDER',amount:'100',description:'Synthetic Render invoice',sourceKey:'bank:1002'}));note('journal_ui',await ui());await back();
 await section('ფინანსური მიმოხილვა');note('profit_after_journal',await ui());await back();
 await section('საბანკო ამონაწერი');await submitForm('შეჯერების შემოწმება');await need('document.body.innerText.includes("ამონაწერი სრულად შეჯერებულია")');note('statement_ui',await ui());await back();
 await section('საბანკო ანგარიშები');await button('ჩემი საბანკო ანგარიში','document.querySelector("main")');await need('document.querySelector("main input[name=iban]")');note('own_iban_save',await submitForm('შენახვა',{owner:'Synthetic Accountant',bank:'Synthetic Bank',iban:iban(),password:'synthetic-password-1'}));await need('Array.from(document.querySelectorAll("main article")).some(a=>a.innerText.includes("0001"))');await need('!document.querySelector("main input[name=iban]")&&document.body.innerText.includes("ანგარიში შენახულია")');await button('შეცვლა','document.querySelector("main")');await need('document.querySelector("main input[name=iban]")');assert.equal(await js('document.querySelector("main input[name=owner]").value'),'Synthetic Accountant');await submitForm('შენახვა',{owner:'Synthetic Accountant',bank:'Synthetic Bank',iban:iban('BG','0000000000000002'),password:'synthetic-password-1'});await need('!document.querySelector("main input[name=iban]")&&document.body.innerText.includes("0002")');await button('წაშლა','document.querySelector("main")');await submitForm('წაშლის დადასტურება',{password:'synthetic-password-1'});await need('document.body.innerText.includes("ანგარიში წაშლილია")&&!document.querySelector("main input[name=iban]")');await button('ჩემი საბანკო ანგარიში','document.querySelector("main")');await submitForm('შენახვა',{owner:'Synthetic Accountant',bank:'Synthetic Bank',iban:iban(),password:'synthetic-password-1'});await need('!document.querySelector("main input[name=iban]")&&document.body.innerText.includes("0001")');note('account_saved_edit_removed_restored',true);note('account_ui',await ui());await back();
 await section('საშემოსავლო სამსახური');note('rs_link',await js('document.querySelector("main a[href*=eservices]").getAttribute("href")'));note('save_rs_secret',await submitForm('პაროლის დაცულად შენახვა',{rsPassword:'fixture-secret-only',password:'synthetic-password-1'}));note('rs_password_reveal',await submitForm('პაროლის ჩვენება',{password:'synthetic-password-1'}));note('rs_visible_secret',await js('document.querySelector("main").innerText.includes("fixture-secret-only")'));await button('დამალვა','document.querySelector("main")');
 note('tax_proposal',await submitForm('საგადასახადო მონაცემების წარდგენა',{regime:'SMALL_BUSINESS',taxpayer:'123456789',treasury:'101001000',rule:'Synthetic verification',effective:'2026-01-01',password:'synthetic-password-1'}));await back();
 await section('ხელფასები და ანაზღაურებები');note('payroll_ui',await ui());await screenshot('payroll');assert.equal(await js(formExpr('გადარიცხვის პაკეტის მომზადება')+'.querySelector("button").disabled'),true);assert.ok(await js(formExpr('გადარიცხვის პაკეტის მომზადება')+'.innerText.includes("პერიოდი ჯერ დახურული არ არის")'));note('premature_payroll_button_disabled',true);await back();
 await section('ჯარვისი — AI ბუღალტერი');note('jarvis_call',await submitForm('ჯარვისს კითხვა',{message:'რამდენი ლარია ჩვენი მოგება და ჩემი ხელფასი?'}));await need('document.body.innerText.includes("AI დროებით მიუწვდომელია")');note('jarvis_screen',await ui());await back();
 await section('ფინანსური ანგარიშგება');note('ledger_report_ui',await ui());note('daily_report',await submitForm('პერიოდული ანგარიშგება',{year:'2026',group:'day'}));note('timeline_ui',await ui());
 await cdp('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
 await button('Excel / CSV','document.querySelector("main")');let exported;for(let i=0;i<100;i++){try{exported=await readFile(join(profile,'accounting-2026-day.csv'),'utf8');break;}catch{}await delay(60);}
 assert.ok(exported?.includes('01.12.2026')&&exported.includes('02.12.2026')&&!exported.includes('დამტკიცებული მოგება'));note('daily_csv_correct',true);await back();
 note('accountant_menu',await ui());
 // Login again as the independent owner to exercise approval flow.
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010611');
 await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ბუღალტერია")');await button('ბუღალტერია');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await section('ფინანსური მართვა');note('super_pending_tax_ui',await ui());note('super_tax_approve',await submitForm('საგადასახადო მონაცემების დამტკიცება',{password:'synthetic-password-1'}));note('payout_policy',await submitForm('გადარიცხვის პოლიტიკის შენახვა',{paused:'false',limit:'5000',password:'synthetic-password-1'}));await back();
 await section('საბანკო ანგარიშები');const bookArticle='Array.from(document.querySelectorAll("main article")).find(a=>a.innerText.includes("ბუღალტერი"))';
 const reviewF='('+bookArticle+').querySelector("form")';await need(reviewF);await js('(()=>{const f='+reviewF+';f.elements.password.value="synthetic-password-1";f.requestSubmit()})()');await need('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent.trim()==="ანგარიშის დადასტურება")');note('super_verify_recipient',await submitForm('ანგარიშის დადასტურება',{password:'synthetic-password-1'}));await back();
 await section('ფინანსური მიმოხილვა');assert.equal((await submitForm('პერიოდის დახურვა',{basis:'900',evidence:'Synthetic bank reconciliation',complete:true,password:'synthetic-password-1'}))[0].status,409);await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010612');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await section('გადასახადები და სახელმწიფო ხაზინა');
 for(const [kind,basis,rate] of [['BUSINESS_INCOME','1000','1'],['PAYROLL_WITHHOLDING','0','0'],['VAT','0','0'],['OTHER','0','0']])assert.equal((await submitForm('გადასახადის დათვლა',{kind,basis,rate,rule:'Fixture only',effective:'2026-01-01',due:'2027-01-15'}))[0].status,200);
 await back();
 await section('ხელფასები და ანაზღაურებები');
 assert.equal((await submitForm('ანაზღაურების შენახვა',{id:'admin',kind:'SALARY',gross:'50',tax:'0',rule:'Synthetic fixture only'}))[0].status,200);
 assert.equal((await submitForm('ანაზღაურების შენახვა',{id:'book',kind:'SALARY',gross:'168',tax:'0',rule:'Synthetic fixture only'}))[0].status,200);await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010611');await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ბუღალტერია")');await button('ბუღალტერია');
 await section('ხელფასები და ანაზღაურებები');
 for(let i=0;i<2;i++)assert.equal((await submitForm('ანაზღაურების დამტკიცება',{password:'synthetic-password-1'}))[0].status,200);
 await back();
 await section('ფინანსური მიმოხილვა');assert.equal((await submitForm('პერიოდის დახურვა',{basis:'840',evidence:'Synthetic reconciliation',complete:true,password:'synthetic-password-1'}))[0].status,200);await need('document.body.innerText.includes("პერიოდი დახურულია")');note('closed_report_ui',await ui());await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010612');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await section('ხელფასები და ანაზღაურებები');assert.equal((await submitForm('გადარიცხვის პაკეტის მომზადება'))[0].status,200);await need('document.body.innerText.includes("გამოტოვებული მიმღებები")');note('partial_payroll_batch',await ui());await back();
 await section('გადასახადები და სახელმწიფო ხაზინა');assert.equal((await submitForm('სახაზინო პაკეტის მომზადება',{reason:'Synthetic tax'}))[0].status,200);assert.equal(await js('document.body.innerText.includes("გამოტოვებული მიმღებები")'),false);await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010611');await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ბუღალტერია")');await button('ბუღალტერია');await section('ხელფასები და ანაზღაურებები');
 assert.equal((await submitForm('პაკეტის დამტკიცება',{password:'synthetic-password-1'}))[0].status,200);
 assert.equal((await submitForm('საცდელი გადარიცხვა (რეალური თანხის გარეშე)',{password:'synthetic-password-1'}))[0].status,200);note('simulated_first_batch',await ui());await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');
 // Admin enters his own account in his real normal cabinet.
 await login('+995555010613');
 await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ჩემი საბანკო ანგარიში")');await button('ჩემი საბანკო ანგარიში');
 await need('document.querySelector("input[name=iban]")');
 const own='Array.from(document.querySelectorAll("form")).find(f=>f.elements.namedItem("iban"))';await js('(()=>{const f='+own+';for(const [k,v] of Object.entries('+J({owner:'Synthetic Admin',bank:'Synthetic Bank',iban:iban('BG','0000000000000003'),password:'synthetic-password-1'})+'))f.elements.namedItem(k).value=v;f.requestSubmit()})()');await delay(500);note('admin_own_account_ui',await js('document.body.innerText.includes("•••• 0003")'));
 // Existing admin logout uses common header; use a user-visible logout button.
 const logout=await js('[...document.querySelectorAll("button")].filter('+visible+').map(b=>[b.textContent.trim(),b.title,b.getAttribute("aria-label")]).filter(a=>a.some(x=>x&&x.includes("გასვლა")))');
 note('admin_logout_controls',logout);
 if(logout.length){const l=logout[0];if(l[0]==='გასვლა')await button('გასვლა');else await js('Array.from(document.querySelectorAll("button")).find(b=>b.title==="გასვლა"||b.getAttribute("aria-label")==="გასვლა").click()');}
 else {await cdp('Storage.clearDataForOrigin',{origin,storageTypes:'cookies,local_storage,session_storage'});await cdp('Page.navigate',{url:origin});}
 await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ხელოსნის შესვლა")');
 await login('+995555010611');await need('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="ბუღალტერია")');await button('ბუღალტერია');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await section('საბანკო ანგარიშები');const adminArticle='Array.from(document.querySelectorAll("main article")).find(a=>a.innerText.includes("0003"))';await need(adminArticle);
 const adminReview='('+adminArticle+').querySelector("form")';await js('(()=>{const f='+adminReview+';f.elements.password.value="synthetic-password-1";f.requestSubmit()})()');await need('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent.trim()==="ანგარიშის დადასტურება")');note('super_verify_admin',await submitForm('ანგარიშის დადასტურება',{password:'synthetic-password-1'}));await back();
 await button('გასვლა','document.querySelector("main")');await need('!document.querySelector("main h1")');await login('+995555010612');await need('document.querySelector("main h1")?.textContent==="ბუღალტრის კაბინეტი"');
 await section('ხელფასები და ანაზღაურებები');assert.equal((await submitForm('გადარიცხვის პაკეტის მომზადება'))[0].status,200);note('payroll_batch_preview_both',await ui());await back();

 await section('გადასახადები და სახელმწიფო ხაზინა');assert.equal(await js('document.body.innerText.includes("გამოტოვებული მიმღებები")'),false);await back();
 const batches=(await pg.query("SELECT payload,state FROM masterboy_accounting.batches WHERE kind='PAYROLL' ORDER BY created_at")).rows;assert.equal(batches.length,2);assert.equal(batches[0].state,'SIMULATED');assert.equal(batches[1].payload.lines.length,1);assert.equal(batches[1].payload.lines[0].userId,'admin');assert.equal(batches[1].payload.lines[0].amountMinor,5000);
 assert.equal(external,0);note('external_requests_blocked',external);
 assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));note('audit_totals',await pg.query('SELECT count(*) AS entries FROM masterboy_accounting.entries').then(v=>v.rows));
} catch(e){console.log('HUMAN_SIMULATION_BLOCKER',e.stack);process.exitCode=1;} finally{
 await writeFile(join(tmpdir(),'mb-accounting-human-fixed-results-'+(process.env.MB_HUMAN_WIDTH||1440)+'.json'),JSON.stringify({results,requests,external},null,2));ws?.close();browser?.kill();if(server)await new Promise(r=>server.close(r));await pg.close();await rm(profile,{recursive:true,force:true});
}
