import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const script=readFileSync(new URL('../public/desktop-mode.js',import.meta.url),'utf8');
const originalMedia='(min-width: 980px) and (hover: hover) and (pointer: fine)';
const originalViewport='width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content';
const desktopUA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
const mobileUA='Mozilla/5.0 (Linux; Android 10; K) Mobile Safari/537.36';
function run({ua=desktopUA,touch=5,width=980,screenWidth=390,display='browser',iosInstalled=false}={}) {
  const styles={media:originalMedia},viewport={content:originalViewport},root={dataset:{}},listeners={};
  const window={innerWidth:width,screen:{width:screenWidth},matchMedia:query=>({
    get matches(){return query==='(min-width: 980px)'?window.innerWidth>=980:query===`(display-mode: ${display})`;},
    addEventListener(_,fn){listeners[query]=fn;},
  }),addEventListener(){},setTimeout(fn){fn();}};
  vm.runInNewContext(script,{
    navigator:{userAgent:ua,maxTouchPoints:touch,standalone:iosInstalled},
    window,document:{documentElement:root,getElementById:id=>id==='mb-desktop-styles'?styles:null,querySelector:()=>viewport},
  });
  return {styles,viewport,root,window,listeners};
}
test('desktop request in mobile browser supports Chrome 980px',()=>{
  const {styles,viewport,root}=run();
  assert.equal(styles.media,'(min-width: 980px)');assert.equal(viewport.content,originalViewport);assert.equal(root.dataset.mbPresentation,'desktop');
});
test('narrow viewport in requested desktop browser gets 980px canvas',()=>{
  const {styles,viewport,root}=run({width:390});
  assert.equal(styles.media,'(min-width: 980px)');assert.equal(viewport.content,'width=980, viewport-fit=cover');assert.equal(root.dataset.mbPresentation,'desktop');
});
test('installed app after Chrome desktop request restores phone width and cannot enter legacy third mode',()=>{
  for(const display of ['standalone','minimal-ui']){
    const {styles,viewport,root,window,listeners}=run({display});
    assert.equal(styles.media,'not all');assert.equal(root.dataset.mbPresentation,'mobile');
    assert.equal(viewport.content,originalViewport.replace('device-width','390'));
    window.innerWidth=390;listeners['(min-width: 980px)']();
    assert.equal(viewport.content,originalViewport.replace('device-width','390'),'no resize oscillation');
  }
  const recovered=run({ua:mobileUA,display:'standalone',width:980});
  recovered.window.innerWidth=390;recovered.listeners['(min-width: 980px)']();
  assert.equal(recovered.viewport.content,originalViewport.replace('device-width','390'));
});
test('ordinary installed/mobile browser uses current mobile, including wide touch and iOS',()=>{
  for(const options of [{ua:mobileUA,width:390},{ua:mobileUA,width:1024,screenWidth:1024},{ua:mobileUA,width:390,display:'standalone'},{ua:mobileUA,width:390,iosInstalled:true},{ua:'',width:980}]){
    const {styles,viewport,root}=run(options);assert.equal(styles.media,'not all');assert.equal(viewport.content,originalViewport);assert.equal(root.dataset.mbPresentation,'mobile');
  }
});
test('real desktop gets current desktop in formerly uncovered interval; resizing cannot expose old theme',()=>{
  for(const width of [980,1023,1024,1440]){
    const {styles,root,window,listeners}=run({touch:0,width,screenWidth:width});assert.equal(styles.media,'(min-width: 980px)');assert.equal(root.dataset.mbPresentation,'desktop');
    window.innerWidth=900;listeners['(min-width: 980px)']();assert.equal(root.dataset.mbPresentation,'mobile');assert.equal(styles.media,'not all');
  }
});
test('HTML starts guarded presentation before React, and mobile theme covers wide touch without overlapping desktop',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/desktop-business.css',import.meta.url),'utf8');
  const mobile=readFileSync(new URL('../src/mobile-theme.css',import.meta.url),'utf8');
  assert.match(html,/id="mb-desktop-styles"[^>]+media="\(min-width: 980px\) and \(hover: hover\) and \(pointer: fine\)"/);
  assert.ok(html.indexOf('id="mb-desktop-styles"')<html.indexOf('src="/desktop-mode.js?'));
  assert.match(css,/@media \(min-width: 980px\)/);
  assert.match(mobile,/\(any-pointer: coarse\)/);
  assert.match(mobile,/html:not\(\[data-mb-presentation="desktop"\]\)/);
});
