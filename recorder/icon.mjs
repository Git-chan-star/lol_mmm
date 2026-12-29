import {writeFileSync} from 'node:fs'
// Rasterize the studio's M at tray and application icon sizes.
const points=[[3,50],[14,14],[24,14],[31,31],[48,14],[60,14],[49,50],[37,50],[43,32],[26,49],[19,32],[14,50]]
function inside(x,y){
 let hit=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [a,b]=points[i],[c,d]=points[j]
  if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit
 }
 return hit
}
const sizes=[16,32,48,64], head=Buffer.alloc(6+16*sizes.length)
head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4)
let offset=head.length
const icons=sizes.map((s,i)=>{
 const b=Buffer.alloc(40+4*s*s+4*Math.ceil(s/32)*s), n=6+i*16
 head[n]=head[n+1]=s;head.writeUInt16LE(1,n+4);head.writeUInt16LE(32,n+6)
 head.writeUInt32LE(b.length,n+8);head.writeUInt32LE(offset,n+12);offset+=b.length
 b.writeUInt32LE(40);b.writeUInt32LE(s,4);b.writeUInt32LE(2*s,8)
 b.writeUInt16LE(1,12);b.writeUInt16LE(32,14)
 for(let y=0;y<s;y++)for(let x=0;x<s;x++){
  let n=0
  for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++)n+=inside(64*(x+(dx+.5)/4)/s,64*(y+(dy+.5)/4)/s)
  const pos=40+4*((s-1-y)*s+x)
  for(let j=0;j<3;j++)b[pos+j]=Math.round(([14,11,10][j]*(16-n)+[57,255,192][j]*n)/16)
  b[pos+3]=255
 }
 return b
})
writeFileSync('recorder.ico',Buffer.concat([head,...icons]))
