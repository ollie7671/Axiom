import {icon,svg} from './icons.js';
import {safeName} from './net.js';
import {clamp} from './sim.js';

export const $=id=>document.getElementById(id);
export const button=(id,label,glyph,primary=false)=>`<button id="${id}" class="action${primary?' primary':''}">${icon(glyph)}${label}${primary?icon('rush'):''}</button>`;
export const link=(id,label,glyph='next')=>`<button id="${id}" class="link">${icon(glyph)}${label}</button>`;
const defaults={sensitivity:100,fov:71,volume:52,mute:false,invert:false,bob:!matchMedia('(prefers-reduced-motion: reduce)').matches,quality:'auto',showFPS:true,name:'Rookie'};
export const prefs={...defaults};
const quality={auto:'Adaptive',fast:'Performance',balanced:'Balanced',high:'High'};
const key='dustwake.preferences.1';
try{
  const data=JSON.parse(localStorage.getItem(key));
  if(data){
    for(const k in defaults)if(typeof data[k]===typeof defaults[k])prefs[k]=data[k];
    prefs.name=safeName(prefs.name);
    prefs.fov=clamp(prefs.fov,58,92);
    prefs.volume=clamp(prefs.volume,0,100);
    prefs.sensitivity=clamp(prefs.sensitivity,15,240);
    if(!Object.hasOwn(quality,prefs.quality))prefs.quality='auto';
  }
}catch{}
export function save(){
  try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
  $('myName').textContent=prefs.name;
  const mute=prefs.mute||!prefs.volume;
  $('sound').firstElementChild.innerHTML=svg(mute?'muted':'sound');
  $('sound').title=mute?'Unmute audio':'Mute audio';
  $('sound').setAttribute('aria-label',$('sound').title);
}
let timer;
export function toast(message){
  clearTimeout(timer);
  $('toast').textContent=message;$('toast').hidden=false;
  timer=setTimeout(()=>$('toast').hidden=true,3400);
}
export async function copy(text,el,label){
  try{await navigator.clipboard.writeText(text)}
  catch{
    const tmp=document.createElement('textarea');
    if(!el){
      el=tmp;tmp.value=text;tmp.style.cssText='position:fixed;left:0;top:0;opacity:0';
      document.body.appendChild(tmp);
    }
    el.focus();el.select();
    try{
      if(!document.execCommand('copy'))throw Error();
    }catch{
      toast('Select the text and press Ctrl + C to copy it.');return;
    }finally{tmp.remove()}
  }
  toast(label+' copied');
}
let onClose=null,previous=null;
export function hide(){
  $('modal').replaceChildren();$('modal').hidden=true;$('home').inert=false;
  onClose=null;
  if(!$('home').hidden)previous?.focus({preventScroll:true});
  previous=null;
}
export function panel(kicker,title,content,close=hide,cls=''){
  const modal=$('modal');
  if(modal.hidden)previous=document.activeElement;
  $('home').inert=true;
  modal.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="title" tabindex="-1" class="panel ${cls}">
    <div class="titlebar"><div><div class="eyebrow"><b class="stripes"></b>${kicker}</div><h2 id="title">${title}</h2></div>
    ${close?'<button id="close" class="icon" aria-label="Close">'+icon('close')+'</button>':''}</div>
    <div class="content">${content}</div></section>`;
  modal.hidden=false;
  onClose=close;
  if(close)$('close').onclick=close;
  modal.firstElementChild.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{
  const modal=$('modal');
  if(modal.hidden)return;
  if(e.code==='Escape'&&!e.repeat&&onClose){
    e.preventDefault();e.stopPropagation();onClose();
  }else if(e.code==='Tab'){
    const focusable=[...modal.querySelectorAll('button:not(:disabled),input,select,textarea,summary')].filter(e=>e.getClientRects().length);
    const i=focusable.indexOf(document.activeElement);
    if(i<0||(e.shiftKey?i===0:i===focusable.length-1)){
      e.preventDefault();focusable[e.shiftKey?focusable.length-1:0]?.focus();
    }
  }
});
$('modal').addEventListener('click',e=>{if(e.target===$('modal')&&onClose&&!$('seats')&&!$('manual'))onClose()});
export function profile(){
  panel('Pilot profile','Callsign',`<form id="nameForm"><label class="field">Display name
    <input type="text" id="nick" maxlength="14" autocomplete="off" spellcheck="false" required></label>
    <p class="note">Use up to 14 letters, numbers, spaces, dashes or underscores. Other players will see this name.</p>
    <div class="bottom"><button type="submit" class="action primary">${icon('check')} Save callsign</button></div></form>`);
  const nick=$('nick');nick.value=prefs.name;nick.focus();nick.select();
  nick.oninput=()=>nick.setCustomValidity('');
  $('nameForm').onsubmit=e=>{
    e.preventDefault();
    if(!/^[A-Za-z0-9 _-]+$/.test(nick.value)||!nick.value.trim()){
      nick.setCustomValidity('Choose a callsign using the characters shown below.');nick.reportValidity();return;
    }
    prefs.name=safeName(nick.value);save();hide();
  };
}
export function settings(back,audio){
  const range=(id,name,min,max,suffix)=>`<label class="setting">${name}<span class="slider"><input id="${id}" type="range" min="${min}" max="${max}" value="${prefs[id]}"><output>${prefs[id]}${suffix}</output></span></label>`;
  const toggle=(id,name)=>`<label class="setting">${name}<input type="checkbox" id="${id}" ${prefs[id]?'checked':''}></label>`;
  panel('Preferences','Settings',`<div class="settingStack">
    ${range('volume','Effects volume',0,100,'%')}${toggle('mute','Mute all sounds')}
    ${range('sensitivity','Look sensitivity',15,240,'%')}
    ${range('fov','Field of view',58,92,'°')}
    <label class="setting">Graphics<select id="quality">${Object.entries(quality).map(([id,text])=>'<option value="'+id+'">'+text+'</option>').join('')}</select></label>
    ${toggle('showFPS','Show FPS counter')}${toggle('invert','Invert vertical look')}${toggle('bob','Camera bob')}
    </div><div class="bottom">${link('reset','Reset','refresh')}${button('done','Done','check',true)}</div>`,back);
  $('quality').value=prefs.quality;
  for(const id of ['quality','volume','sensitivity','fov','invert','showFPS','bob','mute']){
    const el=$(id);
    el.oninput=()=>{
      if(el.type==='range'){
        prefs[id]=Number(el.value);el.nextElementSibling.value=el.value+(id==='fov'?'°':'%');
        if(id==='volume'&&prefs.volume>0)prefs.mute=$('mute').checked=false;
      }else if(el.type==='checkbox')prefs[id]=el.checked;
      else prefs[id]=el.value;
      save();audio.level();
    };
  }
  $('volume').onchange=()=>audio.effect('ui');
  $('reset').onclick=()=>{Object.assign(prefs,defaults,{name:prefs.name});save();audio.level();settings(back,audio)};
  $('done').onclick=back;
}
export function controlsPanel(back=hide,tab=0){
  const rows=[
    [['Move','W A S D'],['Look','Mouse · Arrows'],['Shoot','Left click · F'],['Aim','Right click · E'],['Sprint','Left Shift'],['Jump','Space'],['Reload','R'],['Switch weapon','1 / 2 · Q · Wheel'],['Scores','Tab'],['Pause','Esc · P'],['Mute','M']],
    [['Move','I J K L'],['Look','Arrow keys'],['Shoot','Enter · /'],['Aim','.'],['Sprint','Y'],['Jump','U'],['Reload','O'],['Switch weapon','H'],['Scores','Tab'],['Pause','Esc · P']],
    [['Move','Left stick'],['Look','Right stick'],['Shoot','RT'],['Aim','LT'],['Sprint','Left stick click'],['Jump','A'],['Reload','X'],['Switch weapon','Y'],['Pause','Start']],
    [['Move','Left joystick'],['Look','Drag anywhere'],['Shoot & look','Drag orange target'],['Aim','Small target'],['Jump','Up arrow'],['Reload','Circular arrow'],['Switch weapon','Two arrows'],['Scores','Trophy'],['Pause','Pause icon']]
  ][tab];
  const note=['In split screen, the mouse controls player one and the arrow keys control player two.','Use this layout for player two on a shared keyboard. A connected gamepad also controls player two.','Use a standard gamepad. Press any button to connect. The gamepad controls player two in split screen.','Play in landscape for a wider view. Split screen needs a keyboard or gamepad for player two.'][tab];
  panel('Field manual','Controls',`<div class="segments tabs">${['Player 1','Player 2','Gamepad','Touch'].map((s,i)=>'<button data-tab="'+i+'" aria-pressed="'+(tab===i)+'">'+s+'</button>').join('')}</div>
    <div class="keys">${rows.map(([key,value])=>'<div>'+key+'<kbd>'+value+'</kbd></div>').join('')}</div><p class="note">${note}</p>
    <div class="bottom">${button('done','Back','back')}</div>`,back,'wide');
  $('modal').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>controlsPanel(back,Number(b.dataset.tab)));
  $('done').onclick=back;
}
export function guide(){
  panel('Relay Station 07','How to play',`<div class="guide">
    <h3>${icon('trophy')} Free for all</h3>
    <p>Reach the kill target first or lead after five minutes. Fewer deaths break a tie. Your score is teal. Orange shows your best opponent.</p>
    <h3>${icon('aim')} Two weapons</h3>
    <p>Hold fire for carbine bursts. Press <b>2</b> for the Lance Rail and hold right click to zoom. A rail headshot can eliminate a full-health opponent.</p>
    <h3>${icon('cross')} Stay alive</h3>
    <p>Green crosses restore 45 HP and each kill gives you 20 HP. Blue pads launch you onto high ground. Shooting ends your spawn shield. The radar shows visible enemies and recent shots.</p>
    <h3>${icon('wifi')} Play with friends</h3>
    <p>Use the same file. One player chooses <b>Host match</b> and shares their six-character code. Friends choose <b>Join match</b>. Start when everyone is in the lobby. Keep the host tab open and active.</p>
    <p class="note">Room codes use PeerJS for introductions. Direct invites skip that service. WebRTC connections can reveal network addresses, so play with people you trust. Practice and split screen work offline.</p></div>
    <div class="bottom">${link('keyGuide','Controls','keys')}${button('done','Got it','check',true)}</div>`,hide,'wide');
  $('done').onclick=hide;$('keyGuide').onclick=()=>controlsPanel(guide);
}
export function about(game){
  panel('AXIOM • Graph language','Under the hood',`<div class="guide">
    <p><b>Dustwake</b> is an original 3D shooter built around an AXIOM game simulation. This HTML contains its editable source and two tools written in AXIOM.</p>
    <div class="pipeline"><b>.ax</b>${icon('next')}<b>AXG1</b>${icon('next')}<b>WebAssembly</b></div>
    <p>When you open the file, AXIOM packs the listing into a graph and compiles it into WebAssembly. That module runs movement, collisions, hits, scoring and respawns at 60 ticks per second.</p>
    <p>JavaScript connects the simulation to Three.js, audio, controls, bot decisions and multiplayer. The FPS counter measures rendered frames.</p>
    <p class="note">Rules build ${game.version} · ${game.code.length.toLocaleString()} WebAssembly bytes</p>
    <details><summary>Credits &amp; software licenses</summary><pre id="legal"></pre></details></div>
    <div class="bottom">${link('download','Save dustwake.ax','download')}${button('done','Back','back')}</div>`,hide,'wide');
  $('legal').textContent='Original title art generated for Dustwake. Embedded third-party software and fonts\n\n'+$('licenses').textContent;
  $('download').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([game.listing],{type:'text/plain'}));
    a.download='dustwake.ax';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
  $('done').onclick=hide;
}
