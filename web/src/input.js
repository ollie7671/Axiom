import {clamp,wrap,row} from './sim.js';
const mobile=()=>matchMedia('(pointer:coarse)').matches;
const nudge=x=>Math.abs(x)<.16?0:Math.sign(x)*(Math.abs(x)-.16)/.84;
function controller(){
  return {yaw:0,pitch:0,selected:0,life:0,fire:false,tap:false,ads:false,actions:0,prev:[],touchAim:false,drift:0};
}
export class Input{
  constructor(canvas,prefs,actions){
    this.canvas=canvas;this.prefs=prefs;this.cb=actions;this.keys=new Set();
    this.active=false;this.touch=mobile();this.drag=null;this.list=[controller(),controller()];
    this.touchMove=[0,0];this.scores=false;
    this.bind();
  }
  begin(split){this.split=split;this.list=[controller(),controller()];this.seq??=0;this.clear()}
  clear(){
    this.keys.clear();this.touchMove=[0,0];this.drag=null;
    this.scores=false;
    for(const a of this.list)Object.assign(a,{fire:false,tap:false,ads:false,selected:0,actions:0,prev:[],touchAim:false});
    document.querySelectorAll('.touch .held').forEach(e=>e.classList.remove('held'));
    document.querySelector('.stick b')?.style.removeProperty('transform');
  }
  get locked(){return document.pointerLockElement===this.canvas}
  enable(){
    this.active=true;
    if(!this.touch)this.lock();
  }
  disable(){
    this.active=false;this.clear();
    if(this.locked)document.exitPointerLock();
  }
  lock(){
    if(this.locked||!this.active||this.touch||!this.canvas.requestPointerLock)return;
    try{
      const p=this.canvas.requestPointerLock();
      p?.catch(()=>{if(this.active)this.cb.tip('Click the arena to capture your mouse, or drag to aim.')});
    }catch{}
  }
  rotate(a,x,y,touch=false){
    const rate=(touch?.0044:.00216)*this.prefs.sensitivity/100*(a.ads||a.touchAim?.54:1);
    a.yaw=wrap(a.yaw+x*rate);
    a.pitch=clamp(a.pitch-y*rate*(this.prefs.invert?-1:1),-1.508,1.508);
    a.drift=clamp(a.drift+x*.00024,-.018,.018);
  }
  bind(){
    document.addEventListener('pointerlockchange',()=>{
      if(!this.locked&&this.active)this.cb.pause();
      if(this.locked&&!this.active)document.exitPointerLock();
    });
    window.addEventListener('blur',()=>{if(this.active)this.cb.pause();this.clear()});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&this.active)this.cb.pause()});
    window.addEventListener('keydown',e=>{
      if(!this.active)return;
      if(e.metaKey||e.altKey||e.ctrlKey&&e.code!=='ControlRight')return;
      const k=e.code;
      if(['Tab','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Slash'].includes(k))e.preventDefault();
      this.keys.add(k);
      if(e.repeat)return;
      const a=this.list[0],b=this.list[1];
      if(k==='Escape'||k==='KeyP')this.cb.pause();
      if(k==='KeyM')this.cb.mute();
      if(k==='Space')a.actions|=4;
      if(k==='KeyF')a.tap=true;
      if(k==='KeyR')a.actions|=16;
      if(k==='KeyQ')a.selected=-1;
      if(k==='Digit1'||k==='Digit2')a.selected=Number(k.at(-1));
      if(k==='Tab')this.scores=true;
      if(this.split){
        if(k==='KeyU')b.actions|=4;
        if(k==='KeyO')b.actions|=16;
        if(k==='KeyH')b.selected=-1;
        if(k==='Slash'||k==='Enter')b.tap=true;
      }
    });
    window.addEventListener('keyup',e=>{this.keys.delete(e.code);if(e.code==='Tab')this.scores=false});
    window.addEventListener('mousemove',e=>{
      if(!this.active)return;
      if(this.locked||this.drag!==null)this.rotate(this.list[0],e.movementX,e.movementY);
    });
    this.canvas.addEventListener('mousedown',e=>{
      if(!this.active||this.touch)return;
      e.preventDefault();
      if(!this.locked){this.drag=e.button;this.lock()}
      const a=this.list[0];
      if(e.button===0)a.fire=a.tap=true;
      if(e.button===2)a.ads=true;
      if(e.button===1)a.selected=-1;
    });
    window.addEventListener('mouseup',e=>{
      if(e.button===0)this.list[0].fire=false;
      if(e.button===2)this.list[0].ads=false;
      this.drag=null;
    });
    this.canvas.addEventListener('contextmenu',e=>e.preventDefault());
    this.canvas.addEventListener('wheel',e=>{
      if(this.active&&Math.abs(e.deltaY)>0){
        e.preventDefault();
        if(!this.wheelAt||performance.now()-this.wheelAt>245)this.list[0].selected=-1;
        this.wheelAt=performance.now();
      }
    },{passive:false});
    const drags=new Map();
    this.canvas.addEventListener('pointerdown',e=>{
      if(!this.active||e.pointerType!=='touch')return;
      this.canvas.setPointerCapture(e.pointerId);drags.set(e.pointerId,[e.clientX,e.clientY]);
    });
    this.canvas.addEventListener('pointermove',e=>{
      const p=drags.get(e.pointerId);
      if(!this.active||!p)return;
      this.rotate(this.list[0],e.clientX-p[0],e.clientY-p[1],true);
      p[0]=e.clientX;p[1]=e.clientY;
    });
    this.canvas.addEventListener('lostpointercapture',e=>drags.delete(e.pointerId));
  }
  bindTouch(el){
    const a=this.list[0];
    const pad=el.querySelector('.stick');
    const update=e=>{
      const r=pad.getBoundingClientRect(),cap=r.width*.42;
      let dx=(e.clientX-r.x-r.width*.5)/cap,dy=-(e.clientY-r.y-r.height*.5)/cap;
      const mag=Math.max(1,Math.hypot(dx,dy));dx/=mag;dy/=mag;
      this.touchMove=[dx,dy];pad.firstElementChild.style.transform='translate('+dx*cap+'px,'+(-dy)*cap+'px)';
    };
    pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);update(e)};
    pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))update(e)};
    pad.onlostpointercapture=()=>{this.touchMove=[0,0];pad.firstElementChild.style.transform=''};
    el.querySelectorAll('[data-key]').forEach(b=>{
      const k=b.dataset.key;
      // Wait for the click. On a touch device a modal opened on pointerdown
      // can receive the synthetic click from this same tap and close itself.
      if(k==='pause'){b.onclick=()=>{if(this.active)this.cb.pause()};return}
      let last;
      b.onpointerdown=e=>{
        e.preventDefault();if(!this.active)return;
        b.setPointerCapture(e.pointerId);last=[e.clientX,e.clientY];
        if(k==='shoot')a.fire=a.tap=true;
        if(k==='jump')a.actions|=4;
        if(k==='reload')a.actions|=16;
        if(k==='aim')a.touchAim=!a.touchAim;
        if(k==='swap')a.selected=-1;
        if(k==='score')this.scores=true;
        b.classList.toggle('held',k!=='aim'||a.touchAim);
      };
      b.onpointermove=e=>{
        if(k!=='shoot'||!b.hasPointerCapture(e.pointerId)||!last)return;
        this.rotate(a,e.clientX-last[0],e.clientY-last[1],true);
        last=[e.clientX,e.clientY];
      };
      b.onlostpointercapture=()=>{
        if(k==='shoot')a.fire=false;
        if(k==='score')this.scores=false;
        if(k!=='aim')b.classList.remove('held');
      };
    });
  }
  resetLife(index,p,w){
    const a=this.list[index];
    if(a.life!==w[p+31]){
      a.yaw=w[p+32]/1e4;a.pitch=w[p+33]/1e4;
      a.selected=0;a.actions=0;a.touchAim=false;a.life=w[p+31];
      document.querySelector('.touch [data-key=aim]')?.classList.remove('held');
    }
  }
  command(id,index,w){
    const p=row(id),a=this.list[index];
    this.resetLife(index,p,w);
    const key=k=>Number(this.keys.has(k));
    let right=index?key('KeyL')-key('KeyJ'):key('KeyD')-key('KeyA');
    let forward=index?key('KeyI')-key('KeyK'):key('KeyW')-key('KeyS');
    let shoot=a.fire||a.tap||(!index?key('KeyF'):key('Slash')||key('Enter'));
    let scope=a.ads||a.touchAim||(!index?key('KeyE'):key('Period'));
    let sprint=index?key('KeyY'):key('ShiftLeft');
    if(this.split===!!index){
      const rate=scope?.019:.043;
      a.yaw=wrap(a.yaw+(key('ArrowRight')-key('ArrowLeft'))*rate);
      a.pitch=clamp(a.pitch+(key('ArrowUp')-key('ArrowDown'))*rate,-1.508,1.508);
    }
    if(!index){right+=this.touchMove[0];forward+=this.touchMove[1]}
    if(this.active&&(index||!this.split)){
      const pad=Array.from(navigator.getGamepads?.()||[]).find(x=>x&&x.connected);
      if(pad){
        const hold=i=>pad.buttons[i]?.pressed;
        right+=nudge(pad.axes[0]||0);forward-=nudge(pad.axes[1]||0);
        shoot||=hold(7);scope||=hold(6);sprint||=hold(10);
        const r=scope?.028:.055;
        a.yaw=wrap(a.yaw+nudge(pad.axes[2]||0)*r);
        a.pitch=clamp(a.pitch-nudge(pad.axes[3]||0)*r*(this.prefs.invert?-1:1),-1.508,1.508);
        if(hold(0)&&!a.prev[0])a.actions|=4;
        if(hold(2)&&!a.prev[2])a.actions|=16;
        if(hold(3)&&!a.prev[3])a.selected=-1;
        if(hold(9)&&!a.prev[9])this.cb.pause();
        a.prev=pad.buttons.map(b=>b.pressed);
      }
    }
    const cmd=[++this.seq,Math.round(wrap(a.yaw)*1e4),Math.round(a.pitch*1e4),
      Math.round(clamp(right,-1,1)*100),Math.round(clamp(forward,-1,1)*100),
      a.actions|(shoot?1:0)|(scope?2:0)|(sprint?8:0),a.selected<0?2-w[p+12]:a.selected];
    a.tap=false;a.actions=0;a.selected=0;
    return cmd;
  }
}
