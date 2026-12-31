import * as T from 'three';
import {createWorld} from './world.js';
import {makeHands,agents} from './models.js';
import {clamp,row} from './sim.js';
import {HUD} from './hud.js';
const up=new T.Vector3(0,1,0),middle=new T.Vector3(),direction=new T.Vector3();
class Trails{
  constructor(scene){
    this.rays=[];
    this.materials=[0xffe997,0x9efcff,0xff5627].map(color=>new T.MeshBasicMaterial({color}));
    this.shape=new T.BoxGeometry(1,1,1);
    this.scene=scene;
  }
  stroke(a,b,size,kind){
    const n=this.count++;
    let piece=this.rays[n];
    if(!piece){
      piece=new T.Mesh(this.shape,this.materials[kind]);this.rays.push(piece);this.scene.add(piece);
    }
    piece.visible=true;piece.material=this.materials[kind];
    direction.subVectors(b,a);
    piece.position.copy(middle.lerpVectors(a,b,.5));
    piece.scale.set(size,direction.length(),size);
    piece.quaternion.setFromUnitVectors(up,direction.normalize());
  }
  draw(effects,now,me){
    this.count=0;
    for(const e of effects){
      const dt=Math.max(0,(now-e.time)/1000);
      const tip=new T.Vector3(...e.end),start=new T.Vector3(...e.source);
      const along=new T.Vector3().subVectors(tip,start).normalize();
      const side=new T.Vector3().crossVectors(along,up).normalize();
      start.addScaledVector(along,.99).addScaledVector(side,.18);start.y-=.18;
      const duration=e.rail?.179:.093;
      if(dt<duration&&start.distanceTo(tip)>.6){
        if(e.id===me)start.lerp(tip,.075);
        this.stroke(start.lerp(tip,clamp(dt/duration*.7,0,.7)),tip,(e.rail?.052:.027)*(1-.8*dt/duration),e.rail?1:0);
      }
      const count=e.lethal?16:e.hit?7:4;
      for(let i=0;i<count;i++){
        let t=dt*(e.lethal?1.42:1);
        const d=1.8+Math.sin(i*1.235);
        const delta=new T.Vector3(Math.cos(i*4.8)*d,Math.sin(7*i)*2+.8,Math.sin(i*4.8)*d);
        const current=tip.clone().addScaledVector(delta,t).addScaledVector(along,-.048);
        current.y-=t*t*6;
        this.stroke(current,current.clone().addScaledVector(delta,.034),Math.max(.003,.039-.1*dt),e.hit?(i%2===0?2:1):0);
      }
    }
    for(let j=this.count;j<this.rays.length;j++)this.rays[j].visible=false;
  }
}
export class View{
  constructor(canvas,overlay,game,prefs){
    this.prefs=prefs;
    this.game=game;this.canvas=canvas;this.overlay=overlay;
    const antialias=prefs.quality!=='fast';
    const gl=canvas.getContext('webgl2',{alpha:false,antialias,powerPreference:'high-performance'});
    if(!gl)throw Error('WebGL 2 is unavailable. Turn on hardware acceleration in your browser and reopen the file.');
    this.r=new T.WebGLRenderer({canvas,context:gl,antialias});
    this.r.autoClear=false;
    this.r.shadowMap.enabled=true;this.r.shadowMap.type=T.PCFShadowMap;
    this.r.shadowMap.needsUpdate=true;this.r.shadowMap.autoUpdate=false;
    const {scene,meds,lighting}=createWorld(game);this.lighting=lighting;
    this.scene=scene;this.meds=meds;
    this.hands=makeHands();this.agents=agents(scene,game);
    this.camera=new T.PerspectiveCamera(71,1,.043,185);
    this.trails=new Trails(scene);
    this.auto=1;this.fps=null;this.frames=0;this.last=0;this.adjust=0;
    this.mapSize=null;
  }
  start(match){
    this.match=match;
    this.fps=null;this.frames=0;this.last=0;this.adjust=performance.now();
    this.canvas.hidden=false;this.overlay.hidden=false;
    this.hud=new HUD(this.overlay,match);
    this.fit();
  }
  stop(){
    this.canvas.hidden=true;this.overlay.hidden=true;this.overlay.replaceChildren();
    this.match=null;this.hud=null;
  }
  fit(){
    const width=window.innerWidth,height=window.innerHeight;
    if(!width||!height)return;
    const scale=({auto:this.auto,high:1.3,balanced:.88,fast:.59})[this.prefs.quality]||1;
    const factor=Math.min(scale,devicePixelRatio,Math.sqrt(2700000/(width*height)));
    const w=2*Math.round(width*factor/2),h=2*Math.round(height*factor/2);
    const shadow=this.prefs.quality==='high'?2048:scale<.81?0:1024;
    if(w!==this.w||h!==this.h||shadow!==this.mapSize){
      this.w=w;this.h=h;
      this.r.setSize(w,h,false);
      if(shadow!==this.mapSize){
        const sun=this.scene.children.find(o=>o.isDirectionalLight);
        this.lighting(!shadow);
        this.r.shadowMap.enabled=!!shadow;
        sun.shadow.mapSize.set(shadow||512,shadow||512);
        sun.shadow.map?.dispose();sun.shadow.map=null;
        this.mapSize=shadow;this.r.shadowMap.needsUpdate=true;
      }
    }
  }
  frame(now){
    const m=this.match,w=m.state;
    if(!this.last){this.last=now;this.frames=0}
    else if(!document.hidden){
      this.frames++;
      if(now-this.last>=600){
        this.fps=Math.round(this.frames*1000/(now-this.last));
        if(this.prefs.quality==='auto'&&now-this.adjust>1800){
          let next=this.auto;
          if(this.fps<28)next=clamp(this.auto-.22,.48,1);
          else if(this.fps<47)next=clamp(this.auto-.1,.48,1);
          else if(this.fps>58)next=clamp(this.auto+.06,.48,1);
          if(next!==this.auto){this.auto=next;this.adjust=now}
        }
        this.last=now;this.frames=0;
      }
    }else{this.last=0;this.fps=null}
    this.fit();
    const list=m.posesAt(now),t=w[0]/60;
    const r=this.r,camera=this.camera;
    this.agents.update(list,t);
    this.meds.forEach((obj,i)=>{
      obj.visible=w[16+i]===0;obj.rotation.y=t*2+i*.34;
      obj.position.y=.81+.085*Math.sin(t*2.9+i);
    });
    const stacked=m.ids.length===2&&this.w/this.h<1.15;
    this.overlay.classList.toggle('stacked',stacked);
    const W=stacked?this.w:this.w/m.ids.length,H=stacked?this.h/2:this.h,ratio=W/H;
    r.setScissorTest(true);
    m.ids.forEach((id,index)=>{
      const player=m.poses[id];if(!player)return;
      const p=row(id),v=m.visual[id];
      const n=this.agents.all[id];n.group.visible=false;n.shadow.visible=false;
      const scope=w[p+12]===1;
      const zoom=v.ads*(scope?.68:.22);
      const walk=w[p+17]?Math.min(1,Math.hypot(player.vx,player.vz)/.12):0;
      const down=!player.alive?clamp((138-w[p+9])/23,0,1):0;
      const bob=Math.sin(t*19)*.031*walk*(1-v.ads)*Number(this.prefs.bob);
      camera.fov=clamp(this.prefs.fov+Math.max(0,1.5-ratio)*16+v.sprint*6,58,102)*(1-zoom);
      camera.aspect=ratio;camera.updateProjectionMatrix();
      camera.rotation.set(player.pitch+.12*down,-player.yaw,-.21*down,'YXZ');
      camera.position.set(player.x,player.y+1.54+bob-1.12*down,player.z);
      camera.updateMatrixWorld();
      const x=stacked?0:index*W,y=stacked?(1-index)*H:0;
      r.setViewport(x,y,W,H);r.setScissor(x,y,W,H);
      this.trails.draw(m.effects,now,id);
      r.clear();r.render(this.scene,camera);
      if(player.alive){
        this.hands.update(player,w,ratio,v,t);
        r.clearDepth();r.render(this.hands.scene,this.hands.camera);
      }
      n.group.visible=n.shadow.visible=player.alive;
      this.hud.view(index,player,camera,now);
    });
    r.setScissorTest(false);
    this.hud.common(now,this.fps,this.prefs.showFPS);
  }
}
