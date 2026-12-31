import {Vector3} from 'three';
import {clamp,guns,standings,row,visible,wrap} from './sim.js';
import {icon} from './icons.js';
const two=n=>String(n).padStart(2,'0');
export const clock=t=>Math.floor(Math.ceil(t/60)/60)+':'+two(Math.ceil(t/60)%60);
export const displayName=(m,id)=>m.roster[id]?.name||'Player';
const rifle='<svg width="70" height="27" viewBox="0 0 72 30" fill="currentColor"><path d="M1 11h15V8h18l1-3h8l1 3h11v4h6l3-2h7v12h-6l-7-5h-9l-2 9h-6l2-9h-8l-1 10-8-2 1-9H14v-2H1z"/></svg>';
const lance='<svg width="70" height="27" viewBox="0 0 72 30" fill="currentColor"><path d="M1 11h19l2-2h14V7h-6V3h16v4h-6v2h15v3l4 1h12v8H60l-6-5H44l-3 9h-6l3-9h-6v7h-8v-7h-5v-2H1z"/></svg>';
export function scores(match){
  const w=match.state;
  return '<div class="board"><div><span>Rank / Callsign</span><span>Kills</span><span>Deaths</span><span>K/D</span></div>'+
    standings(w).map(({id,p},index)=>{
      const k=w[p+10],d=w[p+11];
      return '<div class="'+(match.ids.includes(id)?'self':'')+'"><span><b>'+two(index+1)+'</b> '+displayName(match,id)+(w[p]===2?'<small>BOT</small>':'')+'</span><span>'+k+'</span><span>'+d+'</span><span>'+(k/Math.max(1,d)).toFixed(1)+'</span></div>';
    }).join('')+'</div>';
}
const update=(el,x)=>{if(el.textContent!==String(x))el.textContent=x};
const change=(el,h)=>{if(el.cache!==h){el.innerHTML=h;el.cache=h}};
const ages=(time,start,duration)=>start?clamp(1-(time-start)/duration,0,1):0;
export class HUD{
  constructor(container,match){
    this.el=container;this.match=match;
    const split=match.ids.length===2;
    const touch=match.input.touch;
    container.className=(split?'split ':'')+(touch?'mobile':'');
    container.innerHTML=match.ids.map(()=>`<div class="viewport">
      <div class="glass"></div><div class="scope" hidden><i></i></div>
      <div class="bleed"></div><div class="hurtDir"></div>
      <div class="topScore"><div class="chips"><b class="myScore">0</b><strong class="timer">5:00</strong><b class="theirScore">0</b></div><span class="goal">FIRST TO ${match.opts.limit}</span></div>
      <canvas class="radar" width="312" height="286"></canvas>
      <div class="crosshair"><i></i><i></i><i></i><i></i><b></b></div>
      <div class="tagbox"></div>
      <div class="hits"><i></i><i></i><i></i><i></i></div>
      <span class="damage"></span>
      <div class="award"></div>
      <div class="respawn"></div>
      <div class="shield"></div>
      <div class="loadTip"></div>
      <div class="playerHP"><span class="who"></span><div class="health">${icon('cross')}<b class="hpNo">100</b></div><div class="vital"><span></span></div></div>
      <div class="weapon"><div class="armory"></div><div class="bullets"><b class="ammo"></b><small class="size"></small></div><div class="mag"><span></span></div></div>
      </div>`).join('')+`<div class="perf"></div><div class="feed"></div><div class="countdown"></div><div class="scoreboard" hidden></div>`;
    this.views=[...container.querySelectorAll('.viewport')].map((panel,i)=>{
      const o={panel};
      panel.querySelectorAll('[class]').forEach(child=>o[child.className]=child);
      o.tags=[];
      for(let n=0;n<6;n++){
        let e=document.createElement('div');e.className='namecard';o.tagbox.append(e);o.tags.push(e);
      }
      const id=match.ids[i];
      o.who.textContent=split?'P'+(i+1)+'  /  '+displayName(match,id):displayName(match,id);
      return o;
    });
    if(touch){
      const pad=document.createElement('div');
      pad.className='touch';
      pad.innerHTML='<div class="stick"><b></b></div>'+[['pause','pause'],['jump','next'],['reload','refresh'],['shoot','aim'],['swap','swap'],['aim','aim'],['score','trophy']].map(([key,g])=>'<button data-key="'+key+'" aria-label="'+key+'">'+icon(g)+'</button>').join('');
      container.append(pad);match.input.bindTouch(pad);
    }
    for(const k of ['perf','feed','countdown','scoreboard'])this[k]=container.querySelector('.'+k);
  }
  view(index,me,camera,t){
    const m=this.match,w=m.state,p=me.p,v=m.visual[me.id],u=this.views[index];
    const gun=w[p+12],hp=w[p+7],ammo=w[p+13+gun],size=w[10+gun],reload=w[p+16],scope=gun&&v.ads>.92;
    update(u.timer,clock(w[1]));update(u.myScore,w[p+10]);
    update(u.theirScore,Math.max(0,...m.current.filter(k=>k.id!==me.id).map(k=>w[k.p+10])));
    u.panel.classList.toggle('lowhp',hp<=30);
    update(u.hpNo,hp);u.vital.firstElementChild.style.width=hp+'%';
    change(u.armory,'<span>'+guns[gun]+'</span>'+(gun?lance:rifle));
    update(u.ammo,two(ammo));update(u.size,'/ '+size);
    u.weapon.classList.toggle('warning',ammo<=size*.24);
    u.mag.firstElementChild.style.width=100*(reload?1-reload/w[12+gun]:ammo/size)+'%';
    u.mag.classList.toggle('loading',!!reload);
    const dead=!me.alive,hurt=ages(t,v.hurt,460);
    const direction=ages(t,v.hurt,950);
    u.bleed.style.opacity=dead?.81:hurt*.84+Math.max(0,1-hp/40)*.28;
    u.hurtDir.style.opacity=dead?0:direction;
    if(direction)u.hurtDir.style.transform='translate(-50%,-50%) rotate('+wrap(v.angle-me.yaw)+'rad)';
    u.scope.hidden=dead||!scope;
    u.crosshair.hidden=dead||w[4]>0;
    u.crosshair.classList.toggle('ads',v.ads>.63);
    u.crosshair.style.setProperty('--spread',(5+v.kick*10+Math.hypot(me.vx,me.vz)*19)+'px');
    const hit=ages(t,v.hit,255);
    u.hits.style.opacity=hit?1:0;u.hits.style.color=v.frag?'#ff5b2d':v.head?'#ffd77a':'white';
    u.damage.style.opacity=Math.min(1,ages(t,v.hit,465)*2);
    update(u.damage,v.damage);
    if(dead){
      u.respawn.hidden=false;
      change(u.respawn,'<small>ELIMINATED BY</small><strong>'+displayName(m,w[p+19]-1)+'</strong><span>Redeploying in '+(w[p+9]/60).toFixed(1)+'s</span>');
    }else u.respawn.hidden=true;
    const frag=ages(t,v.frag,1580);
    if(frag){
      change(u.award,icon('skull')+'<span>'+(v.head?'HEADSHOT':'ELIMINATED')+'</span> '+v.target+(w[p+18]>1?' <b> ×'+w[p+18]+'</b>':''));
    }
    u.award.hidden=!frag||dead;
    const safe=me.shield&&!w[4]&&!dead;
    const healed=ages(t,v.heal,1250);
    u.shield.hidden=!safe&&!healed;
    update(u.shield,safe?'Spawn shield':healed?'+ Health':'');
    u.loadTip.hidden=dead||(!reload&&ammo>size*.24);
    update(u.loadTip,reload?'Reloading':m.input.touch?'Reload':'R   Reload');
    const ctx=u.radar.getContext('2d');
    ctx.clearRect(0,0,312,286);
    ctx.fillStyle='#071421bb';ctx.fillRect(0,0,312,286);
    ctx.save();ctx.translate(156,143);
    for(const b of m.game.boxes){
      ctx.fillStyle=b.type===7?'#abbac89e':b.type===4||b.type===5?'#e0d7c95e':'#99b1be99';
      ctx.fillRect(b.x0*7,b.z0*7,(b.x1-b.x0)*7,(b.z1-b.z0)*7);
    }
    for(let i=0;i<4;i++)if(!w[16+i]){
      const [x,z]=m.game.med[i];
      ctx.fillStyle='#68ffcd';ctx.fillRect(x*7-4,z*7-1,8,3);ctx.fillRect(x*7-1,z*7-4,3,8)
    }
    const eye=camera.position.toArray();
    for(const a of u.tags)a.hidden=true;
    for(const e of m.current){
      if(!e.alive||e.id===me.id)continue;
      const seen=visible(m.game.boxes,eye,[e.x,e.y+1.39,e.z]);
      if(seen||ages(t,m.visual[e.id].shot,560)){
        ctx.fillStyle='#ff6849';ctx.beginPath();ctx.arc(e.x*7,e.z*7,6,0,Math.PI*2);ctx.fill();
      }
      if(!seen||dead)continue;
      const screen=new Vector3(e.x,e.y+2.13,e.z).project(camera);
      if(screen.z>=1||screen.z<0||Math.abs(screen.x)>.98||Math.abs(screen.y)>.99)continue;
      const tag=u.tags[e.id];
      tag.hidden=false;
      tag.style.left=50+50*screen.x+'%';tag.style.top=50-50*screen.y+'%';
      tag.classList.toggle('safe',!!e.shield);
      update(tag,displayName(m,e.id));
    }
    ctx.translate(me.x*7,me.z*7);ctx.rotate(me.yaw);
    ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,95,-2.37,-.78);ctx.fillStyle='#8cf5e83a';ctx.fill();
    ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(10,9);ctx.lineTo(0,5);ctx.lineTo(-10,9);ctx.closePath();ctx.fillStyle='#fffcec';ctx.strokeStyle='#061820';ctx.lineWidth=2.5;ctx.stroke();ctx.fill();
    ctx.restore();
  }
  common(now,fps,show){
    const m=this.match,w=m.state;
    this.perf.hidden=!show;
    if(show)change(this.perf,'<b>'+(fps??'–')+'</b> FPS'+(m.client?'<span>'+m.room.ping+' ms</span>':''));
    change(this.feed,m.feed.map(f=>'<div><b class="'+(m.ids.includes(f.killer)?'you':'')+'">'+displayName(m,f.killer)+'</b>'+(f.weapon?lance:rifle)+'<b class="'+(m.ids.includes(f.id)?'you':'')+'">'+displayName(m,f.id)+'</b></div>').join(''));
    this.countdown.hidden=!w[4]&&w[0]>220;
    if(!this.countdown.hidden){
      change(this.countdown,!m.ready?'<small>SYNCING ARENA</small>':'<small>FREE FOR ALL</small><strong>'+(w[4]?Math.ceil(w[4]/60):'GO')+'</strong>');
    }
    this.scoreboard.hidden=!m.input.scores;
    if(!this.scoreboard.hidden)change(this.scoreboard,'<div><h2>Standings</h2>'+scores(m)+'</div>');
  }
}
