// Bots are input devices. They have the same collision, aim, health,
// recoil timing, magazines and respawn rules as human players.
import {visible,players,clamp,wrap,controls} from './sim.js';
const N=55,M=49,D=.75;
const point=i=>[(i%N-27)*D,(Math.floor(i/N)-24)*D];
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export class Pilots{
  constructor(level,game){
    this.level=level;
    this.game=game;
    this.brain=[];
    this.grid=Array.from({length:N*M},(_,i)=>{
      const [x,z]=point(i);
      return !game.boxes.some(b=>x>b.x0-.47&&x<b.x1+.47&&z>b.z0-.47&&z<b.z1+.47);
    });
    this.links=this.grid.map((open,i)=>{
      if(!open)return [];
      const valid=d=>!!this.grid[i+d]&&Math.abs((i+d)%N-i%N)<=1;
      return [N,-N,1,-1,N+1,N-1,1-N,-N-1].filter(d=>valid(d)&&
        (Math.abs(d)===N||Math.abs(d)===1||(valid(Math.sign(d)*N)&&valid(d-Math.sign(d)*N)))).map(d=>d+i);
    });
  }
  closest({x,z}){
    const i=clamp(Math.round(x/D)+27,0,N-1)+clamp(Math.round(z/D)+24,0,M-1)*N;
    if(this.grid[i])return i;
    let best=Infinity,result=-1;
    for(let cell=0;cell<this.grid.length;cell++){
      if(!this.grid[cell])continue;
      const [a,b]=point(cell),d=(x-a)**2+(z-b)**2;
      if(d<best){best=d;result=cell}
    }
    return result;
  }
  path(me,target){
    const start=this.closest(me),end=this.closest(target);
    if(start===end||start<0||end<0)return [[target.x,target.z]];
    const prev=new Int16Array(N*M).fill(-1),q=[start];
    prev[start]=start;
    for(let i=0;i<q.length&&prev[end]===-1;i++){
      const current=q[i];
      for(const j of this.links[current])if(prev[j]===-1){
        prev[j]=current;q.push(j);
      }
    }
    if(prev[end]===-1)return [];
    const path=[];
    for(let n=end;n!==start;n=prev[n])path.push(point(n));
    return path.reverse();
  }
  steer(w){
    const all=players(w).filter(p=>p.alive),tick=w[0];
    const level=this.level;
    for(const me of all){
      if(w[me.p]!==2)continue;
      const b=this.brain[me.id]??={life:-1};
      if(b.life!==me.life){
        Object.assign(b,{life:me.life,target:-1,seen:tick,path:[],next:0,avoid:0,move:tick,ax:me.x,az:me.z});
      }
      const eye=[me.x,me.y+1.54,me.z];
      const rivals=all.filter(o=>o!==me);
      rivals.sort((a,c)=>dist(a,me)-(b.target===a.id?3:0)-dist(c,me)+(b.target===c.id?3:0));
      const target=rivals.find(o=>!o.shield&&visible(this.game.boxes,eye,[o.x,o.y+1.25,o.z]));
      let heading=me.yaw,tilt=0,strafe=0,forward=0,bits=0;
      if(target){
        if(b.target!==target.id){b.seen=tick;b.target=target.id}
        const d=dist(target,me);
        const duration=tick-b.seen;
        const phase=me.id*39.2+tick*.086;
        const shake=[.091,.049,.024][level]*(.6+4/(d+4));
        heading=Math.atan2(target.x-me.x,me.z-target.z)+shake*(Math.sin(phase)+.5*Math.sin(phase*1.8));
        tilt=Math.atan2(target.y-me.y-.42,d)+Math.cos(phase*1.32)*shake*.74;
        if(duration>[37,25,14][level]&&Math.abs(wrap(me.yaw-heading))<.1&&Math.abs(me.pitch-tilt)<.1&&
          (duration+me.id*13)%[115,96,79][level]<[32,48,55][level])bits|=1;
        strafe=Math.sin(phase*.43)>0?63:-63;
        forward=d<5?-66:d>13?66:10;
        b.next=0;
      }else if(rivals.length){
        b.target=-1;
        if(tick>=b.next||!b.path.length){
          let chase=rivals[0];
          if(w[me.p+7]<38){
            const items=this.game.med.filter((_,i)=>!w[16+i]).map(([x,z])=>({x,z}));
            items.sort((a,c)=>dist(a,me)-dist(c,me));
            if(items.length)chase=items[0];
          }
          b.path=this.path(me,chase);
          b.next=tick+43;
        }
        while(b.path.length>1&&Math.hypot(b.path[0][0]-me.x,b.path[0][1]-me.z)<.45)b.path.shift();
        const [x,z]=b.path[0]||[0,0];
        heading=Math.atan2(x-me.x,me.z-z);
        forward=92;
        if(w[me.p+13]<11)bits|=16;
      }
      if(tick-b.move>=32){
        if(Math.hypot(me.x-b.ax,me.z-b.az)<.3)b.avoid=tick+19;
        b.move=tick;b.ax=me.x;b.az=me.z;
      }
      if(b.avoid>tick){bits|=4;strafe=74;forward=60}
      const rate=[.071,.095,.132][level];
      const yaw=wrap(me.yaw+clamp(wrap(heading-me.yaw),-rate,rate));
      const pitch=me.pitch+clamp(tilt-me.pitch,-.07,.07);
      controls(w,me.id,[tick,Math.round(yaw*1e4),Math.round(pitch*1e4),strafe,forward,bits,0]);
    }
  }
}
