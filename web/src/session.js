import {Simulation,CAP,players,controls,idle,row,clamp,wrap,WORDS} from './sim.js';
import {Pilots} from './bots.js';

// The host alone advances official state. A remote player's view predicts
// their own footsteps then replays unacknowledged inputs on each snapshot.
export class Session {
  constructor({game,mode,opts,roster,room,input,audio,done}){
    Object.assign(this,{game,mode,opts,roster,room,input,audio,done});
    this.client=mode==='guest';
    this.network=!!room;
    this.ids=mode==='split'?[0,1]:[this.client?room.id:0];
    this.sim=new Simulation(game.mod);
    this.sim.start(roster,opts);
    this.state=this.client?this.sim.state.slice():this.sim.state;
    this.ready=!this.client;
    this.before=this.state.slice();
    this.remote=new Map();
    this.queue=[];this.effects=[];this.feed=[];
    this.lastFrame=0;this.accum=0;this.stopped=false;
    this.paused=false;this.finished=false;
    this.bots=this.client?null:new Pilots(opts.level,game);
    this.visual=Array.from({length:CAP},()=>({kick:0,hit:0,frag:0,heal:0,hurt:0,head:0,shot:0,damage:0,ads:0,sprint:0,sway:0,step:0}));
    this.current=players(this.state);
    this.poses=Array(CAP).fill(null);
    this.input.begin(mode==='split');
    this.ids.forEach((id,i)=>input.resetLife(i,row(id),this.state));
    this.last=performance.now();
    this.serverTime=this.last;
  }
  pause(freeze){
    this.paused=freeze;this.last=performance.now();this.accum=0;
  }
  drop(id){
    const p=row(id);
    this.remote.delete(id);
    this.roster[id]=null;
    this.state.fill(0,p,p+48);this.sim.state.fill(0,p,p+48);
    if(!this.client&&this.room){
      this.room.broadcast({kind:'drop',id});
      this.send();
    }
  }
  packet(id,data){
    if(this.stopped||this.finished)return;
    if(!this.client){
      const old=this.remote.get(id);
      if(old&&data[0]<=old.cmd[0])return;
      if(old?.fresh){
        data[5]|=old.cmd[5]&(1|4|16);
        if(!data[6])data[6]=old.cmd[6];
      }
      this.remote.set(id,{cmd:data,at:performance.now(),fresh:true});
      return;
    }
    if(data.length!==WORDS||!validWorld(data)||data[0]<this.state[0])return;
    const me=row(this.ids[0]);
    if(!data[me])return;
    this.ready=true;
    this.serverTime=performance.now();
    if(this.state[me+31]!==data[me+31])this.queue.length=0;
    this.state.set(data);
    this.sim.state.set(data);
    this.events();
    const ack=data[me+41];
    this.queue=this.queue.filter(c=>c[0]>ack);
    for(const cmd of this.queue)this.predict(cmd);
  }
  predict(cmd){
    if(this.state[3]||this.state[4])return;
    const w=this.sim.state;
    // Predicted state only contributes the local position to rendering.
    // Hit confirmation, effects, HP, ammo and the scoreboard stay authoritative.
    for(let n=0;n<CAP;n++){
      const p=row(n);
      w[p+39]=w[p+40]=0;
    }
    const c=cmd.slice();
    c[5]&=~1;
    controls(w,this.ids[0],c);
    this.sim.step();
  }
  send(){if(this.room&&!this.client)this.room.broadcast(this.state.slice().buffer)}
  tick(now){
    if(this.finished||this.stopped||!this.ready||this.paused&&!this.network)return;
    if(this.client){
      const id=this.ids[0];
      const cmd=this.input.command(id,0,this.state);
      if(this.paused||!this.input.active)cmd.fill(0,3);
      this.room.send(Int32Array.from(cmd).buffer);
      if(this.queue.length>=18)this.queue.shift();
      this.queue.push(cmd);
      if(now-this.serverTime<300)this.predict(cmd);
      return;
    }
    const w=this.state;
    for(let i=0;i<this.ids.length;i++){
      const id=this.ids[i];
      const cmd=this.input.active?this.input.command(id,i,w):idle(w,id);
      controls(w,id,cmd);
    }
    for(let i=1;i<CAP;i++)if(w[row(i)]===1&&!this.ids.includes(i)){
      const r=this.remote.get(i);
      if(!r||now-r.at>320)controls(w,i,idle(w,i));
      else{
        controls(w,i,r.cmd);
        r.fresh=false;r.cmd[5]&=~(16|4);r.cmd[6]=0;
      }
    }
    if(!w[4])this.bots.steer(w);
    this.sim.step();
    if(w[3]||w[0]%3===0)this.send();
    this.events();
  }
  pump(now){
    if(this.finished||this.stopped)return;
    this.accum+=Math.min(200,Math.max(0,now-this.last));this.last=now;
    while(this.accum>=1000/60){this.tick(now);this.accum-=1000/60}
  }
  events(){
    const w=this.state,old=this.before,now=performance.now();
    if(Math.ceil(w[4]/60)<Math.ceil(old[4]/60))this.audio.effect(w[4]?'tick':'go');
    for(let id=0;id<CAP;id++){
      const p=row(id);
      if(!w[p])continue;
      const v=this.visual[id],index=this.ids.indexOf(id),mine=index>=0;
      if(mine)this.input.resetLife(index,p,w);
      if(w[p+20]!==old[p+20]){
        const rail=!!w[p+45],head=w[p+25]&1,lethal=w[p+25]&2;
        const end=[w[p+21]/100,w[p+22]/100,w[p+23]/100];
        const source=[w[p+1]/100,w[p+2]/100+1.54,w[p+3]/100];
        this.effects.push({id,source,end,rail,lethal,hit:!!w[p+24],time:now});
        v.shot=now;
        if(mine){
          this.audio.fire(rail);
          if(w[p+24]){
            v.hit=now;v.head=head;v.damage=w[p+30];v.frag=lethal?now:0;
            v.target=this.roster[w[p+24]-1]?.name||'Player';
            this.audio.effect(lethal?'kill':'hit');
          }
        }else{
          const q=row(this.ids[0]),dx=source[0]-w[q+1]/100,dz=source[2]-w[q+3]/100;
          const d=Math.hypot(dx,dz);
          const az=this.input.list[0].yaw;
          this.audio.fire(rail,clamp(3.4/(d+2),.07,.53),clamp((dx*Math.cos(az)+dz*Math.sin(az))/(d||1),-.85,.85));
        }
      }
      if(w[p+11]>old[p+11]){
        const killer=w[p+19]-1;
        this.feed.unshift({killer,id,time:now,weapon:w[row(killer)+45]});
        this.feed.length=Math.min(this.feed.length,4);
        if(mine)this.audio.effect('down');
      }
      if(mine){
        if(w[p+26]!==old[p+26]){
          v.hurt=now;
          const q=row(w[p+44]-1);
          v.angle=Math.atan2(w[q+1]-w[p+1],w[p+3]-w[q+3]);
          this.audio.effect('hurt');
        }
        if(w[p+31]!==old[p+31]){v.hurt=0;v.hit=0;v.ads=0;v.frag=0}
        if(w[p+27]!==old[p+27]){v.heal=now;this.audio.effect('med')}
        if(w[p+29]!==old[p+29])this.audio.effect(w[p+43]?'pad':'jump');
        if(w[p+16]>old[p+16])this.audio.effect('reload');
        if(w[p+12]!==old[p+12])this.audio.effect('swap');
        if(w[p+17]&&Math.hypot(w[p+4],w[p+6])>5&&w[0]-v.step>(w[p+28]&8?15:20)){
          v.step=w[0];this.audio.effect('step');
        }
      }
    }
    old.set(w);
    if(w[3]&&!this.finished){
      this.finished=true;this.audio.effect(this.ids.includes(w[3]-1)?'win':'down');
      this.done();
    }
  }
  posesAt(t){
    const w=this.state,dt=Math.min(.15,(t-this.lastFrame)/1000);
    this.lastFrame=t;
    const list=players(w);
    for(const p of list){
      const i=this.ids.indexOf(p.id);
      const mine=i>=0;
      const last=this.poses[p.id];
      if(mine){
        const c=this.input.list[i],v=this.visual[p.id];
        p.yaw=c.yaw;p.pitch=c.pitch;
        if(this.client){
          const q=this.sim.state;
          p.x=q[p.p+1]/100;p.y=q[p.p+2]/100;p.z=q[p.p+3]/100;
        }
        const aim=p.alive&&!w[p.p+16]&&(c.ads||c.touchAim||w[p.p+28]&2);
        const sprint=p.alive&&w[p.p+28]&8&&Math.hypot(p.vx,p.vz)>.07;
        v.ads+=(Number(!!aim)-v.ads)*(1-Math.exp(-dt*21));
        v.sprint+=(Number(!!sprint)-v.sprint)*(1-Math.exp(-dt*12));
        v.kick=v.shot?clamp(1-(t-v.shot)/(w[p.p+12]?255:117),0,1):0;
        v.sway=c.drift;c.drift*=Math.exp(-dt*12);
      }
      if(last&&last.alive===p.alive&&last.life===p.life){
        const ratio=1-Math.exp(-dt*(mine?76:this.client?23:50));
        p.x=last.x+(p.x-last.x)*ratio;
        p.y=last.y+(p.y-last.y)*ratio;
        p.z=last.z+(p.z-last.z)*ratio;
        if(!mine){
          p.yaw=last.yaw+wrap(p.yaw-last.yaw)*ratio;
          p.pitch=last.pitch+(p.pitch-last.pitch)*ratio;
        }
      }
      this.poses[p.id]=p;
    }
    this.effects=this.effects.filter(e=>t-e.time<355).slice(-28);
    this.feed=this.feed.filter(f=>t-f.time<3600);
    return this.current=list;
  }
}
function validWorld(w){
  if(w[0]<0||w[1]<0||w[1]>18000||w[2]<1||w[2]>50||w[3]<0||w[3]>7||w[4]<0||w[4]>181)return false;
  for(let i=0;i<CAP;i++){
    const p=row(i);
    if(w[p]<0||w[p]>2||w[p+12]<0||w[p+12]>1||w[p+7]<0||w[p+7]>100||
      Math.abs(w[p+1])>2100||Math.abs(w[p+3])>1900||w[p+2]<0||w[p+2]>1000||
      w[p+19]<0||w[p+19]>CAP||w[p+24]<0||w[p+24]>CAP)return false;
  }
  return true;
}
