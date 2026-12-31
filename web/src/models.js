import * as T from 'three';
import {Batch,unlit,texture,stamp,discTexture} from './geometry.js';
import {clamp} from './sim.js';
const suit=0x202733,metal=0x384655,carbon=0x141b26,gasket=0x0c111a,ivory=0xffe9cb,grey=0xb2ac9c;
const orange=0xf94a16,cyan=0x73fff7,black=0x101217,amber=0xff8c24,pi=Math.PI;
const deco=[0xff4624,0xff5934,0xfea11c,0xf54e57,0xe64225,0xff5436];
const sharedShadow=()=>discTexture();
function buildAgent(i){
  const paint=deco[i],group=new T.Group();
  const torso=new Batch(),head=new Batch(),face=new Batch();
  // Helmet with floating visor, jaw assembly and radio.
  head.bevel(0,.018,0,.397,.39,.409,ivory,.085);
  head.bevel(0,-.024,-.105,.412,.261,.289,carbon,.068,.12);
  head.bevel(0,-.102,-.132,.246,.139,.234,grey,.039,-.27);
  head.box(0,-.117,-.24,.109,.079,.038,carbon,.13);
  head.box(.128,.201,.002,.046,.018,.238,paint);
  head.box(.068,.212,.002,.027,.013,.232,paint);
  head.box(0,.059,.197,.274,.064,.028,carbon);
  face.bevel(0,.017,-.183,.382,.116,.155,orange,.049,.18);
  face.box(-.028,.045,-.263,.258,.024,.009,amber,.17);
  face.box(-.114,.048,-.269,.081,.012,.009,0xffeed1);
  head.cyl(-.189,.215,.025,.007,.012,.294,suit);
  for(const sign of [-1,1]){
    head.box(sign*.195,-.029,.031,.062,.155,.121,metal);
    head.box(sign*.222,-.023,.017,.025,.11,.082,ivory);
    head.box(sign*.168,.116,-.156,.052,.064,.069,paint);
  }
  const skull=new T.Group();skull.add(head.mesh(),face.mesh(unlit));skull.position.y=1.652;
  torso.bevel(0,1.209,0,.493,.686,.322,suit,.064);
  torso.bevel(0,1.303,-.061,.54,.364,.374,ivory,.064,-.061);
  torso.bevel(0,1.289,.193,.44,.486,.17,metal,.044);
  torso.box(0,1.314,.288,.319,.343,.059,ivory);
  torso.box(0,1.337,.331,.195,.055,.038,paint);
  torso.box(-.126,1.284,-.242,.108,.339,.03,paint,.04);
  torso.box(0,1.07,-.052,.372,.15,.317,grey);
  torso.bevel(0,.904,0,.497,.187,.356,black,.035);
  torso.box(.035,.958,-.205,.159,.083,.068,ivory);
  for(let s of [-1,1]){
    torso.box(s*.24,.96,.03,.111,.162,.317,metal);
    torso.bevel(s*.313,1.257,-.028,.19,.356,.216,suit,.045,.26);
    torso.bevel(s*.323,1.403,-.065,.217,.233,.258,ivory,.047,.29,0,.17*s);
    torso.box(s*.414,1.392,-.051,.056,.083,.207,paint,.29,0,.17*s);
    torso.beam([s*.332,1.14,-.065],[s*.162+.085,1.266,s<0?-.536:-.337],.155,.158,metal);
    torso.beam([s*.332,1.14,-.065],[s*.225+.067,1.226,s<0?-.392:-.257],.163,.167,grey);
  }
  torso.cyl(0,1.497,-.012,.248,.289,.149,paint,10);
  torso.box(-.245,1.446,.305,.467,.124,.154,paint,-.11,.55,.12);
  torso.box(-.36,1.408,.534,.163,.103,.244,0xc63524,.32,-.92);
  const body=torso.mesh();
  const arms=new T.Group(),held=new Batch(),shootLight=new Batch();
  held.bevel(.165,-.004,-.4,.165,.152,.763,carbon,.023);
  held.box(.165,.052,-.515,.174,.102,.44,ivory);
  held.box(.165,.123,-.371,.11,.048,.174,metal);
  held.box(.165,.041,-.65,.184,.119,.098,paint);
  held.box(.165,-.148,-.386,.105,.237,.133,suit,.25);
  held.cyl(.165,-.012,-.835,.053,.053,.165,suit,8,pi/2);
  shootLight.cyl(.165,-.012,-.921,.032,.032,.022,amber,7,pi/2);
  arms.add(held.mesh(),shootLight.mesh(unlit));arms.position.y=1.321;
  const legs=[];
  for(let s of [-1,1]){
    const l=new Batch();
    l.bevel(0,-.209,0,.203,.428,.237,suit,.05,.07);
    l.bevel(s*.071,-.217,-.027,.119,.285,.243,grey,.033);
    l.bevel(0,-.464,-.042,.215,.245,.246,black,.033);
    l.bevel(0,-.454,-.121,.189,.19,.133,ivory,.039,-.12);
    l.bevel(0,-.636,.014,.171,.34,.204,metal,.029,.1);
    l.box(0,-.731,.029,.179,.068,.213,paint,.11);
    l.bevel(0,-.823,-.03,.213,.142,.34,black,.025);
    const piece=l.mesh();piece.position.set(s*.133,.9,s*.085);piece.rotation.z=.093*s;
    legs.push(piece);group.add(piece);
  }
  group.add(body,skull,arms);
  const shield=new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({color:0x83fff6,transparent:true,opacity:.2,wireframe:true,depthWrite:false}));
  shield.position.y=.93;shield.scale.set(.6,1.08,.61);
  group.add(shield);
  return {group,legs,body,arms,skull,shield};
}
export function agents(scene,game){
  const shadow=sharedShadow();
  const all=Array.from({length:6},(_,i)=>{
    const a=buildAgent(i);scene.add(a.group);a.group.visible=false;
    a.shadow=stamp(1.74,1.54,shadow,0,0,0,0,true);scene.add(a.shadow);a.shadow.visible=false;
    return a;
  });
  function update(list,time){
    for(const a of all)a.group.visible=a.shadow.visible=false;
    for(const p of list){
      if(!p.alive)continue;
      const {group,shadow,body,skull,arms,legs,shield}=all[p.id];
      group.visible=shadow.visible=true;
      let floor=0;
      for(const b of game.boxes)if(p.x>=b.x0&&p.x<=b.x1&&p.z>=b.z0&&p.z<=b.z1&&p.y+.08>=b.h)floor=Math.max(floor,b.h);
      shadow.position.set(p.x,floor+.014,p.z);
      const phase=time*14+p.id*7;
      const move=clamp(Math.hypot(p.vx,p.vz)*9,0,1);
      const float=p.y>floor+.11;
      const bob=Math.abs(Math.sin(phase))*.043*move;
      group.position.set(p.x,p.y,p.z);group.rotation.y=-p.yaw;
      legs[0].rotation.x=float?.55:Math.sin(phase)*.61*move;
      legs[1].rotation.x=float?-.36:-legs[0].rotation.x;
      arms.rotation.x=p.pitch*.84;skull.rotation.x=p.pitch*.74;
      body.position.y=bob;skull.position.y=1.652+bob;arms.position.y=1.32+bob;
      shield.visible=p.shield>0;
    }
  }
  return {all,update};
}
// The view model has its own projection. Its surfaces never clip through
// the terrain or inherit the other player's field of view in split screen.
function weapon(rail){
  const root=new T.Group();
  const g=new Batch(),emit=new Batch();
  const accent=rail?0x089ea7:orange;
  const casing=rail?0x625f61:ivory;
  // Receiver, upper rail, barrel shroud, recessed cooling channels.
  g.bevel(0,0,-.055,.132,.14,.568,carbon,.019);
  g.bevel(0,-.01,.13,.143,.134,.171,metal,.019);
  g.bevel(0,-.009,.184,.122,.111,.097,carbon,.013);
  g.bevel(0,.008,-.208,.143,.125,.325,casing,.012);
  g.bevel(0,.01,.043,.158,.116,.118,casing,.013,-.066);
  g.box(0,.068,-.104,.118,.012,.529,metal);
  g.box(0,.071,-.159,.084,.013,.519,black);
  for(let n=0;n<12;n++)g.box(0,.082,-.164-n*.025,.103,.015,.016,metal);
  for(const side of [-1,1]){
    g.box(side*.074,.021,-.145,.005,.051,.189,accent);
    g.box(side*.078,.029,-.126,.005,.019,.133,gasket);
    g.box(side*.082,.03,-.126,.004,.007,.09,lineColor(rail));
    g.box(side*.078,.001,-.273,.012,.07,.026,accent,.21);
    g.box(side*.078,.001,-.305,.012,.07,.012,accent,.21);
    g.bevel(side*.072,-.027,-.067,.019,.046,.165,metal,.006);
    g.box(side*.083,.012,.054,.012,.031,.099,accent);
    for(let i=0;i<3;i++)g.box(side*.09,.011,.024+i*.022,.004,.017,.009,black,.19);
    for(let i=0;i<3;i++)g.cyl(side*.077,-.029,-.32+i*.116,.006,.006,.011,gasket,8,0,pi/2);
  }
  const tip=rail?-.846:-.679;
  g.cyl(0,.008,-.483,.036,.04,.36,carbon,12,pi/2);
  g.bevel(0,.009,-.421,.144,.145,.139,casing,.015);
  g.bevel(0,.014,-.485,.129,.134,.039,metal,.009);
  g.bevel(0,.015,-.524,.112,.114,.07,accent,.008);
  g.cyl(0,.013,tip+.083,.06,.06,.15,gasket,10,pi/2);
  g.cyl(0,.013,tip+.067,.062,.062,.049,metal,10,pi/2);
  for(let i=0;i<4;i++)g.box(0,.081,-.376-i*.026,.103,.011,.016,metal);
  if(rail){
    for(let s of [-1,1]){
      g.bevel(s*.053,.008,-.621,.049,.105,.389,ivory,.014);
      emit.box(s*.078,.023,-.637,.006,.014,.28,cyan);
    }
    g.cyl(0,.134,-.027,.068,.074,.259,suit,14,pi/2);
    g.cyl(0,.134,.105,.063,.067,.041,black,14,pi/2);
    g.cyl(0,.134,.126,.051,.051,.006,0x224351,14,pi/2);
    emit.cyl(0,.134,.132,.04,.04,.003,0x4e97a1,14,pi/2);
    g.box(0,.136,-.182,.13,.12,.077,accent);
    g.cyl(0,.203,-.038,.029,.029,.024,metal,10);
  }else{
    // Open reflex sight with two glowing marks at the rear.
    g.bevel(0,.09,-.034,.128,.031,.164,gasket,.009);
    for(const s of [-1,1]){
      g.bevel(s*.055,.138,-.039,.016,.089,.049,metal,.004,0,0,.076*s);
      g.box(s*.049,.113,-.006,.019,.023,.047,carbon);
      emit.box(s*.048,.119,.019,.014,.014,.007,cyan);
      g.box(s*.053,.153,-.065,.014,.042,.014,gasket);
    }
    g.bevel(0,.184,-.04,.115,.014,.046,metal,.004);
    g.bevel(0,.107,-.464,.018,.06,.012,black,.003);
    emit.box(0,.135,-.454,.014,.013,.004,amber);
  }
  // Stock with digital charge indicator and three service screws.
  g.bevel(0,-.003,.21,.16,.144,.138,ivory,.02);
  g.bevel(0,.013,.267,.144,.101,.045,carbon,.012);
  g.bevel(0,.018,.29,.127,.074,.011,black,.008);
  for(let i=0;i<3;i++)emit.box(-.035+i*.035,.052,.237,.021,.011,.044,cyan);
  g.box(0,.066,.225,.141,.014,.038,accent);
  for(let s of [-1,1]){
    g.box(s*.081,-.01,.195,.009,.06,.064,metal);
    g.cyl(s*.084,.004,.182,.008,.008,.01,black,7,0,pi/2);
  }
  // Magazine and articulated support arm.
  const mag=new Batch();
  mag.bevel(0,-.149,-.088,.097,.234,.135,metal,.017,.19);
  mag.box(0,-.238,-.105,.113,.037,.152,accent,.19);
  const hand=new Batch();
  hand.beam([-.43,-.37,.285],[-.2,-.222,-.181],.178,.154,suit);
  hand.beam([-.347,-.31,.146],[-.166,-.17,-.266],.179,.159,ivory);
  hand.beam([-.224,-.219,-.128],[-.199,-.188,-.195],.185,.173,accent);
  hand.beam([-.183,-.178,-.21],[-.1,-.095,-.351],.139,.14,black);
  hand.bevel(-.069,-.078,-.375,.152,.133,.18,suit,.029,.12,.28);
  for(let i=0;i<4;i++){
    hand.bevel(-.027,-.083,-.437+i*.039,.17,.08,.036,carbon,.009,.013,0,-.54);
  }
  hand.bevel(-.089,-.023,-.373,.059,.065,.166,metal,.018,.24);
  hand.bevel(-.1,-.048,-.338,.059,.085,.07,gasket,.01);
  const magazine=mag.mesh(),glove=hand.mesh();
  const id=texture(512,128,(c,W,H)=>{
    c.fillStyle='#27313b';c.font='400 86px Anton';c.textBaseline='middle';
    c.fillText(rail?'LANCE   /  05':'VX-7   /  26',13,H*.55);
  });
  const serial=stamp(.115,.031,id,-.0721,.045,-.15,-pi/2);
  const flash=new Batch();
  flash.cyl(0,.011,tip-.105,.003,.115,.32,0xffee9d,7,pi/2);
  for(let i=0;i<7;i++){
    const ang=i*2*pi/7;
    flash.beam([0,.01,tip],[Math.cos(ang)*.127,.01+Math.sin(ang)*.127,tip-.2],.024,.024,0xff9131);
  }
  const flame=flash.mesh(unlit);
  root.add(g.mesh(),emit.mesh(unlit),serial,magazine,glove,flame);
  return {root,magazine,glove,flame};
}
function lineColor(rail){return rail?0xffaa33:0x56e0cb}
export function makeHands(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.028,5);
  const key=new T.DirectionalLight(0xffedcc,2.55);key.position.set(-2,4,2);
  const edge=new T.DirectionalLight(0xff8c38,1.32);edge.position.set(2,0,-3);
  scene.add(new T.HemisphereLight(0xe4f5ff,0x9687a5,1.86),key,edge);
  const guns=[weapon(false),weapon(true)];
  guns.forEach(g=>scene.add(g.root));
  function update(p,w,ratio,state,t){
    camera.aspect=ratio;camera.fov=ratio>2.1?49:60;camera.updateProjectionMatrix();
    const q=p.p,rail=w[q+12],model=guns[rail],ads=state.ads;
    guns.forEach((m,i)=>m.root.visible=i===rail);
    if(rail&&ads>.92){model.root.visible=false;return}
    const walk=Math.min(1,Math.hypot(p.vx,p.vz)*7);
    const phase=t*(walk>.9?13:10);
    const reload=w[q+16]/w[12+rail];
    const pulling=Math.sin(pi*reload);
    const resting=Math.sin(t*2)*.0034;
    const bob=Math.sin(phase)*walk*.012;
    const slip=Math.sin(phase*2)*walk*.008;
    const lean=state.sway,hip=1-ads;
    const kick=state.kick;
    model.root.position.set((.261+bob+lean)*hip+.107*pulling,
       (-.241+slip+resting)*hip-.144*ads-.105*pulling+.014*kick-.043*state.sprint,
       -.635-.016*ads+.049*kick);
    model.root.position.x*=clamp(ratio/1.4,.62,1.08);
    model.root.rotation.set(.054*hip+.036*kick+.36*pulling,
      .157*hip+.23*state.sprint+.065*pulling,
      -.056*hip-lean*1.3-.52*pulling-.32*state.sprint,'YXZ');
    const change=Math.pow(pulling,2);
    model.magazine.position.y=-change*.46;model.glove.position.set(.04*change,-change*.27,.16*change);
    model.flame.visible=kick>.58;
  }
  return {scene,camera,update};
}
