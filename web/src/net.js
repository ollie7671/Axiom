// The short code is for discovery only. After signalling, packets travel
// through WebRTC data channels. Direct invites use the native WebRTC API.
import {Peer} from 'peerjs';
import {CAP,WORDS} from './sim.js';
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>alphabet[x%32]).join('');
const settings={iceServers:[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}]};
const namePrefix='dustwake1-';
export const safeName=x=>(typeof x==='string'?x:'').replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,14)||'Player';
export const safeCode=x=>String(x).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
// Disambiguate default callsigns without silently changing a saved profile.
export function uniqueName(name,taken){
  const base=safeName(name);
  let text=base,i=1;
  while(taken.some(p=>p?.name.toLowerCase()===text.toLowerCase())){
    const suffix=' '+(++i);
    text=base.slice(0,14-suffix.length).trimEnd()+suffix;
  }
  return text;
}
// Congested connections can skip stale motion. The winning snapshot must
// always be queued, since the host stops its tick loop at match end.
const skip=(d,dc)=>d instanceof ArrayBuffer&&dc.bufferedAmount>16000&&
  !(d.byteLength===4*WORDS&&new Int32Array(d)[3]!==0);
const pack=o=>o instanceof ArrayBuffer?o:JSON.stringify(o);
const now=()=>performance.now();
const directError='Could not read that invite. Copy the entire text and check which step you are on.';
async function transform(input,stream){
  const reader=new Blob([input]).stream().pipeThrough(stream).getReader(),arr=[];
  let size=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>20000){reader.cancel();throw Error(directError)}
    arr.push(value);
  }
  return new Uint8Array(await new Blob(arr).arrayBuffer());
}
async function encode(desc){
  const data=new TextEncoder().encode(desc.sdp);
  const zipped=typeof CompressionStream!=='undefined';
  const bytes=zipped?await transform(data,new CompressionStream('deflate')):data;
  return (desc.type==='offer'?'DW-H':'DW-J')+(zipped?'Z.':'R.')+btoa(String.fromCharCode(...bytes));
}
async function decode(raw,type){
  try{
    const code=raw.replace(/\s/g,'');
    if(code.length>30000||!code.startsWith(type==='offer'?'DW-H':'DW-J')||code[5]!=='.')throw Error();
    const b=Uint8Array.from(atob(code.slice(6)),c=>c.charCodeAt(0));
    const sdp=new TextDecoder().decode(code[4]==='Z'?await transform(b,new DecompressionStream('deflate')):b);
    if(!sdp.startsWith('v=0')||!/^m=application /m.test(sdp)||/^m=(?!application )/m.test(sdp)||sdp.length>20000)throw Error();
    return {sdp,type};
  }catch{throw Error(directError)}
}
function ice(pc){
  if(pc.iceGatheringState==='complete')return Promise.resolve();
  return new Promise(resolve=>{
    function stop(){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);resolve()}
    function change(){if(pc.iceGatheringState==='complete')stop()}
    const timer=setTimeout(stop,3300);
    pc.addEventListener('icegatheringstatechange',change);
  });
}
export class Room{
  constructor(isHost,name,version,events){
    this.host=isHost;this.name=safeName(name);this.version=version;
    this.id=isHost?0:-1;this.events=events;
    this.members=Array(CAP).fill(null);
    if(isHost)this.members[0]={name:this.name};
    this.status='';this.cloud=false;this.started=false;this.closed=false;
    this.links=new Set();this.localLinks=new Map();this.token=random(12);
    this.direct=null;this.inFlight=null;this.ping=0;
    this.clock=setInterval(()=>this.beat(),1400);
  }
  changed(){if(!this.closed)this.events.change?.(this)}
  beat(){
    for(const link of this.links){
      if(now()-link.last>16000)this.drop(link);
      else if(link.id>=0)link.send({kind:'pulse',at:Math.round(now())});
    }
  }
  drop(link,reason='Connection lost. The host may have left the room.'){
    if(!this.links.delete(link))return;
    try{link.close()}catch{}
    if(this.closed)return;
    if(this.host){
      if(link.id>0){
        this.members[link.id]=null;
        this.events.left?.(link.id);this.sync();
      }
    }else if(link===this.main||!this.main){
      this.main=null;
      this.events.lost?.(reason);
    }
  }
  connect(path,send,close){
    if(this.closed||this.links.size>12){close();return null}
    const link={id:-1,path,last:now(),close,
      send:d=>{if(this.closed)return;try{send(pack(d))}catch{queueMicrotask(()=>this.drop(link))}},
      receive:d=>this.receive(link,d)};
    this.links.add(link);
    if(!this.host){
      if(this.main){this.links.delete(link);close();return null}
      this.main=link;clearTimeout(this.shortTimeout);clearTimeout(this.connectTimer);
      this.status='Waiting for the host…';
      link.send({kind:'hello',name:this.name,version:this.version});
    }
    return link;
  }
  receive(link,wire){
    if(this.closed||!this.links.has(link))return;
    link.last=now();
    if(wire instanceof ArrayBuffer){
      if(!this.host&&link.id===0&&wire.byteLength===4*WORDS)this.events.packet?.(0,new Int32Array(wire));
      if(this.host&&link.id>0&&wire.byteLength===28){
        const cmd=new Int32Array(wire);
        if(cmd[0]>0&&Math.abs(cmd[1])<=31416&&Math.abs(cmd[2])<=15100&&
          Math.abs(cmd[3])<=100&&Math.abs(cmd[4])<=100&&cmd[5]>=0&&cmd[5]<32&&cmd[6]>=0&&cmd[6]<=2)
          this.events.packet?.(link.id,cmd);
      }
      return;
    }
    if(typeof wire!=='string'||wire.length>6000)return;
    let d;
    try{d=JSON.parse(wire)}catch{return}
    if(!d||typeof d!=='object')return;
    if(d.kind==='bye'){this.drop(link,'The host closed the room.');return}
    if(d.kind==='pulse'){link.send({kind:'pong',at:d.at});return}
    if(d.kind==='pong'){
      if(Number.isFinite(d.at))this.ping=Math.max(0,Math.round(now()-d.at));
      return;
    }
    if(this.host){
      if(d.kind!=='hello'||link.id>=0)return;
      const free=this.members.findIndex(x=>!x);
      if(this.started||free<1||d.version!==this.version){
        link.send({kind:'denied',why:this.started?'started':free<1?'full':'version'});
        setTimeout(()=>this.drop(link),350);return;
      }
      link.id=free;
      this.members[free]={name:uniqueName(d.name,this.members)};
      link.send({kind:'welcome',id:free,code:this.code});
      this.sync();this.events.joined?.(free);
      return;
    }
    if(d.kind==='denied'){
      const why=d.why==='started'?'Match in progress. Join in the next lobby.':d.why==='full'?'Room full.':'Your game versions differ. Open the same HTML file.';
      this.drop(link,why);return;
    }
    if(d.kind==='welcome'&&link.id===-1&&Number.isInteger(d.id)&&d.id>0&&d.id<CAP){
      this.code=safeCode(d.code);this.id=d.id;link.id=0;this.status='Connected';clearTimeout(this.inFlight);
      if(this.direct?.pc===link.pc)this.direct=null;
      this.changed();
      return;
    }
    if(link.id!==0)return;
    if(d.kind==='lobby'&&Array.isArray(d.members)&&d.members.length===CAP&&d.members[0]&&d.members[this.id]){
      this.members=d.members.map(m=>m?{name:safeName(m.name)}:null);
      this.changed();
    }else if(d.kind==='options'||d.kind==='match'||d.kind==='lobbyReturn'||d.kind==='drop'){
      this.events.message?.(d);
    }
  }
  broadcast(packet){for(const link of this.links)if(link.id>0)link.send(packet)}
  send(cmd){if(this.main?.id===0)this.main.send(cmd)}
  sync(){this.broadcast({kind:'lobby',members:this.members});this.changed()}
  // Same-profile tabs do not depend on the public signalling service.
  local(){
    if(!window.BroadcastChannel)return;
    try{this.bus=new BroadcastChannel(namePrefix+this.code)}catch{return}
    const post=(to,body)=>this.bus?.postMessage({to,from:this.token,body});
    this.bus.onmessage=({data})=>{
      if(!data||data.from===this.token||this.closed||typeof data.from!=='string')return;
      const {from,to,body}=data;
      if(this.host&&to==='host'&&body==='knock'){post(from,'present');return}
      if(to!==this.token)return;
      if(!this.host&&body==='present'&&!this.main){
        this.localLinks.set(from,this.connect('Local tabs',d=>post(from,d),()=>this.localLinks.delete(from)));
        return;
      }
      let l=this.localLinks.get(from);
      if(!l&&this.host){
        l=this.connect('Local tabs',d=>post(from,d),()=>this.localLinks.delete(from));
        if(l)this.localLinks.set(from,l);
      }
      l?.receive(body);
    };
    if(!this.host)post('host','knock');
  }
  open(code){
    this.code=this.host?random(6):safeCode(code);
    this.status=this.host?'Opening room…':'Finding room…';
    this.local();this.changed();
    if(this.host)this.signal();
    else{
      this.shortTimeout=setTimeout(()=>{if(!this.main)this.signal()},450);
      this.connectTimer=setTimeout(()=>{if(!this.main&&!this.closed)this.events.lost?.('No response. Check the code or try a direct invite.')},14000);
    }
  }
  signal(){
    const unavailable=()=>{
      if(this.closed)return;
      this.cloud=false;
      if(this.host){this.status='Local only · Use a direct invite for another PC';this.changed()}
      else if(!this.main)this.events.lost?.('Room unavailable. Check the code or use a direct invite.');
    };
    if(typeof RTCPeerConnection!=='function'){unavailable();return}
    try{
      const pid=namePrefix+(this.host?this.code:'guest-'+this.token);
      const server=__TEST__&&window.testPeerServer?window.testPeerServer:{host:'0.peerjs.com',port:443,secure:true};
      const peer=this.peer=new Peer(pid,{...server,debug:0});
      const incoming=c=>{
        let link;
        c.on('open',()=>{
          const channel=c.dataChannel;
          link=this.connect('WebRTC',d=>{
            if(skip(d,channel))return;
            c.send(d);
          },()=>c.close());
        });
        c.on('data',d=>link?.receive(d));
        c.on('close',()=>{if(link)this.drop(link)});
        c.on('error',()=>{if(link)this.drop(link)});
      };
      peer.on('open',()=>{
        if(this.closed)return;
        this.cloud=true;
        if(this.host){this.status='Room online';this.changed()}
        else if(!this.main)incoming(peer.connect(namePrefix+this.code,{serialization:'raw',reliable:true}));
      });
      peer.on('connection',c=>{if(this.host)incoming(c);else c.close()});
      peer.on('call',c=>c.close());
      peer.on('error',e=>{if(!this.host||['network','server-error','socket-error','socket-closed','unavailable-id','disconnected'].includes(e.type))unavailable()});
      peer.on('disconnected',unavailable);
      if(this.host)this.signalTimer=setTimeout(()=>{if(!this.cloud)unavailable()},6500);
    }catch{unavailable()}
  }
  cancelDirect(){
    clearTimeout(this.inFlight);
    if(this.direct)this.direct.pc.close();
    this.direct=null;
  }
  async directStep(offer){
    this.cancelDirect();
    if(!window.RTCPeerConnection)throw Error('WebRTC unavailable. Try a recent Chrome, Edge or Firefox browser.');
    const remote=this.host?null:await decode(offer,'offer');
    if(this.closed)throw Error('Invite closed.');
    const pc=new RTCPeerConnection(settings);
    this.direct={pc};
    let link;
    const channel=dc=>{
      dc.binaryType='arraybuffer';
      dc.onopen=()=>{
        link=this.connect('Direct WebRTC',d=>{
          if(skip(d,dc))return;
          dc.send(d);
        },()=>pc.close());
        if(link){link.pc=pc;this.direct=null;clearTimeout(this.inFlight)}
      };
      dc.onmessage=e=>link?.receive(e.data);
      dc.onclose=()=>{if(link)this.drop(link)};
      dc.onerror=()=>{if(link)this.drop(link)};
    };
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='failed'){
        if(link)this.drop(link);
        else if(this.direct?.pc===pc)this.directFailed();
      }
    };
    try{
      if(this.host){
        channel(pc.createDataChannel('dustwake'));
        await pc.setLocalDescription(await pc.createOffer());
      }else{
        pc.ondatachannel=e=>channel(e.channel);
        await pc.setRemoteDescription(remote);
        await pc.setLocalDescription(await pc.createAnswer());
      }
      await ice(pc);
      if(this.direct?.pc!==pc||this.closed)throw Error('Invite closed.');
      return await encode(pc.localDescription);
    }catch(e){if(this.direct?.pc===pc)this.cancelDirect();throw e}
  }
  async accept(answer){
    const pc=this.direct?.pc;
    if(!pc)throw Error('Make a new invite.');
    await pc.setRemoteDescription(await decode(answer,'answer'));
    this.inFlight=setTimeout(()=>{if(this.direct?.pc===pc)this.directFailed()},16000);
  }
  directFailed(){
    this.cancelDirect();
    if(!this.closed)this.events.directFailed?.('The network blocked this peer connection. Try the same Wi-Fi or split screen.');
  }
  close(){
    if(this.closed)return;
    clearInterval(this.clock);clearTimeout(this.shortTimeout);clearTimeout(this.connectTimer);clearTimeout(this.signalTimer);
    this.cancelDirect();
    for(const link of this.links)link.send({kind:'bye'});
    this.closed=true;
    for(const link of this.links)this.drop(link);
    this.bus?.close();this.peer?.destroy();
  }
}
