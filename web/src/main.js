import {svg,icon} from './icons.js';
import {Room,safeCode,safeName,uniqueName} from './net.js';
import {Session} from './session.js';
import {View} from './view.js';
import {AudioFX} from './audio.js';
import {Input} from './input.js';
import {buildGame,CAP,chars,clamp} from './sim.js';
import {scores,displayName} from './hud.js';
import {$,prefs,save,button,link,panel,hide,toast,copy,profile,settings,controlsPanel,guide,about} from './dialogs.js';

document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon));
for(let j=0;j<43;j++){
  const s=document.createElement('i');
  s.style.cssText='left:'+Math.random()*96+'%;top:'+(35+Math.random()*85)+'%;animation-duration:'+(3+Math.random()*9)+'s;animation-delay:-'+Math.random()*13+'s;scale:'+(Math.random()*.9+.25);
  document.querySelector('.cinders').append(s);
}
let game,view,match,room,options,interval,frameID;
const audio=new AudioFX(prefs);
const input=new Input($('arena'),prefs,{pause,mute,tip:toast});
const arena='Relay Station 07';
const levels=['Easy','Regular','Expert'];
const titles={practice:'Practice',split:'Split screen',host:'Host match',guest:'Match lobby'};
const count=()=>room.members.filter(Boolean).length;
const confirmCode='Copy the room code to share with your friends.';
const privacy='Only connect with people you trust. Peer connections may share network addresses.';
const human=()=>({name:prefs.name});
const makeRoster=base=>{
  const roster=Array.from({length:CAP},(_,i)=>base[i]&&{name:safeName(base[i].name)});
  let n=options.bots;
  for(let id=0;id<CAP;id++)if(!roster[id]&&n>0){
    roster[id]={name:uniqueName(chars[id],roster),bot:true};n--;
  }
  return roster;
};
const cleanOptions=o=>({
  limit:[5,10,20].includes(o?.limit)?o.limit:10,
  level:[0,1,2].includes(o?.level)?o.level:0,
  bots:Number.isInteger(o?.bots)?clamp(o.bots,0,CAP-1):0
});
function fatal(err){
  console.error(err);
  home();
  panel('Dustwake','Unable to play','<p id="explain"></p><div class="bottom">'+button('done','Back','back')+'</div>');
  $('explain').textContent=err?.message||'Try a recent version of Chrome or Edge with WebGL 2 enabled.';
  $('done').onclick=hide;
}
function mute(){
  prefs.mute=!(prefs.mute||!prefs.volume);
  if(!prefs.mute&&!prefs.volume)prefs.volume=52;
  audio.level();save();
  if(match)toast(prefs.mute?'Audio muted':'Audio on');
}
function endMatch(){
  if(!match)return;
  match.stopped=true;match=null;
  clearInterval(interval);cancelAnimationFrame(frameID);
  input.disable();view?.stop();
  $('art').hidden=false;$('home').hidden=false;
  if(room)room.started=false;
}
function home(){
  endMatch();
  if(room){room.close();room=null}
  hide();$('toast').hidden=true;
}
function resume(){
  if(!match||match.finished)return;
  hide();match.pause(false);input.enable();
}
function pause(){
  if(!match||match.finished||!input.active)return;
  input.disable();match.pause(true);
  pausePanel();
}
function pausePanel(){
  const host=room?.host;
  const again=!room?button('restart','Restart match','refresh'):host?button('return','Back to lobby','human'):'';
  panel(arena,room?'Match menu':'Paused',`
    ${room?'<p class="note live">The match is still running. '+(host?'Leaving closes the room for everyone.':'')+'</p>':''}
    <div class="stack">${button('resume','Resume','play',true)}
    <div class="twin">${button('rules','Controls','keys')}${button('tune','Settings','settings')}</div>
    ${again}${button('leave',host?'Close room':'Leave match','leave')}</div>`,resume,'narrow');
  $('resume').onclick=resume;
  $('rules').onclick=()=>controlsPanel(pausePanel, input.touch?3:0);
  $('tune').onclick=()=>settings(pausePanel,audio);
  if($('restart'))$('restart').onclick=()=>setup(match.mode,true);
  if($('return'))$('return').onclick=returnLobby;
  $('leave').onclick=home;
}
function showEnd(m){
  if(match!==m)return;
  input.disable();
  const id=m.state[3]-1,won=m.ids.includes(id),draw=id===CAP;
  const title=draw?'Draw':won&&m.mode!=='split'?'Victory':displayName(m,id)+' wins';
  const actions=m.client?'<p class="note">Waiting for the host to return to the lobby…</p>':
    room?button('return','Back to lobby','human',true):button('again','Play again','refresh',true);
  panel(arena+'  /  Match complete',title,`${scores(m)}
    <div class="bottom">${link('leave',room?.host?'Close room':'Leave','leave')}${actions}</div>`,null,'wide results');
  if($('again'))$('again').onclick=()=>setup(m.mode,true);
  if($('return'))$('return').onclick=returnLobby;
  $('leave').onclick=home;
}
function returnLobby(){
  if(room.host)room.broadcast({kind:'lobbyReturn'});
  endMatch();lobby();
}
function loop(){
  if(!match||match.stopped||match.finished)return;
  try{match.pump(performance.now())}catch(e){fatal(e)}
}
function render(t){
  if(!match||match.stopped)return;
  loop();
  if(!match)return;
  try{
    if(!match.paused||match.network)view.frame(t);
    if(!match.finished)frameID=requestAnimationFrame(render);
  }catch(e){fatal(e)}
}
function begin(mode,roster){
  endMatch();
  let m;
  try{
    view??=new View($('arena'),$('overlay'),game,prefs);
    m=match=new Session({game,mode,opts:{...options},roster,room,input,audio,done:()=>queueMicrotask(()=>showEnd(m))});
    $('home').hidden=true;$('art').hidden=true;hide();
    $('toast').hidden=true;
    view.start(m);
    if(room){
      room.started=true;
      if(room.host){
        room.broadcast({kind:'match',opts:m.opts});m.send();
      }
    }
    if(m.client){
      m.pause(true);
      panel(arena,'Match starting',`<p>Free for all · First to ${m.opts.limit} kills</p>
      <p class="note">Click below to take control of your player. The match is live.</p>
      <div class="stack">${button('deploy','Deploy','play',true)}</div>`,null,'narrow');
      $('deploy').onclick=resume;
    }else input.enable();
    m.last=performance.now();
    frameID=requestAnimationFrame(render);
    interval=setInterval(loop,12);
  }catch(e){fatal(e)}
}
function picker(id,label,items,value,disabled=false){
  return `<div class="setting"><span>${label}</span><div class="segments" role="group" aria-label="${label}">${items.map(([v,name])=>`<button data-option="${id}" data-value="${v}" aria-pressed="${v===value}" ${disabled?'disabled':''}>${name}</button>`).join('')}</div></div>`;
}
function config(min,max,readonly,change){
  const el=$('config'),active=document.activeElement?.dataset;
  options.bots=clamp(options.bots,min,max);
  if(readonly){
    el.innerHTML=`<p class="summary">Free for all <b>·</b> First to ${options.limit} <b>·</b> ${options.bots?options.bots+' '+levels[options.level].toLowerCase()+' bot'+(options.bots===1?'':'s'):'No bots'}</p>`;
    return;
  }
  el.innerHTML=picker('limit','Kill target',[[5,5],[10,10],[20,20]],options.limit)+
    picker('bots','Bots',Array.from({length:max-min+1},(_,i)=>[min+i,min+i]),options.bots,max===min)+
    (options.bots?picker('level','Difficulty',levels.map((l,i)=>[i,l]),options.level):'');
  for(const b of el.querySelectorAll('button')){
    if(active?.option===b.dataset.option&&active.value===b.dataset.value)b.focus({preventScroll:true});
    b.onclick=()=>{
      options[b.dataset.option]=Number(b.dataset.value);
      config(min,max,false,change);
      change?.();
    };
  }
}
function setup(mode,replay=false){
  const split=mode==='split';
  if(!replay)options={limit:10,level:0,bots:split?0:3};
  const start=()=>begin(mode,makeRoster([human(),split?{name:prefs.name==='Player 2'?'Guest':'Player 2'}:null]));
  if(replay){start();return}
  const note=split?`<div class="splitKeys">
    <p><b>P1</b> Mouse + WASD</p>
    <p><b>P2</b> Gamepad or IJKL + arrow keys. Enter fires, U jumps and H swaps weapons.</p>
    </div>`:`<p class="note">${input.touch?'Drag to turn. Use the left stick to move and the orange button to fire.':'WASD to move, mouse to aim, left click to fire. Press Q to switch weapons.'}</p>`;
  panel('Offline  /  '+arena,titles[mode],`<div class="summary">Free for all <b>·</b> 5 minutes</div>
    <div id="config" class="settingStack"></div>${note}
    <div class="bottom">${link('info','Controls','keys')}${button('start','Start match','play',true)}</div>`);
  config(split?0:1,split?4:5,false);
  const chosen=options;
  $('info').onclick=()=>controlsPanel(()=>{setup(mode);options=chosen;config(split?0:1,split?4:5,false)},split?1:input.touch?3:0);
  $('start').onclick=start;
}
function syncOptions(){
  if(!room?.host)return;
  options.bots=Math.min(options.bots,CAP-count());
  room.broadcast({kind:'options',opts:options});
}
function fillRoster(){
  const r=room;
  const people=count(),roster=makeRoster(r.members);
  $('seats').innerHTML=roster.map((m,i)=>`<div class="person ${!m?'open':i===r.id?'you':''}">${icon(!m?'plus':m.bot?'bot':'human')}<span>${m?.name||'Open'}</span>${m?'<small>'+(m.bot?'Bot':i===0?'Host':i===r.id?'You':'')+'</small>':''}</div>`).join('');
  $('howMany').textContent=people+' / '+CAP;
  if(r.host){
    $('invite').disabled=people===CAP;
    $('start').disabled=people+options.bots<2;
    $('waiting').hidden=!$('start').disabled;
  }
}
function refresh(){
  if(!room||room.started||!$('seats'))return;
  $('status').textContent=room.status;
  $('status').classList.toggle('online',room.host?room.cloud:true);
  config(0,CAP-count(),!room.host,()=>{syncOptions();fillRoster()});
  fillRoster();
}
function lobby(){
  const r=room;
  const host=r.host;
  panel(arena,titles[host?'host':'guest'],`<div class="roomPeople"><div class="ticket">
    <div><small>Room code</small><strong id="code">${r.code}</strong></div>
    <div class="share">${link('copy','Copy code','copy')}${host?link('invite','Direct invite','wifi'):''}</div>
    </div><p class="connection"><span id="status"></span></p>
    <div class="rosterHead">Players <span id="howMany"></span></div>
    <div id="seats"></div></div><div class="roomSetup"><div id="config" class="settingStack"></div>
    <p id="waiting" class="note">${host?'Invite a friend or add bots to start.':'Waiting for the host to start…'}</p>
    <div class="bottom">${link('exit',host?'Close room':'Leave room','leave')}${host?button('start','Start match','play',true):''}</div></div>`,home,'lobby');
  $('copy').title=confirmCode;
  $('copy').onclick=()=>copy(r.code,null,'Room code');
  $('exit').onclick=home;
  if(host){
    $('invite').onclick=directHost;
    $('start').onclick=()=>{
      if(count()+options.bots>=2)begin('host',makeRoster(r.members));
    };
    syncOptions();
  }
  refresh();
}
function connect(host){
  if(room)room.close();
  const r=room=new Room(host,prefs.name,game.version,{
    change(){
      if(room!==r||r.started)return;
      if(!host&&r.id>=1&&r.members[r.id]&&!$('seats'))lobby();
      else refresh();
    },
    joined(id){
      if(room!==r)return;
      syncOptions();
      if(count()===CAP&&r.direct){r.cancelDirect();lobby()}
      if($('manual')&&[...r.links].some(link=>link.id===id&&link.path==='Direct WebRTC'))lobby();
      refresh();
      toast(r.members[id].name+' joined');
    },
    left(id){
      if(room!==r)return;
      if(match&&!match.finished){
        match.drop(id);
        if(match.roster.filter(Boolean).length<2){returnLobby();toast('Last opponent left. Back in the lobby.');return}
        toast('A player left the match.');
      }else if(!r.started){syncOptions();refresh()}
    },
    lost(reason){
      if(room!==r)return;
      const code=r.code;
      home();join(code,reason);
    },
    directFailed(reason){
      if(room!==r)return;
      if(host)lobby();else{home();join()}
      toast(reason);
    },
    packet(id,w){if(room===r)match?.packet(id,w)},
    message(data){
      if(host||room!==r)return;
      if(data.kind==='lobbyReturn'){returnLobby();return}
      if(data.kind==='drop'&&match&&Number.isInteger(data.id)&&data.id>0&&data.id<CAP&&data.id!==r.id){
        match.drop(data.id);return;
      }
      if(r.started||!r.members[r.id]||!['options','match'].includes(data.kind))return;
      options=cleanOptions(data.opts);refresh();
      if(data.kind==='match')begin('guest',makeRoster(r.members));
    }
  });
  return r;
}
function host(){
  options=cleanOptions();
  const r=connect(true);
  r.open();lobby();
}
function join(code='',error=''){
  options=cleanOptions();
  panel('Multiplayer','Join match',`<form id="joinForm">
    <label class="field">Room code<input id="joinCode" class="codeBox" type="text" autocomplete="off" maxlength="6" spellcheck="false" placeholder="ABC123" required></label>
    <p class="note">Ask the host for their six-character code. You both need the same version of Dustwake.</p>
    <p id="joinError" class="error" hidden></p>
    <div class="bottom"><button id="manualJoin" type="button" class="link">${icon('wifi')} Direct invite</button>
    <button id="submit" class="action primary" type="submit">${icon('join')}Join match${icon('rush')}</button></div></form>`,home);
  const el=$('joinCode');
  el.value=safeCode(code);el.focus();el.select();
  if(error){$('joinError').textContent=error;$('joinError').hidden=false}
  const format=()=>{el.value=safeCode(el.value);$('submit').disabled=el.value.length!==6};
  el.oninput=format;format();
  $('manualJoin').onclick=directGuest;
  $('joinForm').onsubmit=e=>{
    e.preventDefault();if(el.value.length!==6)return;
    const key=el.value;
    const r=connect(false);
    const cancel=()=>{home();join(key)};
    panel('Room '+key,'Joining…','<p class="note">Connecting to the host. Keep this window open.</p><div class="bottom">'+button('cancel','Cancel','close')+'</div>',cancel,'narrow');
    $('cancel').onclick=cancel;
    r.open(key);
  };
}
function inviteText(id,label,editable=true){
  return `<label class="field">${label}<textarea id="${id}" maxlength="30000" autocapitalize="off" autocomplete="off" spellcheck="false" ${editable?'':'readonly'}></textarea></label>`;
}
function inviteFailure(err){
  $('problem').textContent=err.message||'Connection failed. Try another invite.';
  $('problem').hidden=false;
}
async function directHost(){
  const r=room;
  const cancel=()=>{r.cancelDirect();lobby()};
  panel('Host  /  WebRTC','Direct invite',`<div id="manual">
    <p class="note">Send one invite to one friend. They open <b>Join match → Direct invite</b> and send you a reply. ${privacy}</p>
    ${inviteText('offer','1. Send this invite',false)}${link('copyOffer','Copy invite','copy')}
    ${inviteText('answer','2. Paste their reply')}
    <p id="problem" hidden class="error"></p>
    <div class="bottom">${link('cancel','Lobby','back')}${button('accept','Connect','wifi',true)}</div></div>`,cancel);
  $('cancel').onclick=cancel;
  const txt=$('offer'),send=$('copyOffer'),accept=$('accept'),answer=$('answer');
  send.disabled=accept.disabled=true;txt.value='Preparing invite…';
  try{
    const token=await r.directStep();
    if(!txt.isConnected)return;
    txt.value=token;
    send.disabled=false;
    send.onclick=()=>copy(token,txt,'Invite');
    const sync=()=>accept.disabled=!answer.value.trim();
    answer.oninput=sync;sync();
    accept.onclick=async()=>{
      accept.disabled=true;answer.readOnly=true;
      try{
        await r.accept(answer.value);
        if(accept.isConnected)accept.textContent='Connecting…';
      }catch(e){
        if(accept.isConnected){inviteFailure(e);accept.disabled=false;answer.readOnly=false}
      }
    };
  }catch(e){
    if(txt.isConnected){txt.value='';inviteFailure(e)}
  }
}
function directGuest(){
  const r=connect(false);
  const cancel=()=>{home();join()};
  panel('Guest  /  WebRTC','Direct invite',`<div id="manual">
    <p class="note">Paste the long invite from your host here. ${privacy}</p>
    ${inviteText('offer','1. Paste the invite')}
    <p id="problem" hidden class="error"></p>
    <div class="bottom">${link('cancel','Back','back')}${button('reply','Create reply','next',true)}</div></div>`,cancel);
  $('cancel').onclick=cancel;
  const el=$('offer'),reply=$('reply');
  el.focus();
  reply.disabled=true;el.oninput=()=>reply.disabled=!el.value.trim();
  reply.onclick=async()=>{
    reply.disabled=true;el.readOnly=true;reply.textContent='Preparing…';
    try{
      const token=await r.directStep(el.value);
      if(!el.isConnected)return;
      $('manual').innerHTML=`<p class="note">Send the reply to your host. Leave this window open. You will join automatically once they connect.</p>
        ${inviteText('answer','2. Send this reply',false)}
        <div class="bottom">${link('cancel','Cancel','close')}${button('copyReply','Copy reply','copy',true)}</div>`;
      $('answer').value=token;
      $('cancel').onclick=cancel;
      $('copyReply').onclick=()=>copy(token,$('answer'),'Reply');
    }catch(e){
      if(el.isConnected){
        inviteFailure(e);reply.disabled=false;el.readOnly=false;reply.textContent='Create reply';
      }
    }
  };
}
function init(){
  save();
  game=buildGame();
  document.addEventListener('click',e=>{
    if(e.target.closest('button')&&!e.target.closest('.touch')){
      audio.unlock();
      if(!e.target.closest('#sound'))audio.effect('ui');
    }
  },true);
  $('profile').onclick=profile;
  $('sound').onclick=mute;
  $('guide').onclick=guide;
  $('settings').onclick=()=>settings(hide,audio);
  $('controls').onclick=()=>controlsPanel(hide,input.touch?3:0);
  $('about').onclick=()=>about(game);
  $('host').onclick=host;
  $('join').onclick=()=>join();
  $('practice').onclick=()=>setup('practice');
  $('split').onclick=()=>setup('split');
  $('expand').hidden=!document.fullscreenEnabled;
  $('expand').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{toast('Fullscreen unavailable. Try F11.')}
  };
  document.addEventListener('fullscreenchange',()=>{
    const full=!!document.fullscreenElement;
    $('expand').firstElementChild.innerHTML=svg(full?'exitfull':'full');
    $('expand').title=full?'Exit fullscreen':'Fullscreen';
    $('expand').setAttribute('aria-label',$('expand').title);
  });
  window.addEventListener('pagehide',home);
  if(__TEST__)window.lab={game,input,prefs,home,pause,resume,get view(){return view},get match(){return match},get room(){return room}};
}
try{init()}catch(e){fatal(e)}
