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
 Date:class extends Date{static now(){return time}},crypto,File,Blob,console,Error,
 window:{isSecureContext:true,showDirectoryPicker:async opts=>{assert.equal(opts.mode,'read');return root}},
 document:{hidden:false},navigator:{locks:{request:async(_,f)=>f()}},
 history:{pushState:(_,__,url)=>assert.equal(url,'#make')},
 cuts:[[0,10]],page:'home',busy:false,file:null,modal,selected:0,presets:[['IMPACT']],route:()=>ctx.page='make',
 icon:()=>'',esc:String,clock:String,btn:(id,name)=>id+name, $:s=>s==='#out-error'?error:null,$$:()=>[],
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
lol.add('review.mp4')
await scan();await quiet()
await action('review')
assert.equal(sent,'review.mp4');assert.equal(renders,1)
await action('clear');assert.equal(saved,null);assert.ok(lol.map.has(sent))
console.log('PASS: baseline, game scope, growth, unreadable files, denied permission, same-size change, exact delete, render once, changed identity, disconnect')
