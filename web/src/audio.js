// Local sound effects only. The audio graph is unlocked by a button press.
export class AudioFX{
  constructor(prefs){this.prefs=prefs}
  unlock(){
    try{
      if(!this.ctx){
        const c=this.ctx=new AudioContext();
        const bus=this.bus=c.createGain(),limiter=c.createDynamicsCompressor();
        bus.connect(limiter);limiter.connect(c.destination);
        this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate);
        const wave=this.noise.getChannelData(0);
        for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1;
      }
      if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
      this.level();
    }catch{}
  }
  level(){if(this.bus)this.bus.gain.setTargetAtTime(this.prefs.mute?0:this.prefs.volume/100,this.ctx.currentTime,.02)}
  sound(type,f0,f1,length,gain,wait=0,pan=0){
    if(!this.ctx||this.prefs.mute||this.prefs.volume<=0)return;
    const c=this.ctx,t=c.currentTime+wait;
    const v=c.createGain();v.gain.setValueAtTime(.0001,t);
    v.gain.linearRampToValueAtTime(gain,t+.004);v.gain.exponentialRampToValueAtTime(.0001,t+length);
    const channel=c.createStereoPanner();channel.pan.value=pan;v.connect(channel);channel.connect(this.bus);
    let src,rate;
    if(type==='noise'){
      src=c.createBufferSource();src.buffer=this.noise;
      const filter=c.createBiquadFilter();filter.type='lowpass';filter.Q.value=1.35;
      rate=filter.frequency;src.connect(filter);filter.connect(v);
    }else{
      src=c.createOscillator();src.type=type;rate=src.frequency;src.connect(v);
    }
    rate.setValueAtTime(f0,t);rate.exponentialRampToValueAtTime(f1,t+length);src.start(t);src.stop(t+length+.02);
  }
  fire(rail,volume=1,pan=0){
    const v=volume;
    this.sound('noise',rail?10800:6800,275,rail?.56:.24,.57*v,0,pan);
    this.sound('sine',rail?181:139,34,rail?.45:.18,.59*v,0,pan);
    this.sound('triangle',rail?1480:440,rail?105:53,rail?.42:.116,.24*v,0,pan);
    this.sound('noise',1400,240,rail?.62:.4,.13*v,.045,pan);
    if(rail)this.sound('sine',2300,540,.59,.067*v,.064,pan);
  }
  effect(name){
    switch(name){
      case 'ui':this.sound('sine',640,820,.065,.12);break;
      case 'go':this.sound('sine',1005,765,.33,.23);break;
      case 'tick':this.sound('sine',580,560,.17,.19);break;
      case 'hit':this.sound('noise',9200,860,.085,.15);this.sound('triangle',1390,460,.09,.13);break;
      case 'kill':this.sound('sine',1480,510,.23,.26);this.sound('triangle',480,1050,.29,.18,.065);break;
      case 'hurt':this.sound('noise',910,170,.4,.47);break;
      case 'reload':this.sound('noise',5100,1400,.19,.29);this.sound('noise',2740,530,.32,.32,.56);this.sound('triangle',290,115,.14,.15,.62);break;
      case 'swap':this.sound('noise',3900,810,.18,.3);break;
      case 'jump':this.sound('noise',1310,2370,.22,.13);break;
      case 'step':this.sound('noise',840,170,.16,.17);break;
      case 'pad':this.sound('triangle',74,760,.47,.31);this.sound('noise',660,2340,.35,.25);break;
      case 'med':this.sound('sine',540,1230,.38,.25);break;
      case 'win':this.sound('sine',370,1020,.68,.31);break;
      case 'down':this.sound('sine',196,46,.59,.47);break;
    }
  }
}
