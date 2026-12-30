(()=>{
 const codes={KR:'ko',JP:'ja',CN:'zh',TW:'zh-Hant',HK:'zh-Hant',DE:'de',AT:'de',FR:'fr',ES:'es',MX:'es',CL:'es',CO:'es',AR:'es',PE:'es',BR:'pt',PT:'pt',VN:'vi',TR:'tr',IT:'it',RU:'ru',PL:'pl',TH:'th',ID:'id',NL:'nl',UA:'uk',US:'en',GB:'en',IE:'en',AU:'en',NZ:'en'}
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
 const pref=()=>{try{return localStorage.getItem('studio-language')}catch{return null}}
 const fallback=navigator.language.split('-')[0]
 let lang=pref()||fallback||'en',translator
 const translations=new Map(),sources=new WeakMap()
 const partial=['개 선택 · 중요도순으로 고르고 시간순으로 재생해요.',' 필터를 바꾸거나 직접 장면을 추가하세요.',' 우측 상단 K/D/A가 가려져 일부 교전을 놓쳤을 수 있어요.','개 · 게임 시계와 영상의 시차를 확인하세요.','영상 범위와 일치한 기록','교전 후보','개 중','개 구간 ·','위 ·','매드무비 제작 중 ·','교전 분석 중 ·','Outplayed 연결됨 ·','새 녹화','개 확인','매드무비','원본','역전 백도어 후보','수적 열세 교전 승리 추정','1대2 또는 1대3 승리 추정','다대일 5% 생존 추정','체력 5% 이하 생존 추정','킬 연속','교전 중 처치','어시스트','집중 교전','8초 이상 생존 확인','주변 적 체력 감소 약','체력 약','%p 감소','처치 대상에게 준 기록 피해','기록 #','적 2명 이상 접근 추정','킬'].map(k=>k.trim())
 function label(raw){
  if(lang==='ko'||!/[가-힣]/.test(raw))return raw
  const key=raw.trim()
  if(own(studioLabels,key))return raw.replace(key,translations.get(key)||studioLabels[key])
  if(!/^(?:\d|Lv\.|교전|영상 범위|매드무비|원본|Outplayed 연결됨|새 녹화|킬 |기록|적 |체력 |주변 적|처치 대상|역전 |수적 |다대일|집중 |어시스트)/.test(key))return raw
  for(const k of partial)if(raw.includes(k))raw=raw.replaceAll(k,studioLabels[k])
  return raw
 }
 globalThis.studioText=label
 function apply(node,attr){
  const raw=attr?node.getAttribute(attr):node.nodeValue
  if(!raw)return
  const state=sources.get(node)||{}
  const original=state[attr]?.last===raw?state[attr].source:raw
  if(!/[가-힣]/.test(original))return
  const value=label(original)
  state[attr]={last:value,source:original};sources.set(node,state)
  if(value!==raw){if(attr)node.setAttribute(attr,value);else node.nodeValue=value}
  const key=original.trim()
  if(translator&&own(studioLabels,key)&&!translations.has(key)){
   translations.set(key,studioLabels[key])
   translator.translate(studioLabels[key]).then(text=>{
    translations.set(key,text);if(node.isConnected)apply(node,attr)
   }).catch(()=>{})
  }
 }
 function walk(node){
  const el=node.nodeType===3?node.parentElement:node
  if(!el||el.nodeType!==1||el.closest('script,style,[translate=no],.filename,.profile,.language,datalist,#skin,.out-recent button span'))return
  if(node.nodeType===3){apply(node);return}
  for(const a of ['placeholder','aria-label'])apply(node,a)
  for(const child of node.childNodes)walk(child)
 }
 function refresh(){document.documentElement.lang=lang==='ko'||translator?lang:'en';walk(document.body)}
 new MutationObserver(changes=>{
  for(const c of changes)if(c.type==='childList'){for(const n of c.addedNodes)walk(n)}else walk(c.target)
 }).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','aria-label']})
 const geo=location.protocol==='file:'?Promise.resolve(''):fetch('/api/locale',{signal:AbortSignal.timeout(2200)}).then(r=>r.ok?r.json():{}).then(r=>r.country).catch(()=>'')
 document.addEventListener('DOMContentLoaded',async()=>{
  const select=document.querySelector('.language')
  const country=await geo
  const auto=codes[country]||fallback||'en'
  lang=pref()||auto
  if(select){
   select.value=pref()||''
   select.onchange=()=>{
    if(document.querySelector('#source')&&!confirm(label('편집 화면을 나가면 저장하지 않은 작업이 사라져요. 이동할까요?'))){select.value=pref()||'';return}
    try{localStorage.setItem('studio-language',select.value);location.reload()}catch{lang=select.value||auto;refresh()}
   }
  }
  refresh()
  if(!['ko','en'].includes(lang)&&globalThis.Translator){
   const options={sourceLanguage:'en',targetLanguage:lang}
   const activate=async()=>{translator=await Translator.create(options);refresh()}
   try{
    const status=await Translator.availability(options)
    if(status==='available')await activate()
    else if(select&&status==='downloadable'){
     const b=document.createElement('button')
     b.className='subtle';b.textContent='Translate · '+lang
     b.onclick=async()=>{b.disabled=true;try{await activate();b.remove()}catch{b.disabled=false}}
     select.before(b)
    }
   }catch{}
  }
 })
})()
