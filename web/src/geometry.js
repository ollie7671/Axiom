// Batch rigid pieces into a single vertex buffer per articulated part.
// All sizes are in metres. Meshes and textures are built on this device.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const solid=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
export const unlit=new T.MeshBasicMaterial({vertexColors:true});
const cube=new T.BoxGeometry(1,1,1).toNonIndexed();
const mat=new T.Matrix4(),rot=new T.Euler(),quat=new T.Quaternion(),pos=new T.Vector3(),scale=new T.Vector3();
const v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3(),n=new T.Vector3(),temp=new T.Vector3(),paint=new T.Color();
export function seeded(seed=1234){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
export class Batch{
  constructor(){this.p=[];this.c=[];this.n=[]}
  face(a,b,c,color,flip=false){
    if(flip)[a,b]=[b,a];
    n.subVectors(b,a).cross(temp.subVectors(c,a)).normalize();
    paint.set(color);
    this.p.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
    for(let i=0;i<3;i++){
      this.n.push(n.x,n.y,n.z);
      this.c.push(paint.r,paint.g,paint.b);
    }
  }
  shape(g,color,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,rotation=null){
    pos.set(x,y,z);scale.set(sx,sy,sz);
    mat.compose(pos,rotation||quat.setFromEuler(rot.set(rx,ry,rz,'YXZ')),scale);
    const a=g.attributes.position;
    const idx=g.index?.array,count=idx?idx.length:a.count;
    for(let i=0;i<count;i+=3){
      v0.fromBufferAttribute(a,idx?idx[i]:i).applyMatrix4(mat);
      v1.fromBufferAttribute(a,idx?idx[i+1]:i+1).applyMatrix4(mat);
      v2.fromBufferAttribute(a,idx?idx[i+2]:i+2).applyMatrix4(mat);
      this.face(v0,v1,v2,color);
    }
    return this;
  }
  box(x,y,z,w,h,d,c,rx=0,ry=0,rz=0,r=0){
    if(r>0)return this.shape(new RoundedBoxGeometry(w,h,d,1,r),c,x,y,z,rx,ry,rz);
    return this.shape(cube,c,x,y,z,rx,ry,rz,w,h,d);
  }
  bevel(x,y,z,w,h,d,c,r=.03,rx=0,ry=0,rz=0){return this.box(x,y,z,w,h,d,c,rx,ry,rz,r)}
  cyl(x,y,z,rt,rb,h,c,num=10,rx=0,rz=0){return this.shape(new T.CylinderGeometry(rt,rb,h,num),c,x,y,z,rx,0,rz)}
  beam(start,end,w,d,c){
    const a=new T.Vector3(...start),b=new T.Vector3(...end);
    const len=a.distanceTo(b);
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());
    a.lerp(b,.5);
    return this.shape(cube,c,a.x,a.y,a.z,0,0,0,w,len,d,q);
  }
  mesh(material=solid){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    geo.computeBoundingSphere();
    return new T.Mesh(geo,material);
  }
}
export function texture(w,h,draw){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}
export function stamp(w,h,image,x,y,z,rotation=0,flat=false){
  const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:image,transparent:true,depthWrite:false}));
  face.position.set(x,y,z);face.rotation.y=rotation;
  if(flat)face.rotation.set(-Math.PI/2,0,rotation);
  return face;
}
export function discTexture(color='#080c1c'){
  return texture(128,128,ctx=>{
    let g=ctx.createRadialGradient(64,64,6,64,64,64);
    g.addColorStop(0,color+'a0');g.addColorStop(.6,color+'50');g.addColorStop(1,color+'00');
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  });
}
