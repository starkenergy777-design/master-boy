import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync('public/app-bootstrap.js', 'utf8');
const moduleSource = readFileSync('src/pwaInstall.ts','utf8');
function scenario(standalone=false) {
  const handlers = new Map(), registered=[];
  const mode={matches:standalone,addEventListener(name,fn){handlers.set('mode-'+name,[fn]);}};
  const document={readyState:'complete',getElementById(){return null;}};
  const navigator={serviceWorker:{register(path){registered.push(path);return Promise.resolve();}}};
  const window={navigator,matchMedia(){return mode;},setTimeout(){},location:{reload(){}},
    addEventListener(name,fn){handlers.set(name,[...(handlers.get(name)||[]),fn]);}};
  runInNewContext(source,{window,document,navigator,console},{timeout:2000});
  assert.deepEqual(registered,['/sw.js']);
  return {window,mode,handlers,emit(name,event){for(const fn of handlers.get(name)||[])fn(event);}};
}
function promptEvent(outcome='dismissed',fail=false) {
  return {calls:0,prevented:false,preventDefault(){this.prevented=true;},
    async prompt(){assert.equal(++this.calls,1,'native prompt is single-use');if(fail)throw Error('not supported');},
    userChoice:Promise.resolve({outcome})};
}
const normal=scenario();
assert.equal(normal.handlers.get('beforeinstallprompt').length,1);
assert.doesNotMatch(moduleSource,/addEventListener\s*\(\s*['"]beforeinstallprompt/);
assert.doesNotMatch(source,/createElement|9999/,'no overlay over login or registration');
const early=promptEvent();
normal.emit('beforeinstallprompt',early);
// Late React subscriber must observe the prompt captured before it mounted.
const bridge=normal.window.__mbPwaInstall;
const states=[];
const unsubscribe=bridge.subscribe(state=>states.push(state));
assert.equal(bridge.getState(),'available');
assert.deepEqual(states,['available']);
assert.ok(early.prevented);
const primary=bridge.prompt(), second=bridge.prompt();
assert.equal(await primary,'dismissed');
assert.equal(await second,'unavailable');
assert.equal(early.calls,1);
assert.equal(bridge.getState(),'unavailable');
// Even if the browser/event mock sends the same event again, it is consumed.
normal.emit('beforeinstallprompt',early);
assert.equal(await bridge.prompt(),'unavailable');
const broken=promptEvent('dismissed',true);
normal.emit('beforeinstallprompt',broken);
assert.equal(await bridge.prompt(),'unavailable');
assert.equal(broken.calls,1);
const accepted=promptEvent('accepted');
normal.emit('beforeinstallprompt',accepted);
assert.equal(await bridge.prompt(),'accepted');
assert.equal(bridge.getState(),'installed');
normal.emit('appinstalled');
assert.equal(await bridge.prompt(),'unavailable');
unsubscribe();
const count=states.length;
normal.emit('appinstalled');
assert.equal(states.length,count);
const installed=scenario(true);
const native=promptEvent();
installed.emit('beforeinstallprompt',native);
assert.equal(native.prevented,false);
assert.equal(installed.window.__mbPwaInstall.getState(),'installed');
assert.equal(await installed.window.__mbPwaInstall.prompt(),'unavailable');
console.log('PASS install: early prompt retained, one owner, concurrent/replayed click, dismiss/error fallback, appinstalled, no overlay, installed mode, unsubscribe.');
