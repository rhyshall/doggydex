const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window=dom.window;global.document=dom.window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react');const {createRoot}=require('react-dom/client');
const anchors=require('../lib/dex-scroll-anchor');
const context=vm.createContext({...React,...anchors});
vm.runInContext(fs.readFileSync('hooks/use-dex-list-navigation.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function'),context);
let rows=Array.from({length:152},(_,i)=>({id:String(i)})),view='tier',expanded=false,offset=0,nav;
const calls=[];
const list={getAbsoluteLastScrollOffset:()=>offset,getFirstItemOffset:()=>200,getWindowSize:()=>({height:640}),
  prepareForLayoutAnimationRender(){},clearLayoutCacheOnUpdate(){},
  computeVisibleIndices:()=>{const indices=rows.map((_,i)=>i).filter(i=>{const l=list.getLayout(i);return l.y+200<offset+640&&l.y+200+l.height>offset;});return {startIndex:indices[0]??-1,endIndex:indices.at(-1)??-1};},
  getLayout:i=>i>=0&&i<rows.length?{y:i*(expanded?400:100),height:expanded?400:100}:undefined,
  scrollToOffset:args=>{calls.push(args);offset=args.offset;},
  scrollToIndex:args=>{calls.push(args);offset=Math.max(0,Math.min(200+rows.length*(expanded?400:100)-640,200+list.getLayout(args.index).y+args.viewOffset));return Promise.resolve();},
};
const ref={current:list};
function Harness(){nav=context.useDexListNavigation(ref,rows,view);return null;}
const root=createRoot(document.getElementById('root'));
const render=()=>React.act(async()=>root.render(React.createElement(Harness)));
(async()=>{
  await render();nav.cancel();
  for(const v of ['tier','az']){
    view=v;await render();nav.cancel();
    for(const index of [0,35,90,140]){
      expanded=false;offset=200+index*100-12;nav.cancel();
      const id=rows[index].id;
      nav.capture(id,true);expanded=true;nav.onCommitLayoutEffect();
      assert.equal(offset,200+index*400-12,'Keep the same header on screen after expansion');
      nav.capture(id);expanded=false;nav.onCommitLayoutEffect();
      assert.equal(offset,200+index*100-12,'Collapse returns to the same header, not the old expanded pixel offset');
      for(let i=0;i<9;i++){nav.capture(id);expanded=!expanded;}
      nav.onCommitLayoutEffect();assert.equal(offset,200+index*400-12,'Rapid toggles coalesce on the original key');
      const count=calls.length;nav.onCommitLayoutEffect();assert.equal(calls.length,count,'No duplicate layout corrections');
      nav.cancel();offset+=75;expanded=false;nav.onCommitLayoutEffect();assert.equal(calls.length,count,'User drag/wheel owns scrolling immediately');
    }
  }
  expanded=false;offset=0;nav.cancel();nav.capture('0');expanded=true;nav.onCommitLayoutEffect();assert.equal(offset,0,'Top stays at top');
  expanded=false;offset=200+10*100-12;nav.cancel();nav.capture(rows[10].id);
  assert.equal(nav.capture(rows[11].id).id,rows[11].id,'A different visible heading becomes the new anchor even without a drag');
  expanded=false;offset=3700;nav.cancel();nav.rememberView();
  view='tier';rows=[...rows].reverse();await render();nav.cancel();
  offset=1200;nav.rememberView();view='az';rows=[...rows].reverse();expanded=true;await render();
  assert.equal(offset,14200,'Returning to A-Z restores the breed anchor after its preceding heights changed');
  nav.cancel();offset=500;nav.capture();rows=[];await render();nav.onCommitLayoutEffect();assert.equal(offset,0,'Removed filter anchor safely returns to the start');
  assert(calls.every(call=>call.animated===false),'Bulk and restoration never enqueue competing scroll animations');
  await React.act(async()=>root.unmount());
  console.log('PASS: keyed top/middle/late anchors in both views, rapid toggles, user-scroll cancellation, view restoration and removed filter anchors; no timers.');
})().catch(error=>{console.error(error);process.exitCode=1;});
