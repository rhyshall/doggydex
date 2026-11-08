const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>');
global.window=dom.window; global.document=dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react'); const {createRoot}=require('react-dom/client');
const source=fs.readFileSync('app/doggydex.jsx','utf8');
const component=source.slice(source.indexOf('const DEX_CLASS_CARD_COLORS ='),source.indexOf('function TierStatus('));
const {code}=require('@babel/core').transformSync(component,{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx']});
let renders=0;
const Box=({children})=>React.createElement('div',null,children);
const context=vm.createContext({React,memo:React.memo,View:Box,Pressable:Box,ThemedText:Box,
  BreedSilhouette:()=>{renders++;return null;}, MaterialIcons:()=>null,
  FirstDiscoveryBadge:()=>React.createElement('span', null, 'STARTER'), getOriginalStarterBreedId:()=> '0',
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
  const classes = ['companion', 'sleuth', 'adventurer'];
  for (const status of ['locked', 'undiscovered', 'discovered', 'complete']) {
    await render(classes.map((trainerClass, index) => ({ id: String(index), name: 'A long breed name that can wrap', trainerClass,
      isLocked: status === 'locked', isDiscovered: ['discovered', 'complete'].includes(status),
      isComplete: status === 'complete', unlockedCoats: [{ id: 'coat' }], totalCoats: 1 })));
    for (const label of ['❤️ Companion', '🔎 Sleuth', '🧭 Adventurer']) {
      assert.equal(document.body.textContent.includes(label), ['discovered', 'complete'].includes(status), `${status} card class visibility: ${label}`);
    }
    if (status === 'complete') assert.equal(document.body.textContent.match(/Complete/g).length, 3, 'Class labels preserve completion badges');
  }
  for (const trainerClass of classes) {
    stable.firstDiscovery = { breedId: '0', isFirstDog: true };
    for (const isComplete of [false, true]) {
      await render([{ id: '0', name: 'A long starter breed name', trainerClass, isDiscovered: true,
        isComplete, unlockedCoats: [{ id: 'coat' }], totalCoats: isComplete ? 1 : 3 }]);
      assert(document.body.textContent.includes(trainerClass[0].toUpperCase() + trainerClass.slice(1)));
      assert(document.body.textContent.includes('STARTER'));
      assert(document.body.textContent.includes(isComplete ? '1/1 coats unlocked' : '1/3 coats unlocked'));
      if (isComplete) assert(document.body.textContent.includes('Complete'));
    }
  }
  await React.act(async()=>root.unmount());
  console.log('PASS: collection reorder reuses cards; changed progression still renders.');
})().catch(e=>{console.error(e);process.exitCode=1;});
