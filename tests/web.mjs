// No JS compiler or engine is used as a substitute for either AXIOM target.
// Build both versions with web/build.cmd or web/build.sh before running this.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildGame,Simulation,controls,row,WORDS,CAP} from '../web/src/sim.js';
import {Pilots} from '../web/src/bots.js';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const get=file=>readFileSync('build/'+file);
const equal=(a,b)=>assert(Buffer.from(a).equals(Buffer.from(b)),'binary output differs');
const mod=name=>new WebAssembly.Module(get(name+'.wasm'));
function run(module,bin,err){
  const {memory,run}=new WebAssembly.Instance(module).exports;
  const bytes=new Uint8Array(memory.buffer);
  const sys=new Uint32Array(memory.buffer,0x4000,7);
  sys[0]=bin.length;
  bytes.set(bin,0x530000);
  const n=run();
  if(err){
    assert.equal(n,-1);
    assert.deepEqual([sys[5],sys[6]],err);
    return;
  }
  assert(n>=0&&n<=8388608,'tool gave '+n+' bytes, error '+sys[5]+' at '+sys[6]);
  return bytes.slice(0xd40000,0xd40000+n);
}
const compile=mod('wasm'),pack=mod('pack');
for(const name of ['wasm','axiom','pack','start','box','dustwake']){
  equal(run(compile,get(name+'.axg')),get(name+'.wasm'));
}
for(const name of ['skytrail','box','start','dustwake']){
  const graph=run(pack,readFileSync('examples/'+name+'.ax'));
  equal(graph,get(name+'.axg'));
  equal(run(mod('axiom'),graph),get(name+'.exe'));
}
equal(run(mod('box'),readFileSync('examples/size.txt')),get('box.obj'));
run(mod('dustwake'),Buffer.alloc(12),[51,12]);
console.log('OK  WebAssembly fixed point, AXG1 listings, native executables, OBJ and tool diagnostics');

const draws=[];
const start=new WebAssembly.Instance(mod('start'),{env:{draw:(...args)=>draws.push(args)}}).exports;
const sys=new Uint32Array(start.memory.buffer,0x4000,5);
sys[1]=2;assert.equal(start.run(),0);
assert.deepEqual(draws[0],[39,0x10132b,0,0,0,0]);
assert.deepEqual(draws[2],[40,235,206,16,16,0x32eec9]);
sys[0]++;draws.length=0;start.run();
assert.equal(draws[2][1],238);
for(const name of ['skytrail','sunfall','rally']){
  let calls=0;
  const instance=new WebAssembly.Instance(new WebAssembly.Module(run(compile,get(name+'.axg'))),{env:{draw:()=>calls++}});
  assert.equal(instance.exports.run(),0);
  assert(calls>0);
}
console.log('OK  Game imports, persistent slots and four games issuing draw calls');

const node=(op,a=0,imm=0)=>{
  const n=Buffer.alloc(16);
  n.writeUInt16LE(op);n.writeUInt16LE(a,2);n.writeUInt32LE(imm,12);
  return n;
};
const graph=(nodes,kind=0,data=Buffer.alloc(0))=>{
  const header=Buffer.alloc(16);
  header.write('AXG1');header.writeUInt32LE(kind,4);
  header.writeUInt32LE(nodes.length,8);header.writeUInt32LE(data.length,12);
  return Buffer.concat([header,...nodes,data]);
};
const one=node(1,0,1);
for(const [bytes,err,at] of [
  [Buffer.alloc(0),10,0],[graph([one],2),11,0],[graph([]),12,0],
  [graph([one]).subarray(0,30),13,0],[graph([node(49)]),14,1],
  [graph([node(39)]),15,1],[graph([node(33)],1),15,1],[graph([node(2,0,4096)]),16,1],
  [graph([node(1,1)]),17,1],[graph([node(5,1)]),18,1],[graph([node(3),node(5,1)]),19,2],
  [graph([node(29),one,node(30),node(5,2)]),19,4],[graph(Array(65).fill(node(31))),20,65],
  [graph([node(29)]),21,1],[graph([node(31),node(30)]),21,2],
  [graph(Array(50000).fill(one)),12,0]
])run(compile,bytes,[err,at]);
const big=run(compile,graph([...Array(49998).fill(one),node(37,49998)]));
equal(run(new WebAssembly.Module(big),Buffer.alloc(0)),Buffer.from([0]));
const input=Buffer.from('tool\nconst addr 4194303\ndata32 b addr\nout32 0 b\nfinish 4\n');
const blank=run(pack,input);
const payload=Buffer.alloc(4194304);payload[payload.length-1]=91;
const code=Buffer.concat([blank,payload]);code.writeUInt32LE(payload.length,12);
equal(run(new WebAssembly.Module(run(compile,code)),Buffer.alloc(0)),Buffer.from([91,0,0,0]));
console.log('OK  Validation errors, scopes, 49,999 locals plus zero and 4 MiB payload');

const html=get('Dustwake.html').toString();
const body=id=>{
  const start='id="'+id+'">';
  const i=html.indexOf(start);
  assert(i>=0);
  return html.slice(i+start.length,html.indexOf('</script>',i));
};
assert(!html.includes('testPeerServer')&&!html.includes('window.lab='));
assert(!/<script[^>]*\bsrc=|<link[^>]*href="https?:|url\(https?:/i.test(html));
const scripts={rules:body('rules'),packer:body('packer'),compiler:body('compiler')};
globalThis.document={getElementById:id=>({textContent:scripts[id]})};
const game=buildGame();
delete globalThis.document;
equal(game.graph,get('dustwake.axg'));equal(game.code,get('dustwake.wasm'));
assert.equal(game.boxes.length,29);
const changed=game.listing.replace('const rifleSize 26','const rifleSize 19');
const edited=new Simulation(new WebAssembly.Module(run(compile,run(pack,Buffer.from(changed)))));
edited.start([{}],{limit:5});
assert.equal(edited.state[row(0)+13],19);
console.log('OK  Standalone HTML compiles its own source and changing the AXIOM listing changes gameplay');

const folder=mkdtempSync('build/web-test-');
let compared=0;
try{
  const sim=new Simulation(game.mod),w=sim.state;
  const a=w.subarray(row(0),row(1)),b=w.subarray(row(1),row(2));
  function step(check=false){
    if(check){
      const from=folder+'/in.bin',to=folder+'/out.bin';
      writeFileSync(from,new Uint8Array(w.buffer,w.byteOffset,WORDS*4));
      const cmd=['build/dustwake.exe',from,to];
      if(process.platform!=='win32')cmd.unshift(process.env.WINE||'wine');
      execFileSync(cmd[0],cmd.slice(1),{timeout:20000});
      sim.step();
      equal(new Uint8Array(w.buffer,w.byteOffset,WORDS*4),readFileSync(to));compared++;
    }else sim.step();
  }
  w[1]=18000;w[2]=5;w[4]=2;a[0]=b[0]=1;
  step(true);step();
  assert.equal(a[7],100);assert.equal(b[7],100);
  a[1]=b[1]=1900;a[2]=b[2]=0;a[3]=1520;b[3]=600;a[8]=b[8]=0;
  a[38]=-4096;a[39]=1;
  step(true);assert.equal(b[7],60);assert.equal(a[25],1);
  for(let i=0;i<12;i++)step(i===11);
  assert.equal(a[10],1);assert.equal(b[11],1);assert.equal(b[9],138);
  a[39]=0;
  for(let j=0;j<138;j++)step(j===137);
  assert.equal(b[31],2);assert.equal(b[7],100);assert(b[8]>0);
  a[1]=b[1]=0;a[2]=b[2]=0;a[3]=700;b[3]=-600;a[39]=1;b[8]=0;
  step(true);assert.equal(b[7],100);assert.equal(a[23],175);
  a[39]=0;a[40]=2;
  step(true);assert.equal(a[12],1);
  a[39]=1;
  for(let j=0;j<16;j++)step(j===15);
  assert.equal(a[14],4);
  a[39]=16;
  step(true);assert.equal(a[16],w[13]);a[39]=0;
  for(let j=0;j<w[13];j++)step(j===w[13]-1);
  assert.equal(a[14],5);
  a[1]=-1270;a[3]=-335;a[7]=35;a[42]=90;
  step(true);assert.equal(a[7],80);assert.equal(w[16],600);
  a[1]=-1850;a[3]=685;
  step(true);assert(a[5]>0);assert.equal(a[43],1);
  w[1]=1;step(true);assert.equal(w[3],1);
  w[3]=0;w[1]=1;b[10]=a[10];b[11]=a[11];step(true);assert.equal(w[3],7);
  console.log('OK  '+compared+' byte-identical Windows / browser steps covering combat, cover, respawn, reload, pickups, launch and timeout');

  let seed=2026;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  sim.start(Array(CAP).fill({}),{limit:999});
  w[4]=0;
  for(let tick=0;tick<18000;tick++){
    if(tick%35===0)for(let i=0;i<CAP;i++){
      controls(w,i,[tick,Math.round((rand()-.5)*62000),Math.round((rand()-.5)*7500),Math.round((rand()-.5)*200),100,rand()<.19?5:1,rand()<.07?2:0]);
    }
    step();
    for(let i=0;i<CAP;i++){
      const p=row(i);
      assert(Math.abs(w[p+1])<=2066&&Math.abs(w[p+3])<=1866&&w[p+2]>=0);
      assert(w[p+7]>=0&&w[p+7]<=100);
      for(const c of game.boxes){
        if(w[p+2]>=Math.round(c.h*100))continue;
        assert(w[p+1]<=Math.round(c.x0*100)-34||w[p+1]>=Math.round(c.x1*100)+34||
               w[p+3]<=Math.round(c.z0*100)-34||w[p+3]>=Math.round(c.z1*100)+34,'collision at tick '+tick+' player '+i);
      }
    }
  }
  assert(w[3]>0);
  for(let level=0;level<3;level++){
    const pilots=new Pilots(level,game);
    sim.start([{},...Array(5).fill({bot:true})],{limit:5});
    for(let k=0;!w[3]&&k<18180;k++){
      if(!w[4])pilots.steer(w);
      step();
    }
    assert(w[3]>1&&w[3]<=CAP);
    assert.equal(w[row(w[3]-1)+10],5);
  }
  console.log('OK  18,000 six-player ticks with solid cover checks and complete bot matches on every difficulty');
}finally{rmSync(folder,{recursive:true,force:true})}
