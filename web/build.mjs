// All assets and code are inlined. The browser packs AXG1 and compiles it
// using the actual AXIOM packer and WebAssembly backend inside this file.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const text = f=> readFileSync(f,'utf8').replaceAll('\r\n','\n');
const base64 = f=>readFileSync(f).toString('base64');
const test = process.env.DUST_TEST==='1';
const bundle=await build({absWorkingDir:process.cwd(),entryPoints:['src/main.js'],bundle:true,write:false,format:'iife',charset:'utf8',target:'es2021',legalComments:'inline',minify:true,define:{__TEST__:String(test)}});
const fonts = [['Anton','anton',400],['Condensed','barlow-condensed',700],['Barlow','barlow',500],['Barlow','barlow',700],['Mono','ibm-plex-mono',500]];
const licenses=new Set(['three','peerjs','peerjs-js-binarypack','@msgpack/msgpack','sdp','webrtc-adapter','eventemitter3']);
let css='';
for(const [name,font,weight] of fonts){
  const id='@fontsource/'+font;
  licenses.add(id);
  const file='node_modules/'+id+'/files/'+font+'-latin-'+weight+'-normal.woff2';
  css+='@font-face{font-family:'+name+';font-style:normal;font-weight:'+weight+';font-display:swap;src:url(data:font/woff2;base64,'+base64(file)+') format("woff2")}\n';
}
css+=text('src/style.css').replace('@HERO@',()=>base64('assets/cover.webp'));
css+=text('src/dialogs.css')+text('src/hud.css');
const notices=Array.from(licenses,id=>id+'\n'+text('node_modules/'+id+'/LICENSE'+(id==='webrtc-adapter'?'.md':''))).join('\n\n');
const tags={
  STYLE:css,
  SOURCE:text('../examples/dustwake.ax'),
  PACK:base64('../build/pack.wasm'),
  COMPILER:base64('../build/wasm.wasm'),
  SCRIPT:bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'),
  NOTICES:notices.replace(/<\/script/gi,'<\\/script')
};
const html=text('src/index.html').replace(/@@([A-Z]+)@@/g,(_,n)=>tags[n]);
mkdirSync('../build',{recursive:true});
const out='../build/'+(test?'test-':'')+'Dustwake.html';
writeFileSync(out,html);
console.log('Wrote',out,Buffer.byteLength(html),'bytes');
