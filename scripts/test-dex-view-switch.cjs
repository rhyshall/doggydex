const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window=dom.window; global.document=dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react'); const {createRoot}=require('react-dom/client');
const source=fs.readFileSync('app/doggydex.jsx','utf8');
const component=source.slice(source.indexOf('const DexBreedCard = memo('),source.indexOf('function TierStatus('));
const {code}=require('@babel/core').transformSync(component,{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx']});
let renders=0;
const Box=({children})=>React.createElement('div',null,children);
const context=vm.createContext({React,memo:React.memo,View:Box,Pressable:Box,ThemedText:Box,
  BreedSilhouette:()=>{renders++;return null;}, MaterialIcons:()=>null,
  TRAINER_CLASS_PRESENTATION:{}, styles:{},DoggyDexTheme:{colors:{}},
});
vm.runInContext(code,context);
const Card=vm.runInContext('DexBreedCard',context);
const root=createRoot(document.getElementById('root'));
const breeds=[{id:'a',name:'A',isDiscovered:false},{id:'b',name:'B',isDiscovered:false}];
const stable={progressionProfile:{},firstDiscovery:null,highlightedCoatIds:new Set(),coatImageCatalog:{},isExpanded:false,isHighlightedBreed:false};
async function render(items){await React.act(async()=>root.render(React.createElement('div',null,items.map(breed=>React.createElement(Card,{key:breed.id,breed,...stable})))));}
(async()=>{
  await render(breeds); assert.equal(renders,2);
  await render([...breeds].reverse()); assert.equal(renders,2,'Switching sort order reuses unchanged card contents');
  await render([{...breeds[0],isLocked:true},breeds[1]]);assert.equal(renders,3,'Progress changes still update the affected card');
  await React.act(async()=>root.unmount());
  console.log('PASS: collection reorder reuses cards; changed progression still renders.');
})().catch(e=>{console.error(e);process.exitCode=1;});
