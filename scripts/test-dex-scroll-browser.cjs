// Real-browser dynamic-layout regression. Install isolated test tools with:
// npm ci; Chrome must be installed (or set DEX_TEST_BROWSER to its executable).
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'temp/dex-anchor-browser');
fs.mkdirSync(out, { recursive: true });
const source = fs.readFileSync(path.join(root, 'app/doggydex.jsx'), 'utf8');
const components = source.slice(source.indexOf('const DEX_CLASS_CARD_COLORS ='), source.indexOf('export default function DoggyDexRoute'));
const styles = source.slice(source.indexOf('const styles = StyleSheet.create'));
const renderBreed = source.slice(source.indexOf('  const renderBreed = useCallback'), source.indexOf('  const awaitingSignIn'))
  .replace('return <View style={styles.dexListRow}>', 'return <View dataSet={{ rowId: row.id }} style={styles.dexListRow}>');
const fixture = `
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { View, Text, Pressable, StyleSheet, Platform, Animated, Easing, AccessibilityInfo } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { DoggyDexTheme } from '@/constants/theme';
import { useDexListNavigation } from '@/hooks/use-dex-list-navigation';
import { buildDexListRows, DEX_LIST_CONFIG } from '@/lib/dex-list-model';
import { toggleVisibleBreedExpansion } from '@/lib/dex-collection-controls';
import catalog from '@/data/dog-breeds.json';
const APP_FONT_FAMILY = 'Arial';
const PAW_FOCUS_COLOR = '#FF8C66';
const ThemedText = Text;
const MaterialIcons = ({name, size=16, color}) => <Text style={{fontSize:size,color}}>{name === 'unfold-more' ? '⌄' : name === 'unfold-less' ? '⌃' : '•'}</Text>;
const Image = ({source, style}) => <View style={style}><img data-coat src={source} style={{width:'100%',height:'100%',objectFit:'cover'}} /></View>;
const getCoatThumbnail = name => '/assets/coat-thumbnails/' + name;
const getDoggyDexImageSource = source => source;
const resolveCoatImageSource = (_, coat) => getCoatThumbnail(coat.imgFilename);
const getOriginalStarterBreedId = () => null;
const FirstDiscoveryBadge = () => null;
const BreedSilhouette = () => null;
const breeds = catalog.breeds.map((b,index) => {
  const coats = b.coats.map(c => ({id:c.coat_name, colorName:c.color_name, imgFilename:c.img_filename}));
  return {id:b.breed_id,name:b.breed || b.breed_name,coats,unlockedCoats:coats,totalCoats:coats.length,isDiscovered:true,isComplete:true,progressRank:Math.floor(index/10)+1};
});
const tierProgress = new Map(Array.from({length:16},(_,i) => [i+1,{tierNumber:i+1,discovered:Math.min(10,152-i*10),total:Math.min(10,152-i*10)}]));
const unseenTierLevels = [], highlightedBreedIds = new Set(), highlightedCoatIds = new Set();
const progressionProfile = {}, coatImageCatalog = {}, firstDiscovery = null;
const discoveredTourBreed = null, unknownTourBreed = null, discoveredTourRef = null, unknownTourRef = null, coatsTourRef = null;
const openCoatDetail = () => {};
` + components + `
function Fixture() {
  const [view,setView] = useState('tier');
  const [expandedBreedIds,setExpandedBreedIds] = useState(new Set());
  const dexScrollRef = useRef(null);
  const listRows = useMemo(() => buildDexListRows(view === 'az' ? [...breeds].sort((a,b) => a.name.localeCompare(b.name)) : breeds,view,tierProgress),[view]);
  const navigation = useDexListNavigation(dexScrollRef,listRows,view);
  const expandableBreedIds = useMemo(() => breeds.map(b => b.id),[]);
  const allVisibleBreedsExpanded = expandableBreedIds.every(id => expandedBreedIds.has(id));
  const toggleAllBreeds = useCallback(id => {navigation.capture(id,true);setExpandedBreedIds(current => toggleVisibleBreedExpansion(current,expandableBreedIds));},[navigation.capture,expandableBreedIds]);
  const toggleBreedExpanded = useCallback(id => {navigation.capture(id);setExpandedBreedIds(current => {const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});},[navigation.capture]);
` + renderBreed + `
  window.fixture = {
    view, rows:listRows.map(row => ({id:row.id,section:row.startsLetter || row.startsTier})),
    changeView(next){navigation.rememberView();setView(next);},
    go(index){navigation.scrollToRow(index);}, toggle:toggleAllBreeds,
    expanded:expandedBreedIds.size,
    userScroll(offset){navigation.cancel();dexScrollRef.current.scrollToOffset({offset,animated:false});},
    state(id){const list=dexScrollRef.current;const index=listRows.findIndex(row => row.id===id);const layout=list?.getLayout(index);const node=[...document.querySelectorAll('[data-row-id]')].find(n=>n.dataset.rowId===id);return {offset:list?.getAbsoluteLastScrollOffset(),top:node?.getBoundingClientRect().top,layout:layout?.y,images:document.querySelectorAll('[data-coat]').length,expanded:expandedBreedIds.size};}
  };
  return <View style={{height:'100vh',width:'100%',maxWidth:760,alignSelf:'center',backgroundColor:'#FFF6E8'}}>
    <FlashList ref={dexScrollRef} data={listRows} extraData={expandedBreedIds} renderItem={renderBreed} keyExtractor={dexRowKey}
      {...DEX_LIST_CONFIG} contentContainerStyle={{paddingHorizontal:14,paddingBottom:42}}
      onCommitLayoutEffect={navigation.onCommitLayoutEffect} onScrollBeginDrag={navigation.cancel} onWheel={navigation.cancel} onTouchStart={navigation.cancel}
      ListHeaderComponent={<View style={{height:220}}><Text>Fully completed DoggyDex</Text></View>} />
  </View>;
}
` + styles + `
createRoot(document.getElementById('root')).render(<Fixture />);
`;
fs.writeFileSync(path.join(out, 'fixture.jsx'), fixture);
async function main() {
  await esbuild.build({ entryPoints: [path.join(out,'fixture.jsx')], bundle:true, outfile:path.join(out,'bundle.js'), platform:'browser',
    alias:{'@':root,'react-native':'react-native-web'}, resolveExtensions:['.web.tsx','.web.ts','.web.jsx','.web.js','.tsx','.ts','.jsx','.js'],
    define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'}, loader:{'.ttf':'file'}, logLevel:'silent' });
  const server=http.createServer((req,res)=>{
    const file=req.url==='/' ? null : path.resolve(root,'.'+decodeURIComponent(req.url));
    if(!file){res.setHeader('Content-Type','text/html');res.end('<style>html,body,#root{height:100%;margin:0}</style><div id="root"></div><script src="/temp/dex-anchor-browser/bundle.js"></script>');return;}
    if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.jpg')?'image/jpeg':'text/plain');
    fs.createReadStream(file).on('error',()=>res.writeHead(404).end()).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.DEX_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:Number(process.env.DEX_TEST_WIDTH)||390,height:844},hasTouch:true});
  if(process.env.DEX_TEST_CPU_RATE){const client=await page.context().newCDPSession(page);await client.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.DEX_TEST_CPU_RATE)});}
  const errors=[];page.on('pageerror',error=>errors.push(String(error)));
  const settle=()=>page.evaluate(async()=>{for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);});
  let peak=0;
  try {
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>window.fixture?.rows.length===152);await settle();
    for(const view of ['tier','az']) {
      await page.evaluate(view=>window.fixture.changeView(view),view);await settle();
      const sections=await page.evaluate(()=>window.fixture.rows.map((row,index)=>({...row,index})).filter(row=>row.section));
      await page.evaluate(()=>window.fixture.userScroll(0));await settle();
      for(let i=0;i<2;i++) {
        await page.evaluate(id=>window.fixture.toggle(id),sections[0].id);await settle();
        assert.equal((await page.evaluate(id=>window.fixture.state(id),sections[0].id)).offset,0,'Top of collection remains at top');
      }
      for(const section of [sections[0],sections[Math.floor(sections.length/2)],sections.at(-2)]) {
        await page.evaluate(index=>window.fixture.go(index),section.index);await settle();
        for(let count=0;count<4;count++) {
          const before=await page.evaluate(id=>window.fixture.state(id),section.id);
          const frames=await page.evaluate(async id=>{
            window.fixture.toggle(id);const frames=[];
            for(let i=0;i<12;i++){await new Promise(requestAnimationFrame);frames.push(window.fixture.state(id));}
            return frames;
          },section.id);
          const after=await page.evaluate(id=>window.fixture.state(id),section.id);
          assert(Number.isFinite(before.top)&&Number.isFinite(after.top), 'Anchor must remain mounted');
          assert(Math.abs(after.top-before.top)<=2,view+' anchor shifted '+JSON.stringify({section,before,after}));
          assert(frames.every(frame=>Number.isFinite(frame.top)&&Math.abs(frame.top-before.top)<=2),view+' transient anchor movement '+JSON.stringify({section,before,frames}));
          assert.equal(after.expanded,before.expanded===152?0:152);
          peak=Math.max(peak,after.images);assert(after.images<150,'Image mounting stays bounded');
        }
        const before=await page.evaluate(id=>window.fixture.state(id),section.id);
        await page.evaluate(id=>{for(let i=0;i<9;i++)window.fixture.toggle(id);},section.id);await settle();
        const rapid=await page.evaluate(id=>window.fixture.state(id),section.id);
        assert(Math.abs(rapid.top-before.top)<=2,'Rapid toggles retain one anchor');
        await page.evaluate(id=>{const f=window.fixture;f.toggle(id);f.userScroll(f.state(id).offset+80);},section.id);await settle();
        const scrolled=await page.evaluate(id=>window.fixture.state(id),section.id);await settle();
        assert.equal((await page.evaluate(id=>window.fixture.state(id),section.id)).offset,scrolled.offset,'No delayed scroll correction after user scroll');
      }
    }
    const section=await page.evaluate(()=>window.fixture.rows.map((row,index)=>({...row,index})).filter(row=>row.section)[8]);
    await page.evaluate(index=>window.fixture.go(index),section.index);await settle();
    const saved=await page.evaluate(id=>window.fixture.state(id),section.id);
    await page.evaluate(()=>window.fixture.changeView('tier'));await settle();
    await page.evaluate(()=>window.fixture.changeView('az'));await settle();
    const restored=await page.evaluate(id=>window.fixture.state(id),section.id);
    assert(Math.abs(saved.top-restored.top)<=2,'Switching views restores a breed/section anchor');
    for(let i=0;i<2;i++){
      const before=await page.evaluate(id=>window.fixture.state(id),section.id);
      const label=before.expanded===152?'Collapse All':'Expand All';
      await page.locator('[data-row-id="'+section.id+'"]').getByRole('button',{name:label,exact:true}).tap();await settle();
      const after=await page.evaluate(id=>window.fixture.state(id),section.id);
      assert(Math.abs(before.top-after.top)<=2,'A real touch press preserves its heading');
      assert.equal(after.expanded,before.expanded===152?0:152);
      assert(await page.locator('[data-row-id="'+section.id+'"]').getByRole('button',{name:label==='Expand All'?'Collapse All':'Expand All',exact:true}).count());
    }
    await page.screenshot({path:path.join(out,'collection.png')});
    assert.deepEqual(errors,[]);
    console.log('PASS: real Chrome/FlashList, 152 breeds/597 coats; both views, first/middle/late sections, repeated/rapid toggles and immediate scrolling. Peak sampled images: '+peak);
  } catch(error) {console.error('Browser errors:',errors);throw error;}
  finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
