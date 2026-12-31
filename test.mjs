import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const dir=mkdtempSync(join(tmpdir(),'madtest-')),port=48000+Math.floor(Math.random()*11000)
const base='http://127.0.0.1:'+port
let server
async function start(){
 server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:port,MAD_DATA:dir},stdio:['ignore','pipe','inherit']})
 await once(server.stdout,'data')
}
async function stop(){if(server&&server.exitCode===null){let done=once(server,'close');server.kill();await done}}
const user={name:'Test',email:'test@example.invalid',password:crypto.randomUUID()}
async function req(path,method='GET',cookie='',data,code=200,extras={}){
 let res=await fetch(base+path,{method,headers:{'X-Studio':'1',origin:base,cookie,...extras},body:Buffer.isBuffer(data)?data:JSON.stringify(data)})
 assert.equal(res.status,code,path+' returned '+res.status);return res
}
const sign=async (path,u)=>(await req('/api/'+path,'POST','',u)).headers.get('set-cookie').split(';')[0]
try{
 await start()
 for(let a of ['/','/media.js','/outplayed.js','/icons.js','/app.js','/render.js','/editor.css','/style.css','/art/hero.webp','/art/covers.webp'])await req(a)
 const zip=await req('/MadMovieRecorder-0_1_0-x64.zip')
 assert.equal(zip.headers.get('content-type'),'application/zip')
 const bytes=Buffer.from(await zip.arrayBuffer())
 assert.equal(bytes.readUInt32LE(0),0x04034b50)
 assert.ok(bytes.includes(Buffer.from('MadMovieRecorder.exe')))
 await req('/data/mad.sqlite','GET','',undefined,404)
 await req('/api/videos','GET','',undefined,401)
 const a=await sign('signup',user)
 await req('/api/signup','POST','',user,409)
 const b=await sign('signup',{...user,email:'other@example.invalid'})
 await req('/api/login','POST','',{...user,password:'badpassword'},401)
 const url='/api/videos?seconds=8&kind=edit&title='+encodeURIComponent('한타 테스트')
 await req(url,'POST',a,Buffer.from('invalid'),400)
 const payload=Buffer.from('000000186674797069736f6d41414141414141414141414141414141','hex')
 let {id}=await (await req(url,'POST',a,payload,201)).json(),p='/api/videos/'+id
 await req(p+'/poster','PUT',a,Buffer.from([255,216,255,217]))
 await req(p,'PATCH',a,{title:'바론 스틸'})
 await req(p,'DELETE',a,undefined,403,{origin:'https://example.invalid'})
 await req('/api/logout','POST',a,{})
 await req(p,'GET',a,undefined,401)
 await stop();await start()
 const c=await sign('login',user)
 assert.equal((await (await req('/api/videos','GET',c)).json())[0].title,'바론 스틸')
 assert.equal((await (await req('/api/videos','GET',b)).json()).length,0)
 for(let method of ['GET','DELETE','PATCH'])await req(p,method,b,undefined,404)
 await req(p+'/poster','GET',b,undefined,404)
 await req(p+'/poster','GET',c)
 const r=await req(p,'GET',c,undefined,206,{Range:'bytes=4-7'})
 assert.equal(await r.text(),'ftyp')
 assert.ok((await req(p+'?download','GET',c)).headers.get('content-disposition').includes('attachment'))
 await req(p,'DELETE',c);await req(p,'GET',c,undefined,404)
 const me=async()=> (await req('/api/me','GET',c)).json()
 assert.equal((await me()).plan,'basic')
 await req('/api/plan','POST',c,{plan:'premium'},400)
 const fill=async n=>{for(let i=0;i<n;i++)await req(url,'POST',c,payload,201)}
 await fill(9)
 const race=await Promise.all([1,2].map(()=>fetch(base+url,{method:'POST',headers:{cookie:c,origin:base,'X-Studio':'1'},body:payload})))
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409])
 await req(url.replace('edit','original'),'POST',c,payload,201)
 await req('/api/plan','POST',c,{plan:'pro'})
 await stop();await start()
 assert.equal((await me()).plan,'pro')
 const pack=async data=>(await req('/api/pack','POST',c,data)).json()
 const job=crypto.randomUUID()
 assert.equal(await pack({}),100)
 assert.equal(await pack({job}),99)
 assert.equal(await pack({job}),99)
 await req('/api/plan','POST',c,{plan:'basic'})
 assert.equal(await pack({}),10)
 for(let i=9;i>=0;i--)assert.equal(await pack({job:crypto.randomUUID()}),i)
 assert.equal(await pack({renew:true}),0)
 assert.equal(await pack({job:crypto.randomUUID()}),-1)
 await req('/api/plan','POST',c,{plan:'pro'})
 assert.equal(await pack({renew:true}),99)
 for(let i=98;i>=0;i--)assert.equal(await pack({job:crypto.randomUUID()}),i)
 assert.equal(await pack({job:crypto.randomUUID()}),-1)
 assert.equal(await pack({renew:true}),100)
 await fill(20)
 await req(url,'POST',c,payload,409)
 await req('/api/plan','POST',c,{plan:'basic'})
 assert.equal((await (await req('/api/videos','GET',c)).json()).length,31)
 await req(url,'POST',c,payload,409)
 assert.equal(await pack({}),0)
 console.log('PASS: Basic 10/10 and Pro 100/30, concurrent writes, restart, downgrade')
 console.log('PASS: assets, signup, sessions, duplicate, upload, owner isolation, restart, thumbnail, seek, save, delete')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
