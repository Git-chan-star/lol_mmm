// Riot Data Dragon supplies only public champion metadata and splash art.
// Match videos, Riot IDs and user-entered names never leave this browser.
const Artwork=(()=>{
 const host='https://ddragon.leagueoflegends.com'
 const clean=s=>s.toLowerCase().replace(/[\s.'’&/·-]/g,'')
 let catalog,version,counter=0,active
 async function json(url){
  const r=await fetch(host+url,{signal:AbortSignal.timeout(9000)})
  if(!r.ok)throw Error('일러스트 목록을 읽지 못했어요.')
  return r.json()
 }
 async function list(){
  if(!catalog){
   version=(await json('/api/versions.json'))[0]
   const info=await json('/cdn/'+version+'/data/ko_KR/champion.json')
   catalog=Object.values(info.data)
  }
  return catalog
 }
 function status(message){
  $('#artStatus').textContent=message
 }
 function reset(){
  counter++;posterArt?.close?.();posterArt=null;active=null
  if($('#thumb'))mark()
 }
 async function show(){
  const seq=++counter,skin=$('#skin').value
  posterArt?.close?.();posterArt=null;mark()
  if(!active)return
  status('일러스트를 불러오고 있어요.')
  try{
   const r=await fetch(host+'/cdn/img/champion/splash/'+active.id+'_'+Number(skin)+'.jpg',{signal:AbortSignal.timeout(10000)})
   if(!r.ok)throw Error()
   const bmp=await createImageBitmap(await r.blob())
   if(seq!==counter){bmp.close();return}
   posterArt=bmp;mark();status(active.name+' · '+$('#skin').selectedOptions[0].textContent)
  }catch{if(seq===counter)status('일러스트를 불러오지 못했어요. 다른 스킨을 선택하거나 이미지를 직접 올려 주세요.')}
 }
 async function select(){
  reset()
  const seq=counter
  $('#skin').replaceChildren();$('#coverPick').value=''
  const input=$('#champ').value.split(',')[0].trim()
  if(!input)return status('챔피언을 선택하면 일러스트를 가져와요.')
  try{
   const all=await list()
   if(seq!==counter)return
   const found=all.find(c=>[c.name,c.id].some(n=>clean(n)===clean(input)))||(input==='갱플'&&all.find(c=>c.id==='Gangplank'))
   if(!found)return status('목록에서 챔피언을 선택해 주세요.')
   const data=await json('/cdn/'+version+'/data/ko_KR/champion/'+found.id+'.json')
   if(seq!==counter)return
   active=found
   for(const s of data.data[found.id].skins)$('#skin').add(new Option(s.num?s.name:'기본 스킨',String(s.num)))
   await show()
  }catch{if(seq===counter)status('챔피언 목록 연결 실패 · 직접 일러스트를 올릴 수 있어요.')}
 }
 async function init(){
  const target=$('#champ')
  target.oninput=select;$('#skin').onchange=show
  $('#coverPick').onchange=async e=>{
   const image=e.target.files[0]
   if(!image)return
   const seq=++counter
   try{
    const bmp=await createImageBitmap(image)
    if(seq!==counter){bmp.close();return}
    posterArt?.close?.();posterArt=bmp;mark();status('직접 올린 일러스트')
   }catch{toast('이미지 파일을 확인해 주세요.')}
  }
  const seq=counter
  try{
   const all=await list()
   if($('#champ')!==target)return
   for(const c of all)$('#champions').append(new Option(c.id,c.name))
   if(seq!==counter)return
   if(!target.value){
    const name=clean($('#title').value.split(/vs|대전/i)[0])
    const guessed=all.filter(c=>name.includes(clean(c.name))||name.includes(clean(c.id)))
    if(guessed.length===1)target.value=guessed[0].name
    else if(name.includes('갱플'))target.value='갱플랭크'
   }
   await select()
  }catch{if(seq===counter)status('목록 연결 실패 · 직접 일러스트를 올릴 수 있어요.')}
 }
 return {init,reset}
})()
