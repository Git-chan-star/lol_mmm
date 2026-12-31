import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const nodes=new Map()
const document={querySelector(k){if(!nodes.has(k))nodes.set(k,{innerHTML:'',dataset:{},classList:{add(){},remove(){}},showModal(){},addEventListener(){},close(){},value:'90'});return nodes.get(k)},querySelectorAll(){return []},addEventListener(){}}
const env=vm.createContext({document,console,window:{scrollTo(){}},location:{hash:'',protocol:'file:'},clearTimeout(){},setTimeout(){},clearInterval(){},setInterval(){},assert})
for(const file of ['icons','highlights','media','render','outplayed','posts','app'])vm.runInContext(readFileSync('public/'+file+'.js','utf8'),env,{filename:file})
await vm.runInContext(`(async()=>{
assert.doesNotMatch(main.innerHTML,/CINEMATIC|GLITCH|data-op="compare"/)
assert.match(main.innerHTML,/Outplayed 다운로드/)
assert.match(main.innerHTML,/download.overwolf.com/)
assert.match(main.innerHTML,/out-settings/)
posts()
assert.match($('#feed').innerHTML,/회원 전용 게시물/)
assert.doesNotMatch($('#feed').innerHTML,/게시물 작성/)
home()
await op('out-settings',{dataset:{}})
assert.match(modal.innerHTML,/current-password/);pending=null;user={id:1,plan:'basic',name:'Test'};await op('out-settings',{dataset:{}});assert.match(modal.innerHTML,/Full Match/)
await op('recorder',{dataset:{}})
assert.ok(modal.innerHTML.includes('href="./MadMovieRecorder-0_1_0-x64.zip" download'))
assert.match(modal.innerHTML,/MadMovieRecorder\.exe/)
auth(true);assert.match(modal.innerHTML,/nickname/)
auth(false);assert.match(modal.innerHTML,/current-password/)
auth(true);assert.match(modal.innerHTML,/basic" checked/);assert.ok(modal.innerHTML.includes('Pro · $2</b>'))
assert.ok(modal.innerHTML.includes('class="plan-compare"'))
assert.ok(plans('pro').includes('value="pro" checked'))
await op('profile',{dataset:{}});assert.match(modal.innerHTML,/data-op="plan"/)
await op('plan',{dataset:{}});assert.match(modal.innerHTML,/applyPlan/)
for(const item of ['<td>10개</td><td>30개</td>','<td>10회</td><td>100회</td>','>O</td>','>X</td>'])assert.ok(modal.innerHTML.includes(item))
guide();assert.match(main.innerHTML,/WebM/)
assert.equal(timecode(1446),'24:06')
assert.equal(timecode(1454.63),'24:14.63')
assert.equal(secondsOf('27:19.21'),1639.21)
assert.equal(secondsOf('1645.21'),1645.21)
assert.ok(Number.isNaN(secondsOf('24:65')))
assert.ok(Number.isNaN(secondsOf('')))
const shuffled=Array.from({length:20},()=>({hits:[1]}))
assignEffects(shuffled)
for(let i=0;i<20;i+=4)assert.equal(new Set(shuffled.slice(i,i+4).map(e=>e.fx)).size,4)
assert.ok(shuffled.every((e,i)=>!i||e.fx!==shuffled[i-1].fx))
maker();assert.match(main.innerHTML,/8GB/)
$('#champ').value='갱플랭크'
job('매드무비 제작 중',42)
assert.match($('#detail').textContent,/갱플랭크/)
assert.equal($('#job progress').value,42)
assert.equal($('#waitAd').hidden,false)
await editOp('hideAd',{dataset:{}})
assert.equal($('#waitAd').hidden,true)
idle()
assert.equal(busy,false)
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

let onResult,returned=false,cleared=false
const openerEnv=vm.createContext({
 document:{querySelector:()=>null},location:{origin:'https://studio.example'},
 addEventListener:(type,fn)=>{if(type==='message')onResult=fn},
 page:'make',busy:false,resetMedia:()=>{cleared=true},route:()=>{returned=true},
 history:{replaceState:(_,__,url)=>assert.equal(url,'#home')}
})
vm.runInContext(readFileSync('public/result.js','utf8'),openerEnv)
const source=vm.runInContext("latestResult={state:'ready'}; deliveryWindow={closed:false}",openerEnv)
const receipt={source,origin:'https://studio.example',data:'studio-received'}
onResult({...receipt,origin:'https://other.example'})
onResult({...receipt,source:{}})
assert.ok(!returned&&!cleared)
onResult(receipt)
assert.ok(returned&&cleared)
