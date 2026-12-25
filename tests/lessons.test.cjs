'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const engine=require('../lib/engine.cjs');

test('all six interactive lessons can be solved on the production rules',()=>{
  const nodes=new Map();
  const document={getElementById(id){
    if(!nodes.has(id))nodes.set(id,{});
    return nodes.get(id);
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../tutorial.js'),'utf8'),{
    window:{ElectionEngine:engine},document
  });
  const lesson=nodes.get('lesson');
  function click(name,i=0){
    const attr='data-'+name;
    assert.ok(lesson.innerHTML.includes(attr),attr+' missing for '+nodes.get('step-count').textContent);
    lesson.onclick({target:{closest:selector=>selector==='['+attr+']'?{dataset:{[name]:String(i)}}:null}});
  }
  const selections=[[0],[0],[0,0],[],[0],[2]];
  for(const [i,options] of selections.entries()){
    assert.equal(nodes.get('step-count').textContent,(i+1)+' / 6');
    click('choice');
    for(const index of options)click('option',index);
    click('confirm');
    assert.equal(nodes.get('progress').value,i+1);
    assert(lesson.innerHTML.includes('أحسنت'));
    if(i<5)click('next');
  }
  assert.ok(lesson.innerHTML.includes('260'));
});
