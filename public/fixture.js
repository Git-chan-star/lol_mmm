async function fixture(M,count){
 const mp4=count>2&&await M.canEncodeVideo('avc',{width:640,height:360,bitrate:500000})&&
  await M.canEncodeAudio('aac',{sampleRate:48000,numberOfChannels:2,bitrate:128000})
 const out=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()})
 const c=canvas(640,360),g=c.getContext('2d')
 const video=new M.CanvasSource(c,{codec:mp4?'avc':'vp9',bitrate:500000,keyFrameInterval:2})
 const audio=new M.AudioBufferSource({codec:mp4?'aac':'opus',bitrate:128000})
 out.addVideoTrack(video);out.addAudioTrack(audio)
 await out.start()
 for(let j=0;j<count*2;j++){
  const pcm=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:mp4?2:1})
  if(j%2){
   const tone=pcm.getChannelData(0)
   for(let i=0;i<4800;i++)tone[i]=.6*Math.sin(i*Math.PI/30)
   if(mp4)pcm.copyToChannel(tone,1)
  }
  for(let i=0;i<30;i++){
   g.fillStyle=j%2&&i<3?'white':'black';g.fillRect(0,0,640,360)
   await video.add(j+i/30,1/30)
  }
  await audio.add(pcm)
 }
 video.close();audio.close();await out.finalize()
 const ext=mp4?'mp4':'webm'
 return new File([out.target.buffer],'갱플랭크.'+ext,{type:'video/'+ext})
}
