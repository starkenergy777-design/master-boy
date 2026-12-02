import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const script=readFileSync(new URL('../public/desktop-mode.js',import.meta.url),'utf8');
const originalMedia='(min-width: 1024px) and (hover: hover) and (pointer: fine)';
const originalViewport='width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
const desktopUA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
function run({ua=desktopUA,touch=5,width=980,display='browser',iosInstalled=false}={}) {
  const styles={media:originalMedia},viewport={content:originalViewport};
  vm.runInNewContext(script,{
    navigator:{userAgent:ua,maxTouchPoints:touch,standalone:iosInstalled},
    window:{innerWidth:width,matchMedia:query=>({matches:query===`(display-mode: ${display})`})},
    document:{getElementById:id=>id==='mb-desktop-styles'?styles:null,querySelector:()=>viewport},
  });
  return {styles,viewport};
}
test('requested desktop view on touch supports Chrome 980px without mouse/hover',()=>{
  const {styles,viewport}=run();assert.equal(styles.media,'(min-width: 980px)');assert.equal(viewport.content,originalViewport);
});
test('requested desktop view with a narrow viewport gets a 980px canvas',()=>{
  const {styles,viewport}=run({ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari/605.1.15',width:390});
  assert.equal(styles.media,'(min-width: 980px)');assert.equal(viewport.content,'width=980, viewport-fit=cover');
});
test('ordinary mobile browsers, wide landscape and installed apps retain the original guards',()=>{
  for(const options of [
    {ua:'Mozilla/5.0 (Linux; Android 10; K) Mobile Safari/537.36',width:390},
    {ua:'Mozilla/5.0 (Linux; Android 10; K) Mobile Safari/537.36',width:1024},
    {ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile Safari/605.1.15',width:390},
    {display:'standalone'},{display:'minimal-ui'},{iosInstalled:true},
    {touch:0,width:1440},{touch:0,width:980},{ua:'',width:980},
  ]){const {styles,viewport}=run(options);assert.equal(styles.media,originalMedia);assert.equal(viewport.content,originalViewport);}
});
test('HTML loads the guarded stylesheet before the desktop mode helper, and CSS accepts 980px',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../public/desktop-business.css',import.meta.url),'utf8');
  assert.match(html,/id="mb-desktop-styles"[^>]+media="\(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)"/);
  assert.ok(html.indexOf('id="mb-desktop-styles"')<html.indexOf('src="/desktop-mode.js?'));
  assert.match(css,/@media \(min-width: 980px\)/);
});
