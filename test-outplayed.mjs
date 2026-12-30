import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

let time=100000, saved, writes=0, renders=0, answered='', allowed='granted'
const modal={open:false},error={isConnected:true}
const makeFile=(name,data='clip')=>new File([data],name,{lastModified:time})
function folder(name){
 const map=new Map()
 return {
  name,kind:'directory',map,entries:()=>map.entries(),queryPermission:async()=>'granted',
  requestPermission:async({mode})=>{assert.equal(mode,'readwrite');writes++;return allowed},
  getFileHandle:async name=>map.get(name),
  removeEntry:async (name,opts)=>{assert.equal(opts.recursive,false);assert.equal(map.get(name).kind,'file');map.delete(name)},
  add(name,bytes){
   const handle={kind:'file',file:makeFile(name,bytes),getFile:async()=>handle.file,isSameEntry:async other=>other===handle}
   map.set(name,handle);return handle
  }
 }
}
const root=folder('Outplayed'),lol=folder('League of Legends'),other=folder('Fortnite')
root.map.set(lol.name,lol);root.map.set(other.name,other)
const first=lol.add('existing.mp4')
let rendered=false, sent=''
const ctx=vm.createContext({
 Date:class extends Date{static now(){return time}},crypto,File,Blob,URL,console,Error,
 window:{isSecureContext:true,showDirectoryPicker:async opts=>{assert.equal(opts.mode,'read');return root}},
 document:{hidden:false},navigator:{locks:{request:async(_,f)=>f()}},
 history:{pushState:(_,__,url)=>assert.equal(url,'#make')},
 cuts:[[0,10]],page:'home',busy:false,file:null,modal,selected:0,presets:[['IMPACT']],route:()=>ctx.page='make',
 icon:()=>'',esc:String,studioText:String,clock:String,btn:(id,name)=>id+name, $:s=>s==='#out-error'?error:null,$$:()=>[],
 dialog:(html,cls)=>Object.assign(modal,{html,className:cls,open:true}),closeDialog:()=>Object.assign(modal,{open:false,className:''}),
 toast:s=>answered=s,
 openMedia:async (f,record,mode)=>{assert.equal(mode,undefined);sent=f.name},user:{id:1},beginResult(){},failResult(){},exportMovie:async ()=>{rendered=true;renders++},
 storage:async (action,data)=>{if(action==='write')saved={...data,seen:[...data.seen]};if(action==='clear')saved=null;return saved}
})
vm.runInContext(readFileSync('public/outplayed.js','utf8')+`
outStorage=storage
probeMovie=async f=>f.name.startsWith('bad')?0:50
globalThis.watcher=outplayed`,ctx)
const action=(name,i)=>ctx.watcher.handle('out-'+name,{dataset:{i}})
const scan=()=>action('refresh')
const quiet=async()=>{time+=21000;await scan()}
time+=13*3600000
await action('connect')
assert.deepEqual([...saved.seen],['League of Legends/existing.mp4'])
time+=100
other.add('other.mp4');lol.add('note.jpg');lol.add('recording.tmp.mp4');lol.add('bad.webm')
await scan();await quiet()
assert.ok(!modal.open)
await action('recent',1)
assert.ok(!modal.html.includes('out-delete'))
await action('keep')
const h=lol.add('match.mp4')
await scan()
time+=16000;h.file=makeFile('match.mp4','more');await scan()
time+=6000;await scan();assert.ok(!modal.open)
await quiet()
assert.match(modal.html,/out-delete/)
assert.equal(writes,0)
allowed='denied';await action('delete')
assert.ok(lol.map.has('match.mp4'));assert.match(error.textContent,/권한/)
allowed='granted'
h.file=new File(['xxxx'],'match.mp4',{lastModified:h.file.lastModified})
await action('delete')
assert.ok(lol.map.has('match.mp4'));assert.match(error.textContent,/달라져/)
await action('keep')
assert.ok(lol.map.has('match.mp4'))
lol.add('declined.mp4')
await scan();await quiet()
assert.match(modal.html,/declined/)
await action('delete')
assert.ok(!lol.map.has('declined.mp4'));assert.equal(lol.map.get('existing.mp4'),first)
assert.ok(other.map.has('other.mp4'));assert.match(answered,/삭제/)
lol.add('accepted.mp4')
ctx.busy=true;await scan();await quiet();assert.ok(!modal.open)
ctx.busy=false;await scan();await quiet()
assert.match(modal.html,/accepted/)
await Promise.all([action('make'),action('make')])
assert.equal(sent,'accepted.mp4');assert.equal(renders,1);assert.ok(rendered&&lol.map.has(sent))
await quiet();assert.ok(!modal.open)
lol.add('changed.mp4')
await scan();await quiet()
lol.add('changed.mp4','different file')
await action('delete')
assert.ok(lol.map.has('changed.mp4'));assert.match(error.textContent,/다른 파일/)
await action('keep')
// The file that replaced the original prompt is a separate recording.
await quiet()
assert.match(modal.html,/changed.mp4/)
assert.ok(!modal.html.includes('out-delete'))
await action('keep')
lol.add('review.mp4')
await scan();await quiet()
await action('review')
assert.equal(sent,'review.mp4');assert.equal(renders,1)
await action('clear');assert.equal(saved,null);assert.ok(lol.map.has(sent))
// A match finished while disconnected. Recover just the newest one safely.
time+=3000
lol.add('catchup.mp4')
await action('connect');await quiet()
assert.match(modal.html,/catchup.mp4/)
assert.match(modal.html,/녹화 영상 자동 첨부 완료/)
assert.ok(!modal.html.includes('out-delete'))
await action('review')
assert.equal(sent,'catchup.mp4')
await quiet();assert.ok(!modal.open)
// A new match reuses a filename and is still growing at connect time.
time+=500
const growing=lol.add('existing.mp4','new recording')
ctx.document.hidden=true
await scan();await quiet()
assert.ok(!modal.open)
ctx.document.hidden=false
await scan()
assert.match(modal.html,/existing.mp4/)
assert.ok(!modal.html.includes('out-delete'))
await action('keep')
// Nested capture with preserved mtime and another unreadable file.
const nested=['Sessions','2026','December','30','Match','LoL_Game'].reduce((d,k)=>{
 const child=folder(k);d.map.set(k,child);return child
},root)
const locked=lol.add('locked.mp4')
locked.getFile=async()=>{throw Object.assign(Error('locked'),{name:'NotReadableError'})}
const moved=nested.add('game.mp4')
moved.file=new File(['data'],'game.mp4',{lastModified:1})
root.queryPermission=async()=>'prompt'
await scan()
assert.match(ctx.watcher.status(),/허용/)
root.queryPermission=async()=>'granted'
ctx.file={name:'draft.mp4'}
await scan();await quiet()
assert.match(modal.html,/game.mp4/)
assert.ok(!modal.html.includes('out-delete'))
ctx.confirm=()=>false
await action('review')
assert.equal(sent,'catchup.mp4')
ctx.confirm=()=>true
await action('review')
assert.equal(sent,'game.mp4')
assert.ok(lol.map.has('existing.mp4'))
await action('clear')
console.log('PASS: recovery, preview, nested recordings, permission, draft protection, replacement, background')
console.log('PASS: baseline, game scope, growth, unreadable files, denied permission, same-size change, exact delete, render once, changed identity, disconnect')
