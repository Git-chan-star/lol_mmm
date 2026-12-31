import {fonts} from './fonts.mjs'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {resolve,join,extname,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createReadStream,createWriteStream,statSync,mkdirSync,readdirSync,rmSync,renameSync} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
const root=dirname(fileURLToPath(import.meta.url)),folder=resolve(process.env.MAD_DATA||join(root,'data'))
mkdirSync(folder,{recursive:true})
const db=new DatabaseSync(join(folder,'mad.sqlite'))
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;')
db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,pass TEXT NOT NULL);'+
'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES users ON DELETE CASCADE,expires INTEGER);'+
'CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY,uid INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,title TEXT NOT NULL,champ TEXT,style TEXT,kind TEXT,seconds REAL,size INTEGER,format TEXT,created INTEGER,poster BLOB);'+
'CREATE INDEX IF NOT EXISTS library_idx ON videos(uid,created DESC)')
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='basic_left'))
 db.exec("ALTER TABLE users ADD COLUMN basic_left INTEGER NOT NULL DEFAULT 10")
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='plan'))
 db.exec("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'basic' CHECK(plan IN ('basic','pro'))")
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='remaining'))
 db.exec("ALTER TABLE users ADD COLUMN remaining INTEGER NOT NULL DEFAULT 100")
db.exec('CREATE TABLE IF NOT EXISTS receipts(uid INTEGER REFERENCES users ON DELETE CASCADE,job TEXT,PRIMARY KEY(uid,job))')
const run=(sql,...args)=>db.prepare(sql).run(...args),get=(sql,...args)=>db.prepare(sql).get(...args)
let codecs
const port=Number(process.env.PORT||4273),srv=createServer((req,res)=>route(req,res).catch(e=>{
 if(!e.status)console.error(e.message)
 if(!res.headersSent){res.writeHead(e.status||500,{'Content-Type':'application/json;charset=utf-8'});res.end(JSON.stringify({error:e.status?e.message:'처리 중 오류가 발생했어요. 저장 공간을 확인해 주세요.'}))}else res.destroy()
}))
srv.requestTimeout=3600000
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port')
const homeURL='http://127.0.0.1:'+port+'/'
function openPage(){
 if(process.argv.includes('--open')&&process.platform==='win32'){
  const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',homeURL],{windowsHide:true,stdio:'ignore',detached:true})
  child.on('error',()=>console.log('Visit '+homeURL));child.unref()
 }
}
srv.on('error',async err=>{
 if(err.code==='EADDRINUSE'){
  try{const r=await fetch(homeURL,{signal:AbortSignal.timeout(2000)})
   if(r.ok&&(await r.text()).includes('LoL Mad Movie Maker')){console.log('Already running: '+homeURL);openPage();return}
  }catch{}
 }
 console.error(err.message);process.exitCode=1
})
srv.listen(port,'127.0.0.1',()=>{
 for(const f of readdirSync(folder))if(/^[0-9a-f-]{36}\.part$/.test(f))rmSync(join(folder,f),{force:true})
 console.log('Mad Movie Maker  '+homeURL);openPage()
})
const bad=(message,status=400)=>{throw Object.assign(new Error(message),{status})}
const pack=t=>createHash('sha256').update(t).digest('hex')
const derive=(pwd,salt)=>promisify(scrypt)(pwd,salt,64,{N:131072,r:8,p:1,maxmem:192*1024**2})
const week=604800, attempts=new Map(),busy=new Set()
async function json(req,cap=8192){
 let chunks=[],n=0
 for await(const c of req){if((n+=c.length)>cap)bad('입력 크기가 너무 큽니다.',413);chunks.push(c)}
 try{return JSON.parse(Buffer.concat(chunks).toString())||{}}catch{bad('요청 형식을 확인해 주세요.')}
}
function file(req,res,path,type,privateFile=false,attachment=''){
 const size=statSync(path).size
 const range=req.headers.range
 let a=0,b=size-1
 if(range){
  const m=/^bytes=(\d*)-(\d*)$/.exec(range)
  if(m){a=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));if(m[1]&&m[2])b=Math.min(b,Number(m[2]))}
  if(!m||a>b||a>=size){res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return}
  res.setHeader('Content-Range','bytes '+a+'-'+b+'/'+size)
 }
 res.setHeader('Cache-Control',privateFile?'private, no-store':'no-cache')
 if(attachment)res.setHeader('Content-Disposition','attachment; filename="mad-movie.'+attachment+'"')
 res.writeHead(range?206:200,{'Content-Type':type,'Content-Length':b-a+1,'Accept-Ranges':'bytes'})
 if(req.method==='HEAD')return res.end()
 const input=createReadStream(path,{start:a,end:b});res.once('close',()=>input.destroy());input.on('error',()=>res.destroy()).pipe(res)
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.wav':'audio/wav','.zip':'application/zip'}
async function route(req,res){
 const host=req.headers.host,method=req.method
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(host))bad('잘못된 주소입니다.',403)
 if(!['GET','HEAD'].includes(method)&&(req.headers.origin!=='http://'+host||req.headers['x-studio']!=='1'))bad('접근할 수 없어요.',403)
 const url=new URL(req.url,'http://'+host),p=url.pathname
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://ddragon.leagueoflegends.com; connect-src 'self' https://upload.wikimedia.org blob: https://ddragon.leagueoflegends.com; media-src 'self' https://upload.wikimedia.org blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 const send=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
 if(!p.startsWith('/api/')){
  if(p==='/codecs.js'){
   try{
    if(!codecs){
     const {build}=await import('esbuild')
     codecs=(await build({entryPoints:['mediabunny'],absWorkingDir:root,write:false,bundle:true,platform:'browser',format:'iife',globalName:'MovieCodecs',target:'es2022',minify:true})).outputFiles[0].contents
    }
    res.writeHead(200,{'Content-Type':types['.js']});return res.end(codecs)
   }catch{bad('npm install 필요',503)}
  }
  const font=fonts.get(p.slice(1))
  if(font&&statSync(join(root,'node_modules',font),{throwIfNoEntry:false}))
   return file(req,res,join(root,'node_modules',font),'font/woff2')
  const name=p==='/'?'/index.html':p
  if(!/^\/(?:art\/)?[a-z0-9_-]+\.[a-z]+$/i.test(name)||!types[extname(name)]||!statSync(join(root,'public',name),{throwIfNoEntry:false}))bad('페이지를 찾을 수 없습니다.',404)
  return file(req,res,join(root,'public',name),types[extname(name)])
 }
 const token=pack(req.headers.cookie?.match(/(?:^|; *)mad=([a-f0-9]{64})/)?.[1]||'')
 const user=get('SELECT id,email,name,plan FROM users JOIN sessions ON users.id=sessions.uid WHERE token=? AND expires>?',token,Date.now())
 const cookie=(key,age)=>res.setHeader('Set-Cookie','mad='+key+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age)
 if(p==='/api/locale')return send({country:''})
 if(p==='/api/delivery')return send({enabled:false},503)
 if(p==='/api/me'&&method==='GET')return send(user||null)
 if(p==='/api/logout'&&method==='POST'){run('DELETE FROM sessions WHERE token=?',token);cookie('',0);return send(true)}
 if(['/api/login','/api/signup'].includes(p)&&method==='POST'){
  const data=await json(req),email=String(data.email||'').trim().toLowerCase(),name=String(data.name||'').trim(),pw=data.password,register=p.endsWith('signup')
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof pw!=='string'||pw.length<8||pw.length>128||register&&(!name||name.length>24))bad('이메일, 닉네임과 비밀번호(8~128자)를 확인해 주세요.')
  const now=Date.now(),times=(attempts.get(email)||[]).filter(t=>now-t<60000)
  if(times.length>=10||busy.size>=2||busy.has(email))bad('잠시 후 다시 시도해 주세요.',429)
  attempts.set(email,[...times,now]);busy.add(email)
  try{
   let row=get('SELECT * FROM users WHERE email=?',email)
   const salt=(!register&&row)?row.pass.split(':')[0]:randomBytes(16).toString('hex')
   const digest=await derive(pw,salt)
   if(register){
    if(row)bad('이미 등록된 이메일입니다. 로그인해 주세요.',409)
    const plan=data.plan==='pro'?'pro':'basic'
    row={id:run('INSERT INTO users (email,name,pass,plan) VALUES (?,?,?,?)',email,name,salt+':'+digest.toString('hex'),plan).lastInsertRowid,name,plan}
   }else if(!row||!timingSafeEqual(digest,Buffer.from(row.pass.split(':')[1],'hex')))bad('이메일 또는 비밀번호가 올바르지 않습니다.',401)
   const key=randomBytes(32).toString('hex')
   run('DELETE FROM sessions WHERE expires<=? OR token=?',now,token)
   run('INSERT INTO sessions VALUES (?,?,?)',pack(key),row.id,now+week*1000)
   cookie(key,week);return send({id:row.id,email,name:row.name,plan:row.plan})
  }finally{busy.delete(email)}
 }
 if(!user)bad('로그인이 필요합니다.',401)
 const uid=user.id
 if(p==='/api/pack'&&method==='POST'){
  const {job,renew}=await json(req)
  const row=get('SELECT plan,remaining,basic_left FROM users WHERE id=?',uid)
  const pro=row.plan==='pro',remaining=pro?row.remaining:row.basic_left
  if(!job){
   if(pro&&renew===true&&!remaining){run('UPDATE users SET remaining=100 WHERE id=?',uid);return send(100)}
   return send(remaining)
  }
  if(typeof job!=='string'||!/^[a-f0-9-]{36}$/i.test(job))bad('Invalid job')
  if(get('SELECT 1 FROM receipts WHERE uid=? AND job=?',uid,job))return send(remaining)
  if(!remaining)return send(-1)
  db.exec('BEGIN IMMEDIATE')
  try{
   run('INSERT INTO receipts VALUES(?,?)',uid,job)
   run(pro?'UPDATE users SET remaining=remaining-1 WHERE id=?':'UPDATE users SET basic_left=basic_left-1 WHERE id=?',uid)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  return send(remaining-1)
 }
 if(p==='/api/plan'&&method==='POST'){
  const {plan}=await json(req)
  if(!['basic','pro'].includes(plan))bad('Invalid plan')
  run('UPDATE users SET plan=? WHERE id=?',plan,uid)
  return send({...user,plan})
 }
 if(p==='/api/videos'&&method==='GET')return send(db.prepare('SELECT id,title,champ,style,kind,seconds,size,created,format,poster IS NOT NULL AS cover FROM videos WHERE uid=? ORDER BY created DESC').all(uid))
 if(p==='/api/videos'&&method==='POST'){
  const title=(url.searchParams.get('title')||'').trim().slice(0,80)
  const seconds=Number(url.searchParams.get('seconds')),length=Number(req.headers['content-length'])
  if(!title||!Number.isFinite(seconds)||seconds<=0||!length||length>8*1024**3)bad('제목, 재생 길이 또는 파일 용량(최대 8GB)을 확인해 주세요.')
  const id=randomUUID(),temp=join(folder,id+'.part'),dest=join(folder,id+'.video')
  let bytes=0,header=Buffer.alloc(0)
  try{
   await pipeline(req,new Transform({transform(c,enc,cb){bytes+=c.length;if(header.length<32)header=Buffer.concat([header,c.subarray(0,32)]);cb(null,c)}}),createWriteStream(temp,{flags:'wx'}))
   const format=header.subarray(4,8).toString()==='ftyp'?'mp4':header.subarray(0,4).toString('hex')==='1a45dfa3'?'webm':''
   if(!format||bytes!==length)bad('정상적인 MP4 또는 WebM 영상을 등록해 주세요.')
   if(url.searchParams.get('kind')==='edit'){
    const max=get('SELECT plan FROM users WHERE id=?',uid).plan==='pro'?30:10
    if(get("SELECT count(*) AS n FROM videos WHERE uid=? AND kind='edit'",uid).n>=max)
     bad('Library limit reached / 보관함 저장 한도에 도달했어요.',409)
   }
   renameSync(temp,dest)
   run('INSERT INTO videos VALUES (?,?,?,?,?,?,?,?,?,?,NULL)',id,uid,title,(url.searchParams.get('champ')||'').slice(0,50),(url.searchParams.get('style')||'').slice(0,30),url.searchParams.get('kind')==='edit'?'edit':'original',seconds,bytes,format,Date.now())
   return send({id},201)
  }catch(e){rmSync(temp,{force:true});rmSync(dest,{force:true});throw e}
 }
 const m=/^\/api\/videos\/([a-f0-9-]{36})(\/poster)?$/.exec(p)
 const video=m&&get('SELECT id,format FROM videos WHERE uid=? AND id=?',uid,m[1])
 if(!video)bad('영상을 찾을 수 없어요.',404)
 const id=video.id,path=join(folder,id+'.video')
 if(m[2]){
  if(method==='PUT'){
   const chunks=[];let n=0
   for await(const c of req){if((n+=c.length)>3000000)bad('썸네일은 3MB까지 저장됩니다.');chunks.push(c)}
   const jpg=Buffer.concat(chunks);if(jpg[0]!==255||jpg[1]!==216||jpg[2]!==255)bad('JPG 파일을 선택해 주세요.')
   run('UPDATE videos SET poster=? WHERE id=? AND uid=?',jpg,id,uid);return send(true)
  }
  const {poster}=get('SELECT poster FROM videos WHERE id=? AND uid=?',id,uid)
  if(!poster)bad('저장된 썸네일이 없어요.',404)
  res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private,no-store'});return res.end(poster)
 }
 if(method==='DELETE'){rmSync(path,{force:true});run('DELETE FROM videos WHERE id=? AND uid=?',id,uid);return send(true)}
 if(method==='PATCH'){
  const {title}=await json(req);if(typeof title!=='string'||!title.trim()||title.length>80)bad('제목을 입력해 주세요.')
  run('UPDATE videos SET title=? WHERE id=? AND uid=?',title.trim(),id,uid);return send(true)
 }
 if(method==='GET'||method==='HEAD')return file(req,res,path,'video/'+video.format,true,url.searchParams.has('download')?video.format:'')
 bad('지원하지 않는 요청입니다.',405)
}
