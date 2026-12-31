import assert from 'node:assert/strict'
import handler,{serve,gmail} from './api/delivery.mjs'
// No live credentials, storage or outbound network.
process.env.SUPABASE_SERVICE_ROLE_KEY='local-fixture'
process.env.CRON_SECRET='local-cron'
const sent=[],tickets=new Map(),slots=new Set(),removed=[]
const response={json:data=>data}
const db={
 auth:{getUser:async key=>key==='valid'?{data:{user:{email:'member@example.invalid',email_confirmed_at:'now'}}}:{error:true}},
 storage:{from(name){
  assert.equal(name,'mad-delivery')
  return {
   createSignedUploadUrl:path=>({data:{token:'signed-'+path}}),
   createSignedUrl:(path,expires)=>{assert.equal(expires,86400);return {data:{signedUrl:'https://example.invalid/'+path}}},
   remove:paths=>{removed.push(...paths);return {}}
  }
 }},
 from(name){
  let filters=[],changes,del=false
  const matches=()=>[...tickets.values()].filter(r=>filters.every(f=>f(r)))
  return {
   insert(data){
    if(name==='mad_mail_rates'){
     if(data.some(d=>slots.has(d.slot)))return {error:{code:'23505'}}
     data.forEach(d=>slots.add(d.slot));return {}
    }
    tickets.set(data.id,{created:new Date().toISOString(),attempts:0,...data})
    return {}
   },
   update(p){changes=p;return this},select(){return this},delete(){del=true;return this},
   eq(k,v){filters.push(r=>r[k]===v);return this},
   lt(k,v){filters.push(r=>r[k]<v);return this},
   limit(n){return {data:matches().slice(0,n)}},
   in(k,ids){if(del)ids.forEach(id=>tickets.delete(id));return {}},
   maybeSingle(){
    const row=matches()[0]
    if(row&&changes)Object.assign(row,changes)
    return {data:row?{...row}:null}
   }
  }
 }
}
process.env.GMAIL_USER='fixture@gmail.com'
process.env.GMAIL_APP_PASSWORD='abcd efgh ijkl mnop'
const transport=opts=>{
 assert.equal(opts.secure,true)
 assert.equal(opts.auth.pass.length,16)
 return {async sendMail(m){sent.push({...m,to:m.to.map(x=>x.address)});return {accepted:m.to}},close(){}}
}
const mail=(...args)=>gmail(...args,transport)
const config=()=>handler({method:'GET',headers:{}},{...response,setHeader(){}})
assert.equal((await config()).enabled,true)
process.env.GMAIL_APP_PASSWORD='abcd\u200befgh\u00a0ijkl mnop'
assert.equal((await config()).enabled,true)
process.env.GMAIL_APP_PASSWORD='short'
assert.equal((await config()).enabled,false)
delete process.env.GMAIL_APP_PASSWORD
assert.equal((await config()).enabled,false)
process.env.GMAIL_APP_PASSWORD='abcdefghijklmnop'
const request=(body,authorization)=>serve({method:'POST',headers:{authorization,'content-type':'application/json','x-studio':'1'},body},response,db,mail)
globalThis.fetch=async(url,opts)=>{
 assert.match(url,/^https:\/\/example\.invalid\//)
 assert.equal(opts.headers.Range,'bytes=0-11')
 return new Response(Buffer.from('0000ftypisom'),{status:206})
}
const email='guest@example.invalid'
const {id}=await request({action:'code',email})
assert.equal(sent.length,1)
await assert.rejects(request({action:'code',email}),{status:429})
const code=sent[0].text.slice(0,6),verify={id,email,action:'verify',ext:'mp4',code}
await assert.rejects(request({...verify,code:'000000'}),{status:403})
await assert.rejects(request({...verify,email:'other@example.invalid'}),{status:403})
const guest=await request(verify)
assert.ok(guest.token.endsWith(guest.path))
await assert.rejects(request(verify),{status:410})
const fake={action:'send',email:'other@example.invalid',path:'untrusted',id}
await request(fake)
assert.deepEqual(sent[1].to,[email])
assert.ok(sent[1].text.includes(guest.path))
await assert.rejects(request(fake),{status:409})
slots.clear()
await assert.rejects(request({action:'member',ext:'mp4'}),{status:401})
const member=await request({action:'member',email,ext:'mp4'},'Bearer valid')
await request({action:'send',id:member.id})
assert.deepEqual(sent[2].to,['member@example.invalid'])
tickets.get(id).created='2000-01-01T00:00:00.000Z'
await serve({method:'GET',headers:{authorization:'Bearer local-cron'}},response,db)
assert.deepEqual(removed,[guest.path])
assert.equal(tickets.size,1)
slots.clear()
await assert.rejects(request({action:'test'}),{status:401})
await request({action:'test',email},'Bearer valid')
assert.deepEqual(sent.at(-1).to,['member@example.invalid'])
assert.doesNotMatch(sent.at(-1).text,/https:/)
await assert.rejects(gmail(email,'test','test','test',()=>({sendMail:async()=>({accepted:[]}),close(){}})),{status:502})
console.log('PASS: mocked delivery, rate limit, guest OTP, member identity, single use, cleanup')
