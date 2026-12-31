import * as T from 'three';
import {Batch,unlit,seeded,texture,stamp} from './geometry.js';
const pi=Math.PI;
const dark=0x303943, black=0x1c2633, iron=0x646361,cream=0xedd7af,white=0xffedce,red=0xd84b24,amber=0xff842c,blue=0x1b7c90;
const line=0xa49b85;
// The desert and station never move. Their diffuse vertex lighting can be
// calculated once. Moving weapons and agents keep live scene lighting.
const sunlight=new T.Vector3(24,43,-32).normalize();
const warm=new T.Color(0xffefc6).multiplyScalar(2.46/pi);
const sky=new T.Color(0xeff7ff).multiplyScalar(1.98/pi);
const sand=new T.Color(0xe7dce1).multiplyScalar(1.98/pi);
function staticColors(mesh){
  const {color,normal}=mesh.geometry.attributes;
  const n=new T.Vector3(),tint=new T.Color(),value=new T.Color();
  const colors=color.clone();
  for(let i=0;i<normal.count;i+=3){
    n.fromBufferAttribute(normal,i);
    tint.copy(sand).lerp(sky,.5+n.y*.5);
    const f=Math.max(0,n.dot(sunlight));
    tint.r+=f*warm.r;tint.g+=f*warm.g;tint.b+=f*warm.b;
    value.fromBufferAttribute(color,i).multiply(tint);
    for(let j=i;j<i+3;j++)colors.setXYZ(j,value.r,value.g,value.b);
  }
  return colors;
}

function skybox(scene,rnd){
  const dome=new T.Mesh(new T.SphereGeometry(128,36,24),new T.ShaderMaterial({
    depthWrite:false,side:T.BackSide,
    vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',
    fragmentShader:`
    varying vec3 ray;
    void main(){
      vec3 d=normalize(ray);
      vec3 s=normalize(vec3(.56,.34,-.85));
      float a=distance(d,s);
      vec3 col=mix(vec3(1.,.794,.543),vec3(.255,.739,.836),smoothstep(.03,.49,d.y));
      col=mix(col,vec3(.059,.325,.566),smoothstep(.34,.96,d.y));
      col+=vec3(.63,.27,.093)*exp(-a*4.6)+vec3(.35,.19,.11)*exp(-a*12.);
      col=mix(col,vec3(1.,.999,.827),1.-smoothstep(.086,.089,a));
      gl_FragColor=vec4(col,1.);
    }`
  }));
  dome.frustumCulled=false; dome.renderOrder=-20;scene.add(dome);
  const wisps=texture(2048,512,(ctx,w,h)=>{
    for(let i=0;i<46;i++){
      const x=rnd()*w,y=185+rnd()*245;
      const span=29+rnd()*158;
      for(let j=0;j<5;j++){
        const left=x+rnd()*span*.35,top=y+j*3;
        ctx.fillStyle=['#ffd49287','#ffe3ae96','#ffeececb','#fff4d4ac','#ffe0c377'][j];
        ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left+span*.27,top-3);
        ctx.lineTo(left+span*.42,top-2);ctx.lineTo(left+span*.5,top-4);
        ctx.lineTo(left+span,top+1.5);ctx.lineTo(left+span*.21,top+1.5);ctx.fill();
      }
    }
  });
  const wispySky=new T.Mesh(new T.SphereGeometry(106,52,18,0,2*pi,0,pi/2),new T.MeshBasicMaterial({map:wisps,transparent:true,side:T.BackSide,depthWrite:false,fog:false}));
  wispySky.renderOrder=-5;
  scene.add(wispySky);
  const clouds=new Batch();
  for(const i of [0,1.6,9]){
    clouds.beam([-70,23+i*.18,37+i],[78,46+i*.12,-23+i],.14,.1,0xfff0d0);
  }
  scene.add(clouds.mesh(new T.MeshBasicMaterial({vertexColors:true,fog:false})));
}
function rock(g,rnd,x,y,z,r,h){
  const levels=[0,.32,.41,.45,.52,.78,.82,.96,1];
  const widths=[1,.9,.72,.77,.75,.69,.62,.57,.49];
  const shades=[0x934539,0xbd5d39,0xb44f32,0xdf7d46,0xd26639,0xd67342,0xed8c4b,0xf5a654];
  const count=7,facets=Array.from({length:count},()=>.69+rnd()*.42);
  const slope=.5+rnd()*.5;
  let prev;
  for(let u=0;u<levels.length;u++){
    const ring=facets.map((f,i)=>{
      const t=2*pi*i/count+x;
      const radius=r*f*widths[u];
      return new T.Vector3(x+Math.cos(t)*radius+h*levels[u]*.07,y+h*(levels[u]+.05*Math.sin(t)*(1-u*.068)),z+Math.sin(t)*radius*slope);
    });
    if(prev){
      for(let i=0;i<count;i++){
        const j=(i+1)%count;
        g.face(prev[i],ring[i],ring[j],shades[u-1]);
        g.face(prev[i],ring[j],prev[j],shades[u-1]);
      }
    }
    prev=ring;
  }
  for(let i=1;i<count-1;i++)g.face(prev[0],prev[i+1],prev[i],0xffb066);
}
function desert(scene,rnd){
  const g=new Batch();
  for(let i=0;i<78;i++){
    const t=rnd()*pi*2;
    const dist=32+Math.pow(rnd(),.75)*46;
    const x=Math.sin(t)*dist,z=Math.cos(t)*dist;
    const high=t>2.05&&t<2.78?.29:1;
    const h=6+rnd()*29*high;
    rock(g,rnd,x,-4,z,5+rnd()*13,h);
    if(i%6===0)rock(g,rnd,x+.056*h,h-7,z,2+rnd()*2.6,4+rnd()*9*high);
  }
  for(let i=0;i<13;i++){
    const t=i/13*pi*2,x=Math.sin(t)*29,z=Math.cos(t)*27;
    rock(g,rnd,x,-3,z,3+rnd()*5,6+rnd()*7);
  }
  for(const [x,z,h] of [[-11,-26,13],[24,-14,12],[-29,10,21],[-23,-20,10],[9,27,17],[27,19,14]]){
    for(let sign of [-1,1]){
      g.beam([x+sign*1.02,-1,z],[x+sign*.39,h,z],.25,.25,dark);
      for(let j=0;j<4;j++){
        g.beam([x+sign*.6,h-j*1.95,z],[x-sign*.6,h-(j+1)*1.95,z],.1,.1,dark);
      }
    }
    g.box(x,h,z,3,.36,2.2,dark);
    g.box(x,h+.54,z,1.4,1.25,1.4,iron);
    g.cyl(x,h+3,z,.03,.125,6,dark,5);
    g.box(x,h+6,z,.13,.24,.13,0xff6633);
    g.box(x,h+1.3,z,3.8,.17,.3,dark);
    for(const side of [-1,1]){
      g.box(x+side*1.6,h+1.17,z,.45,2.36,.34,cream);
      g.box(x+side*1.6,h+.88,z,.46,.24,.36,red);
    }
  }
  // Sagging power lines between the radio masts.
  for(const [a,b] of [[[-23,10,-20],[-11,13,-26]],[[24,12,-14],[27,14,19]],[[27,14,19],[9,17,27]]]){
    for(let j=0;j<2;j++){
      let last=null;
      for(let i=0;i<=12;i++){
        const t=i/12;
        const p=[a[0]+(b[0]-a[0])*t+j,a[1]+(b[1]-a[1])*t-(2+j*.41)*Math.sin(pi*t),a[2]+(b[2]-a[2])*t];
        if(last)g.beam(last,p,.047,.047,black);
        last=p;
      }
    }
  }
  const mesh=g.mesh(unlit);
  mesh.geometry.setAttribute('color',staticColors(mesh));
  scene.add(mesh);
}
function ground(scene,game,rnd){
  const tex=texture(2048,2048,(ctx,width,height)=>{
    ctx.fillStyle='#cb9667';ctx.fillRect(0,0,width,height);
    ctx.save();ctx.scale(width/42,height/38);ctx.translate(21,19);
    function rect(x,z,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,z,w,h)}
    function road(w,d){
      rect(-w/2,-d/2,w,d,'#b4a28a');
      for(let i=0;i<d;i+=2.5){
        rect(-w/2,-d/2+i,w,.021,'#85796a');
        for(let j=0;j<w;j+=2.4)rect(-w/2+j,-d/2+i,.022,2.5,'#8c7d66');
      }
      for(let s of [-1,1]){
        rect(s*(w/2-.1),-d/2,.065,d,'#e0c28c');
        rect(s*(w/2-.35),-d/2,.09,d,'#e6ce9f');
        for(let i=0;i<d;i++)rect(s*(w/2-.24),i-d/2,.05,.52,'#755d49');
      }
    }
    road(10.5,38);
    ctx.save();ctx.rotate(pi/2);road(8.5,42);ctx.restore();
    for(let i=0;i<4;i++){
      ctx.rotate(pi/2);
      rect(-1.7,4.31,3.4,.08,'#ede5c3');
      for(let j=-5;j<=5;j++){
        ctx.save();ctx.translate(j*.29,4.53);ctx.rotate(-.43);
        rect(0,-.18,.157,.39,'#da6532');ctx.restore();
      }
    }
    for(let i=0;i<520;i++){
      let x=rnd()*42-21,z=rnd()*38-19;
      ctx.beginPath();ctx.moveTo(x,z);
      for(let j=0;j<3;j++)ctx.lineTo(x+rnd()*3,z+rnd());
      ctx.fillStyle=rnd()<.5?'#e9bc7e24':'#96705217';ctx.fill();
    }
    for(const [x,z] of game.med){
      ctx.beginPath();ctx.arc(x,z,.98,0,2*pi);ctx.lineWidth=.065;ctx.strokeStyle='#e3f8e7';ctx.stroke();
    }
    for(const b of game.boxes){
      ctx.shadowColor='#392637bc';ctx.shadowBlur=34;ctx.shadowOffsetY=4;
      rect(b.x0,b.z0,b.x1-b.x0,b.z1-b.z0,'#5e4838');
    }
    ctx.restore();
    for(let i=0;i<52000;i++){
      const r=rnd();ctx.fillStyle=r<.5?'#82573545':'#f9ce9e44';
      ctx.fillRect(rnd()*width,rnd()*height,1+rnd()*3,1+rnd()*2);
    }
  });
  // Project the same AXIOM cover onto a second floor texture. This
  // eliminates shadow lookups on slower devices without losing depth cues.
  const shaded=texture(2048,2048,(ctx,W,H)=>{
    ctx.drawImage(tex.image,0,0);
    ctx.scale(W/42,H/38);ctx.translate(21,19);
    ctx.fillStyle='#29213059';
    ctx.beginPath();
    for(const {x0,z0,x1,z1,h} of game.boxes){
      const dx=-h*24/43,dz=h*32/43;
      ctx.moveTo(x0,z0);ctx.lineTo(x1,z0);ctx.lineTo(x1,z1);
      ctx.lineTo(x1+dx,z1+dz);ctx.lineTo(x0+dx,z1+dz);
      ctx.lineTo(x0+dx,z0+dz);ctx.closePath();
    }
    ctx.fill();
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(42,38),new T.MeshLambertMaterial({map:tex}));
  mesh.rotation.x=-pi*.5;mesh.receiveShadow=true;
  scene.add(mesh);
  return cheap=>{mesh.material.map=cheap?shaded:tex;mesh.material.needsUpdate=true};
}
function label(scene,x,y,z,angle,txt,color='#faeed2',w=1.6,h=.78){
  const tex=texture(512,256,(c,W,H)=>{
    c.fillStyle=color;c.font='400 194px Anton';c.textAlign='center';c.textBaseline='middle';
    c.fillText(txt,W/2,H/2+14,W*.94);
  });
  scene.add(stamp(w,h,tex,x,y,z,angle));
}
function perimeter(scene,g,neon,rnd){
  for(let i=0;i<4;i++){
    const long=i%2===0;
    const a=i*pi/2, c=Math.cos(a),s=Math.sin(a);
    const span=long?42:38, N=long?12:11;
    const edge=long?19:21;
    function tile(u,y,d,w,h,th,col){
      g.box(u*c+(-edge+d)*s,y,(-edge+d)*c-u*s,w,h,th,col,0,a);
    }
    for(let k=0;k<N;k++){
      const pitch=span/N,u=pitch*(k+.5)-span/2;
      let top=(k===2||k===N-3)?5.5:3.95;
      const faction=long?i===0:i===1,paint=faction?red:blue;
      const gate=(k===N/2-1||k===N/2);
      tile(u,top/2,-.24,pitch+.01,top,.46,black);
      tile(u,.38,0,pitch-.08,.76,.14,dark);
      tile(u,1.7,0,pitch-.1,1.79,.12,gate?dark:cream);
      tile(u,2.54,.064,pitch-.08,.14,.04,iron);
      tile(u,(2.73+top)*.5,0,pitch-.09,top-2.74,.09,gate?dark:paint);
      tile(u,top,.03,pitch+.02,.19,.35,dark);
      tile(u-pitch*.47,top/2,.085,.22,top,.22,black);
      tile(u,.87,.075,pitch-.22,.15,.048,paint);
      if(k%3===0){
        tile(u,2.1,.095,1.4,.46,.07,dark);
        for(let z=0;z<3;z++)tile(u,1.98+z*.12,.13,1.27,.033,.065,iron);
      }
      if(top>5){
        for(let t=0;t<4;t++)tile(u+(.42-t*.28),3.8,.1,.13,.46,.09,cream);
        tile(u,6.5,-.2,.094,2.1,.15,black);
        tile(u,7.65,-.18,1.6,.36,.22,black);
        tile(u,7.67,-.04,1.5,.25,.12,0xfff1c3);
      }
      if(k===1||k===N-2){
        tile(u,5.5,0,.085,3.35,.085,dark);
        tile(u+.68,6.47,0,1.38,1.38,.045,paint);
        tile(u+.68,6,0,1.38,.08,.06,cream);
      }
    }
    const id=long?i===0?'01':'02':i===1?'03':'04';
    const u=long?-9.2:7;
    label(scene,u*c+(-edge+.13)*s,1.75,(-edge+.13)*c-u*s,a,id,'#525159',1.9,1.5);
  }
}
function obstacle(g,neon,scene,b){
  const {x0,z0,x1,z1,h,type}=b;
  const x=(x0+x1)/2,z=(z0+z1)/2,w=x1-x0,d=z1-z0;
  const section=Math.abs(x)>Math.abs(z)?x>0:z<0;
  const paint=type===2?red:type===3?blue:section?red:blue;
  function band(y,ht,col,offset=0){g.box(x,y,z,w+offset,ht,d+offset,col)}
  function rim(y,ht,col,th=.08){
    for(let sign of [-1,1]){
      g.box(x,y,z+sign*(d*.5-.018),w+.055,ht,th,col);
      g.box(x+sign*(w*.5-.018),y,z,th,ht,d+.055,col);
    }
  }
  function corners(y,ht,sz,c){
    for(let i of [-1,1])for(let j of [-1,1])g.box(x+i*(w-sz+.064)/2,y,z+j*(d-sz+.064)/2,sz,ht,sz,c);
  }
  function faces(fn){
    for(let side=0;side<4;side++){
      const a=side*pi*.5,sideways=side%2===1,span=sideways?d:w;
      const nx=Math.sin(a),nz=Math.cos(a),cx=x+nx*(sideways?w:d)*.5,cz=z+nz*(sideways?w:d)*.5;
      const slab=(u,y,th,wide,tall,depth,c)=>g.box(cx+nz*u+nx*th,y,cz-nx*u+nz*th,wide,tall,depth,c,0,a);
      fn(slab,span,cx+nx*.075,cz+nz*.075,a,side);
    }
  }
  if(type===1){
    band(h/2,h-.06,cream);band(.27,.55,dark,.034);band(h-.54,.73,paint,.018);
    rim(.59,.08,iron);rim(h-.09,.18,black,.16);corners(h/2,h,.19,dark);
    faces((slab,width,cx,cz,a,i)=>{
      const n=Math.floor(width/2);
      for(let j=1;j<n;j++)slab(j*width/n-width/2,h*.48,.01,.036,h*.7,.042,line);
      if(width>6){
        slab(0,1.35,.048,2.85,2.7,.104,dark);
        slab(0,1.18,.116,2.49,2.36,.08,black);
        for(let j=0;j<10;j++)slab(0,.125+j*.23,.167,2.43,.2,.07,0x46515b);
        slab(0,2.55,.11,1.68,.133,.21,white);
        for(let sign of [-1,1]){
          for(let j=0;j<5;j++)slab(sign*1.31,.23+j*.49,.12,.15,.2,.08,amber);
        }
        label(scene,cx+Math.cos(a)*2.6,1.48,cz-Math.sin(a)*2.6,a,section?'A':'B','#333e47',1.4,1.53);
      }else{
        slab(0,1.51,.07,width*.56,.58,.2,dark);
        for(let j=0;j<5;j++)slab(0,1.31+j*.1,.2,width*.5,.045,.086,iron);
      }
    });
    for(let j=-1;j<=1;j++)g.box(x+w*.23*j,h+.004,z,.067,.01,d-.4,line);
  }
  if(type===2||type===3){
    band(h*.5,h-.14,paint,-.04);
    rim(.135,.27,dark,.14);rim(h-.1,.2,dark,.17);
    corners(h*.5,h,.24,dark);
    faces((slab,width,cx,cz,a,i)=>{
      if(width>4){
        const n=Math.floor(width/.41);
        for(let j=0;j<n;j++){
          const u=(j+.5)*width/n-width*.5;
          if(Math.abs(u+.29*width)<.8)continue;
          slab(u,h/2,.01,.12,h-.45,.079,paint);
        }
        label(scene,cx-Math.cos(a)*.29*width,h*.58,cz+Math.sin(a)*.29*width,a,type===2?'07':'09','#f4e3be',1.58,1.19);
        slab(-.29*width,.82,.035,1.06,.045,.03,white);
      }else{
        for(const s of [-1,1]){
          slab(s*width*.23,h*.5,.02,width*.41,h-.49,.09,iron);
          slab(s*width*.23,h*.5,.089,width*.36,h-.65,.068,paint);
          slab(s*.32,h*.5,.146,.08,h-.48,.1,line);
        }
      }
      for(const s of [-1,1])slab(s*(width*.5-.42),h-.36,.073,.31,.115,.05,white);
    });
  }
  if(type===4){
    const tint=h<1.3?0xa58161:0x857260;
    band(h*.5,h-.04,tint,-.065);
    corners(h*.5,h,.155,dark);rim(h-.092,.17,dark,.16);rim(.092,.17,dark,.16);
    faces((slab,width,cx,cz,a,i)=>{
      const midW=width-.42;
      slab(0,h/2,0,midW,h-.47,.08,0x554d48);
      slab(0,h/2,.026,midW-.12,h-.58,.08,tint);
      for(let s of [-1,1])slab(s*width*.317,h/2,.066,.09,h-.31,.083,dark);
      slab(0,h*.61,.075,.34,.141,.055,cream);
      slab(.104,h*.61,.109,.052,.141,.02,amber);
      slab(-width*.5+.17,h-.14,.068,.28,.092,.046,amber);
    });
  }
  if(type===5){
    band(h/2,h,0xada68c);rim(h-.135,.23,cream,.06);rim(.28,.14,dark);
    faces((slab,width)=>{
      slab(0,h-.31,0,width-.04,.32,.046,black);
      for(let i=.22;i<width;i+=.47)slab(i-width*.5,h-.31,.023,.245,.31,.047,amber);
    });
  }
  if(type===6){
    // Central relay. Recessed vents, high-voltage strip and lift mast.
    band(h/2,h-.23,0x4a4d53,-.14);
    for(let i=0;i<9;i++)rim(.57+i*.27,.12,black,.17);
    band(h-.93,1.51,0xed642a,.055);
    rim(h-.16,.31,black,.27);rim(.21,.4,dark,.22);rim(2.81,.25,dark,.28);
    corners(1.66,3.32,.46,cream);
    faces((slab,width,cx,cz,a,i)=>{
      for(let s of [-1,1]){
        slab(s*1.29,1.51,.087,.18,2.62,.18,black);
        slab(s*1.28,1.68,.187,.043,1.78,.029,0x9bf8e2);
      }
      slab(0,1.44,.1,1.39,2.34,.18,0x272f38);
      for(let j=0;j<3;j++)slab(0,.72+j*.18,.206,.93,.054,.05,iron);
      label(scene,cx,3.59,cz,a,'07','#fff7e3',2.13,1.34);
    });
    g.cyl(x,h+.12,z,1.41,1.49,.48,dark);
    g.cyl(x,h+.73,z,.84,1.15,1.16,cream);
    g.cyl(x,h+.76,z,.94,1,.21,red);
    g.cyl(x,h+1.82,z,.185,.38,2.27,black);
    g.box(x,h+2.57,z,3.08,.18,.26,iron);
    for(let sign of [-1,1]){
      g.box(x+sign*1.05,h+2.64,z,.324,1.44,.35,cream);
      g.box(x+sign*1.05,h+2.28,z,.344,.16,.37,red);
      neon.box(x+sign*1.05,h+3.42,z,.24,.09,.29,0xff6d28);
    }
    g.cyl(x,h+3.88,z,.024,.084,3.7,black,6);
    neon.cyl(x,h+5.86,z,.059,.059,.3,0xff5428,6);
  }
}
export function createWorld(game){
  const scene=new T.Scene(),rnd=seeded(61),g=new Batch(),lights=new Batch();
  scene.background=new T.Color(0xf5ceaa);
  scene.fog=new T.Fog(0xf3bd8d,16,85);
  skybox(scene,rnd);desert(scene,rnd);const setFloor=ground(scene,game,rnd);
  perimeter(scene,g,lights,rnd);
  game.boxes.filter(b=>b.type!==7).forEach(b=>obstacle(g,lights,scene,b));
  const meds=game.med.map(([x,z])=>{
    g.cyl(x,.038,z,.72,.8,.076,dark,12);
    lights.cyl(x,.084,z,.58,.6,.034,0x5df8cd,12);
    g.cyl(x,.108,z,.47,.47,.04,dark,12);
    const item=new Batch();
    item.bevel(0,0,0,.53,.42,.22,0xc0fff0,.059);
    for(let s of [-1,1]){
      item.box(0,0,s*.12,.31,.09,.045,0x00af85);
      item.box(0,0,s*.12,.106,.304,.045,0x00af85);
    }
    const med=item.mesh(unlit);med.position.set(x,.8,z);scene.add(med);
    return med;
  });
  for(const [x,z] of game.pads){
    g.cyl(x,.039,z,.91,1,.078,black,12);
    lights.cyl(x,.086,z,.84,.88,.045,0x56edff,12);
    g.cyl(x,.115,z,.74,.74,.06,dark,12);
    for(let i=-1;i<=1;i++)for(let sign of [-1,1]){
      lights.box(x+sign*.186,.152,z+i*.31,.46,.026,.117,0x58e7fa,0,-.49*sign);
    }
  }
  const level=g.mesh();level.castShadow=true;level.receiveShadow=true;
  scene.add(level,lights.mesh(unlit));
  scene.add(new T.HemisphereLight(0xeff7ff,0xe7dce1,1.98));
  const sun=new T.DirectionalLight(0xffefc6,2.46);
  sun.position.set(24,43,-32);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-31,right:31,top:31,bottom:-31,near:5,far:110});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.bias=-.00022;sun.shadow.normalBias=.022;
  scene.add(sun);
  const lit=level.material,original=level.geometry.attributes.color;
  const shaded=staticColors(level);
  function lighting(cheap){
    setFloor(cheap);
    level.geometry.setAttribute('color',cheap?shaded:original);
    level.material=cheap?unlit:lit;
    sun.castShadow=!cheap;
  }
  return {scene,meds,lighting};
}
