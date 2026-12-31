// AXIOM owns the whole rules step. The host only moves input and output
// packets across the tool ABI, and supplies normalized controller intent.
import {IN,OUT,DATA,newTool,compile} from './axiom.js';
export const CAP=6, WORDS=320, RATE=60, row=id=>32+48*id;
export const chars=['Mesa','Zephyr','Vesper','Flint','Nova','Circuit'];
export const guns=['VX-7 Carbine','Lance Rail'];
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const wrap=r=>Math.atan2(Math.sin(r),Math.cos(r));
const embedded=id=>new WebAssembly.Module(Uint8Array.from(atob(document.getElementById(id).textContent.trim()),c=>c.charCodeAt(0)));
export function buildGame(){
  const listing=document.getElementById('rules').textContent;
  const {graph,code,mod}=compile(listing,embedded('packer'),embedded('compiler'));
  let version=0;
  for(const octet of code)version=(Math.imul(version,31)+octet)>>>0;
  const probe=new Simulation(mod);
  probe.state[1]=18000;probe.state[2]=10;
  probe.step();
  const world=probe.state;
  const ints=(at,length)=>new Int32Array(probe.memory.buffer,DATA+at,length);
  const boxes=Array.from({length:world[5]},(_,i)=>{
    const [x0,z0,x1,z1,h,type]=ints(world[6]+i*24,6);
    return {x0:x0/100,z0:z0/100,x1:x1/100,z1:z1/100,h:h/100,type};
  });
  const points=at=>Array.from({length:4},(_,i)=>[...ints(at+8*i,2)].map(x=>x/100));
  return {listing,graph,code,mod,version:version.toString(36),boxes,med:points(world[8]),pads:points(world[9])};
}
export class Simulation{
  constructor(mod){
    const {memory,run}=newTool(mod,4*WORDS);
    this.memory=memory;
    this.run=run;
    this.state=new Int32Array(memory.buffer,IN,WORDS);
    this.result=new Int32Array(memory.buffer,OUT,WORDS);
  }
  start(roster,options){
    const w=this.state;
    w.fill(0);
    w[1]=RATE*300; w[2]=options.limit; w[4]=RATE*3+1;
    for(let i=0;i<CAP;i++)w[row(i)]=!roster[i]?0:roster[i].bot?2:1;
    this.step();
  }
  step(){
    if(this.run()!==WORDS*4)throw Error('AXIOM could not advance the arena.');
    this.state.set(this.result);
    return this.state;
  }
}
// The host rebuilds the direction vector from angles, and ignores client
// positions, health, damage, scores and timestamps.
export function controls(w,id,cmd){
  const p=row(id);
  if(!w[p]||w[p+9])return;
  const [seq,yawQ,pitchQ,side,drive,buttons,select]=cmd;
  const yaw=clamp(yawQ,-31416,31416)/10000, pitch=clamp(pitchQ,-15100,15100)/10000;
  const norm=1024/Math.max(100,Math.hypot(side,drive));
  const sy=Math.sin(yaw),cy=Math.cos(yaw),cp=Math.cos(pitch);
  w[p+32]=yawQ;w[p+33]=pitchQ;
  w[p+34]=Math.round((side*cy+drive*sy)*norm);
  w[p+35]=Math.round((side*sy-drive*cy)*norm);
  w[p+36]=Math.round(sy*cp*4096);w[p+37]=Math.round(Math.sin(pitch)*4096);w[p+38]=Math.round(-cy*cp*4096);
  w[p+39]=buttons&31; w[p+40]=select;w[p+41]=seq;
}
export function idle(w,id){
  const p=row(id);
  return [w[p+41],w[p+32],w[p+33],0,0,0,0];
}
export function players(w){
  const list=[];
  for(let i=0;i<CAP;i++){
    const p=row(i);
    if(w[p])list.push({id:i,p,x:w[p+1]/100,y:w[p+2]/100,z:w[p+3]/100,yaw:w[p+32]/1e4,pitch:w[p+33]/1e4,
      vx:w[p+4]/100,vy:w[p+5]/6400,vz:w[p+6]/100,alive:w[p+7]>0,shield:w[p+8],life:w[p+31]});
  }
  return list;
}
export function standings(w){
  return players(w).sort((a,b)=>(w[b.p+10]-w[a.p+10])||(w[a.p+11]-w[b.p+11])||a.id-b.id);
}
export function visible(boxes,from,to){
  const [x,y,z]=from;
  const invX=1/(to[0]-x||1e-8),invY=1/(to[1]-y||1e-8),invZ=1/(to[2]-z||1e-8);
  for(const b of boxes){
    const x0=(b.x0-x)*invX,x1=(b.x1-x)*invX;
    const z0=(b.z0-z)*invZ,z1=(b.z1-z)*invZ;
    const y0=-y*invY,y1=(b.h-y)*invY;
    if(Math.max(Math.min(x0,x1),Math.min(z0,z1),Math.min(y0,y1),.015)<
       Math.min(Math.max(x0,x1),Math.max(z0,z1),Math.max(y0,y1),.985))return false;
  }
  return true;
}
