// A single edit decision list maps both video frames and PCM samples to
// source timestamps. Only the output grid is quantized, never decode time.
const Timeline=(()=>{
 const fps=30,hz=48000
 function plan(cuts,flow){
  let cursor=0
  return cuts.map(c=>{
   const [a,b]=c,hits=(c.scene?.hits?.length?c.scene.hits:[c.hit??c.scene?.peak]).filter(t=>t>=a&&t<b)
   const peak=hits.at(-1)
   const left=flow&&peak!=null?Math.max(a,peak-.48):b
   const right=left===b?b:Math.min(b,peak+.12)
   const slow=(right-left)/.64,span=left-a+slow+b-right
   const frames=Math.max(1,Math.round(span*fps)),start=cursor
   cursor+=frames
   function source(u){
    const t=u*span*fps/frames
    if(t<=left-a)return a+t
    if(t<=left-a+slow)return left+(t-left+a)*.64
    return right+t-(left-a)-slow
   }
   return {a,b,start,frames,source,hits,scene:c.scene}
  })
 }
 // Each decoded audio packet carries its own PTS. Write only the part
 // overlapping this cut. Preserve gaps and stream offsets as silence.
 async function mix(c,sink,music,volume,musicVol,check){
  const len=c.frames*(hz/fps)
  const out=new AudioBuffer({numberOfChannels:2,length:len,sampleRate:hz})
  const channels=[out.getChannelData(0),out.getChannelData(1)]
  let i=0,found=false
  if(sink&&volume>0){
   for await(const {buffer,timestamp} of sink.buffers(Math.max(0,c.a-.2),c.b)){
    check()
    const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l
    while(i<len){
     const offset=(c.source(i/hz)-timestamp)*buffer.sampleRate
     if(offset>=l.length)break
     if(offset>=0){
      const k=Math.floor(offset),n=Math.min(l.length-1,k+1),d=offset-k
      const gain=volume*Math.min(1,i/192,(len-i)/192)
      channels[0][i]=(l[k]+d*(l[n]-l[k]))*gain
      channels[1][i]=(r[k]+d*(r[n]-r[k]))*gain
      found=true
     }
     i++
    }
   }
   if(!found)throw Error('이 구간에서 게임 오디오를 읽지 못했어요. 원본의 소리와 구간을 확인해 주세요.')
  }
  if(music&&musicVol){
   for(let ch=0;ch<2;ch++){
    const src=music.getChannelData(Math.min(ch,music.numberOfChannels-1))
    for(let j=0;j<len;j++){
     const m=Math.floor((j+c.start*hz/fps)*music.sampleRate/hz)%src.length
     channels[ch][j]=Math.max(-1,Math.min(1,channels[ch][j]+src[m]*musicVol))
    }
   }
  }
  return out
 }
 return {fps,plan,mix}
})()
if(typeof module!=='undefined')module.exports=Timeline
