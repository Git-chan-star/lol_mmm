import {fonts} from './fonts.mjs'
import {cp,readFile,writeFile,readdir} from 'node:fs/promises'
import {build} from 'esbuild'
await cp('public','dist',{recursive:true})
for(const [name,source] of fonts){
 const pkg='node_modules/'+source.split('/').slice(0,source.startsWith('@')?2:1).join('/')
 await cp('node_modules/'+source,'dist/'+name)
 // Pretendard v1.3.9 ships its license separately, copied with public/ above.
 if(name==='pretendard.woff2'){
  await readFile('dist/pretendard-license.txt')
  continue
 }
 const license=(await readdir(pkg)).find(path=>/^(license|ofl)(\..*)?$/i.test(path))
 if(!license)throw Error('Missing font license for '+name)
 await cp(pkg+'/'+license,'dist/'+name.replace('.woff2','-license.txt'))
}
// Pass only the public Web Analytics endpoints through this custom esbuild build.
const analytics=JSON.parse(process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG || '{}').analytics || {}
const {scriptSrc,viewEndpoint,eventEndpoint}=analytics
await build({
 entryPoints:['cloud.mjs'],outfile:'dist/cloud.js',bundle:true,format:'iife',
 platform:'browser',target:'es2022',minify:true,
 define:{__VERCEL_ANALYTICS__:process.env.VERCEL==='1'
  ?JSON.stringify({scriptSrc,viewEndpoint,eventEndpoint}):'null'}
})
for(const entry of ['index.html','result.html']){
const page=await readFile('public/'+entry,'utf8')
const inject='<script src="./icons.js">'
if(!page.includes(inject))throw Error('Missing client entry')
await writeFile('dist/'+entry,page.replace(inject,'<script src="./cloud.js"></script>'+inject))
}

await build({entryPoints:['mediabunny'],outfile:'dist/codecs.js',bundle:true,
 platform:'browser',format:'iife',globalName:'MovieCodecs',target:'es2022',minify:true})
