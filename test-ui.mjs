import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const nodes=new Map()
const document={querySelector(k){if(!nodes.has(k))nodes.set(k,{innerHTML:'',dataset:{},classList:{add(){},remove(){}},showModal(){},addEventListener(){},close(){},value:'90'});return nodes.get(k)},querySelectorAll(){return []},addEventListener(){}}
const env=vm.createContext({document,console,window:{scrollTo(){}},location:{hash:'',protocol:'file:'},clearTimeout(){},setTimeout(){},assert})
for(const file of ['icons','highlights','media','render','outplayed','app'])vm.runInContext(readFileSync('public/'+file+'.js','utf8'),env,{filename:file})
await vm.runInContext(`(async()=>{
assert.doesNotMatch(main.innerHTML,/CINEMATIC|GLITCH|data-op="compare"/)
assert.match(main.innerHTML,/Outplayed 다운로드/)
assert.match(main.innerHTML,/download.overwolf.com/)
assert.match(main.innerHTML,/out-settings/)
await op('out-settings',{dataset:{}})
assert.match(modal.innerHTML,/current-password/);pending=null;user={id:1,plan:'basic',name:'Test'};await op('out-settings',{dataset:{}});assert.match(modal.innerHTML,/Full Match/)
await op('recorder',{dataset:{}})
assert.ok(modal.innerHTML.includes('href="./MadMovieRecorder-0_1_0-x64.zip" download'))
assert.match(modal.innerHTML,/MadMovieRecorder\.exe/)
auth(true);assert.match(modal.innerHTML,/nickname/)
auth(false);assert.match(modal.innerHTML,/current-password/)
auth(true);assert.match(modal.innerHTML,/basic" checked/);assert.match(modal.innerHTML,/Pro · [$]2/)
await op('profile',{dataset:{}});assert.match(modal.innerHTML,/data-op="plan"/)
await op('plan',{dataset:{}});assert.match(modal.innerHTML,/applyPlan/)
guide();assert.match(main.innerHTML,/WebM/)
maker();assert.match(main.innerHTML,/8GB/)
for(const d of [4,61,90,150,300,3600]){
 duration=d
 for (const n of [60,90,120,180]){
  $('#length').value=n;analysis=Array.from({length:Math.min(100,Math.ceil(d/14))},(_,j)=>({start:14*j,end:Math.min(d,14*j+12),peak:14*j+1,title:'교전',reason:'테스트',count:3}))
  recommend()
  let total=cuts.reduce((sum,[a,b],i)=>{assert.ok(a>=0&&b<=duration+.001&&a<b);if(i>0)assert.ok(cuts[i-1][1]<=a+.001);return sum+b-a},0)
  assert.ok(total<=n+.001&&total>0)
 }
}
videos=[{id:'x',title:'<img onerror=x>',champ:'',seconds:10,format:'mp4'}]
await watch('x');assert.ok(!modal.innerHTML.includes('<img onerror'))
console.log('PASS: home, account forms, plans, guest access, guide, upload, segment bounds, output escaping')
})()`,env)
