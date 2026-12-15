import {vertex,fragment,depthVertex,depthFragment,skyVertex,skyFrag} from './shaders.js?v=1';

const {sin,cos,hypot,max,min,abs}=Math;
const unit=a=>{const l=hypot(...a);return a.map(t=>t/l)};
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const boxDistance=(b,x,y)=>hypot(max(0,b[0]-x,x-b[3]),max(0,b[1]-y,y-b[4]));
const root='assets/geo/';
const rects={
 gate:[205,-490,387,445],west:[-650,-490,-48,445],library:[-48,-490,205,445],
 east:[387,-490,900,445],upper:[-785,445,380,1630],lake:[-1900,445,-785,1630],middle:[-1900,-490,-650,445]
};
const small=matchMedia('(pointer: coarse)').matches;
async function get(url){
 const res=await fetch(url+'?v=1');
 if(!res.ok)throw Error(url+' · HTTP '+res.status);
 return res;
}
async function unpack(meta){
 const raw=await (await get(root+meta.file)).arrayBuffer();
 if(new DataView(raw).getUint16(0)!==0x1f8b)return raw;
 const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).arrayBuffer();
}
function program(gl,vs,fs){
 const p=gl.createProgram();
 for(const [stage,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
  const s=gl.createShader(stage);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(p,s);gl.deleteShader(s);
 }
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 gl.useProgram(p);
 const o={p};
 for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
  const name=gl.getActiveUniform(p,i).name;o[name]=gl.getUniformLocation(p,name);
 }
 for(const [i,n] of ['skyDay','skyDusk','surfaces','lightField','shadowMap','mirrorImage'].entries())
   if(o[n]!=null)gl.uniform1i(o[n],i);
 return o;
}
async function textures(gl){
 const ids=['sky','sunset','concrete','paving','grass','asphalt','bark','brick','../light'];
 const ims=await Promise.all(ids.map(async k=>{
  const r=await get('assets/tex/'+k+'.webp');
  return createImageBitmap(await r.blob(),{colorSpaceConversion:'none'});
 }));
 const arr=gl.TEXTURE_2D_ARRAY,flat=gl.TEXTURE_2D;
 for(let i=0;i<4;i++){
  const t=i===2?arr:flat;
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(t,gl.createTexture());
  gl.texParameteri(t,gl.TEXTURE_WRAP_T,i===2?gl.REPEAT:gl.CLAMP_TO_EDGE);
  gl.texParameteri(t,gl.TEXTURE_WRAP_S,i===3?gl.CLAMP_TO_EDGE:gl.REPEAT);
  if(t===flat)gl.texImage2D(t,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ims[i===3?8:i]);
  else {
   gl.texStorage3D(arr,10,gl.RGBA8,512,512,6);
   for(let j=0;j<6;j++)gl.texSubImage3D(arr,0,0,0,j,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,ims[2+j]);
  }
  gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(t);
 }
 ims.forEach(im=>im.close());
}
function target(gl,size,isShadow){
 const tex=gl.createTexture(),fb=gl.createFramebuffer(),t=gl.TEXTURE_2D,f=gl.FRAMEBUFFER;
 gl.activeTexture(gl.TEXTURE0+(isShadow?4:5));
 gl.bindFramebuffer(f,fb);gl.bindTexture(t,tex);
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(t,k,gl.CLAMP_TO_EDGE);
 for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,k,gl.LINEAR);
 if(isShadow){
  gl.texStorage2D(t,1,gl.DEPTH_COMPONENT24,size,size);
  gl.texParameteri(t,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(t,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  gl.framebufferTexture2D(f,gl.DEPTH_ATTACHMENT,t,tex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
 }else{
  gl.texStorage2D(t,1,gl.RGBA8,size,size);
  gl.framebufferTexture2D(f,gl.COLOR_ATTACHMENT0,t,tex,0);
  const db=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,db);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,size,size);
  gl.framebufferRenderbuffer(f,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,db);
 }
 if(gl.checkFramebufferStatus(f)!==gl.FRAMEBUFFER_COMPLETE)throw Error('无法创建光照缓冲');
 gl.bindFramebuffer(f,null);return {tex,fb,size};
}
function drawUnit(gl,buf,a,bytes){
 const va=gl.createVertexArray();gl.bindVertexArray(va);
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 const attr=(id,k,type,norm,stride,ofs,div=0)=>{
   gl.vertexAttribPointer(id,k,type,norm,stride,ofs);
   gl.enableVertexAttribArray(id);if(div)gl.vertexAttribDivisor(id,div);
 };
 attr(0,3,gl.SHORT,false,12,a.offset);attr(1,4,gl.UNSIGNED_BYTE,false,12,a.offset+6);
 attr(2,2,gl.BYTE,true,12,a.offset+10);
 const inst=new Float32Array(bytes.slice(a.instanceOffset,a.instanceOffset+a.instances*20));
 const active=new Float32Array(inst.length),ib=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferData(gl.ARRAY_BUFFER,inst,gl.DYNAMIC_DRAW);
 attr(3,3,gl.FLOAT,false,20,0,1);attr(4,2,gl.FLOAT,false,20,12,1);
 gl.bindVertexArray(null);
 const b=a.bounds,pc=[(b[0]+b[3])*.5,(b[1]+b[4])*.5,(b[2]+b[5])*.5];
 const radius=hypot(b[3]-b[0],b[4]-b[1],b[5]-b[2])*.5;
 const plants=a.kind==='plant',repeat=plants||a.kind==='facade';
 const maxRange=min(a.far,plants?(small?265:410):660);
 const u={...a,pc,radius,va,ib,visible:0,dist:0};
 u.update=(x,y,aerial)=>{
  const dist=u.dist=boxDistance(b,x,y);
  const heightSq=aerial&&plants?40*40:0;
  u.visible=0;
  if(dist>maxRange||!repeat&&dist<a.near)return;
  if(!repeat){u.visible=a.instances;return}
  let end=0;
  for(let j=0;j<inst.length;j+=5){
   const dx=inst[j]-x,dy=inst[j+1]-y,dd=dx*dx+dy*dy+heightSq;
   if(dd>=maxRange*maxRange||dd<a.near*a.near)continue;
   active[end++]=inst[j];active[end++]=inst[j+1];active[end++]=inst[j+2];active[end++]=inst[j+3];active[end++]=inst[j+4];
  }
  if(end){
    gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferSubData(gl.ARRAY_BUFFER,0,active,0,end);
    u.visible=end/5;
  }
 };
 return u;
}

export async function createWorld(canvas){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:!small,depth:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
 if(!gl)throw Error('需使用支持 WebGL 2 并开启硬件加速的浏览器');
 const main=program(gl,vertex,fragment),sky=program(gl,skyVertex,skyFrag),depth=program(gl,depthVertex,depthFragment);
 const shadow=target(gl,small?1536:3072,true),mirror=target(gl,small?384:672,false);
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 const [index]=await Promise.all([get(root+'index.json').then(r=>r.json()),textures(gl)]);
 const store=new Map(),pending=new Map();
 let center=null,lastShadow=null,dirty=true,lastMirror=0,items=[],lighting=0,detail=1,loading=0;
 const packs=index.packs;
 function distTo(q,x,y){
  if(q.base)return 0;
  if(/fir|muse-tree/.test(q.file))return boxDistance(q.bounds,x,y);
  const b=rects[q.zone];
  if(!b)return boxDistance(q.bounds,x,y);
  return hypot(max(0,b[0]-x,x-b[2]),max(0,b[1]-y,y-b[3]));
 }
 function load(q){
  if(store.has(q))return Promise.resolve();
  if(pending.has(q))return pending.get(q);
  const task=(async()=>{
   let raw;
   for(let i=0;i<2;i++){try{raw=await unpack(q);break}catch(err){if(i)throw err}}
   const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,raw,gl.STATIC_DRAW);
   const parts=q.draws.map(a=>drawUnit(gl,buf,a,raw));
   store.set(q,{buf,parts});dirty=true;
  })().finally(()=>pending.delete(q));
  pending.set(q,task);return task;
 }
 function retire(q){
  const p=store.get(q);
  p.parts.forEach(a=>{gl.deleteVertexArray(a.va);gl.deleteBuffer(a.ib)});
  gl.deleteBuffer(p.buf);store.delete(q);dirty=true;
 }
 let current=[0,0],background=false,aerial=false;
 async function warmup(){
  if(background||loading)return;
  background=true;
  try{
   while(!loading){
    const [x,y]=current;
    const range=aerial?(small?335:445):(small?220:354);
    const next=packs.filter(q=>!store.has(q)&&distTo(q,x,y)<range)
      .sort((a,b)=>distTo(a,x,y)-distTo(b,x,y))[0];
    if(!next)break;
    await load(next);
   }
  }catch(e){console.warn('远处场景加载稍后重试',e.message)}
  finally{background=false}
 }
 async function enter(x,y,onprogress){
  loading++;current=[x,y];
  try{
   for(const q of store.keys())if(distTo(q,x,y)>465)retire(q);
   const wanted=packs.filter(q=>distTo(q,x,y)<88||q.base);
   let count=0;
   const total=wanted.reduce((n,q)=>n+q.bytes,0);
   await Promise.all(wanted.map(async q=>{await load(q);count+=q.bytes;onprogress(count/total)}));
   dirty=true;lastMirror=0;
  }finally{loading--}
  warmup();
 }
 const modes=[[[-.37,-.622,.69],0,0],[[-.925,.18,.337],.90,.04],[[-.4,-.69,.60],.44,.96]];
 let axes;
 function uniforms(o,eye,forward,right,up,frame,t,refl,wZ,water){
  const [sun,warm,night]=modes[lighting];gl.useProgram(o.p);
  for(const [k,v] of Object.entries({eye,forwardDir:forward,rightDir:right,upDir:up,sun:unit(sun),pivot:lastShadow,lightX:axes[0],lightY:axes[1]}))
    if(o[k]!=null)gl.uniform3fv(o[k],v);
  if(o.frame!=null)gl.uniform2fv(o.frame,frame);
  if(o.screen!=null)gl.uniform2f(o.screen,canvas.width,canvas.height);
  for(const [k,v] of Object.entries({warm,night,waterZ:wZ,time:t,halfSpan:aerial?(small?146:198):(small?74:103)}))
    if(o[k]!=null)gl.uniform1f(o[k],v);
  if(o.aerial!=null)gl.uniform1i(o.aerial,aerial?1:0);
  if(o.reflected!=null)gl.uniform1i(o.reflected,refl?1:0);
  if(o.hasMirror!=null)gl.uniform1i(o.hasMirror,water?1:0);
 }
 function frame(cam,t){
  const {x,y,z,yaw,pitch}=cam;
  const eye=[x,y,z],forward=[cos(pitch)*cos(yaw),cos(pitch)*sin(yaw),sin(pitch)],
   right=[sin(yaw),-cos(yaw),0],up=cross(right,forward);
  // Streaming, shadows and LOD stay centred on the walker during a turn.
  const anchor=cam.anchor||eye,[cx,cy]=anchor;
  if(aerial!==!!cam.anchor){aerial=!!cam.anchor;dirty=true;lastMirror=0}
  const W=canvas.clientWidth,H=canvas.clientHeight;
  const k=min(devicePixelRatio,Math.sqrt((small?1100000:2200000)/(W*H)))*detail;
  const w=max(2,Math.round(W*k)),h=max(2,Math.round(H*k));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const vf=aerial?min(.59,.72*h/w)*cam.lens:min(.965,max(.556,.895*h/w)),fr=[vf*w/h,vf];
  if(dirty||!center||hypot(center[0]-cx,center[1]-cy)>3){
    center=current=[cx,cy];items=[];
    for(const [q,s] of store){
     if(distTo(q,cx,cy)>(small?390:520)){retire(q);continue}
     for(const a of s.parts){a.update(cx,cy,aerial);if(a.visible)items.push(a)}
    }
    items.sort((a,b)=>a.dist-b.dist);warmup();
  }
  const water=!aerial&&((x< -915&&y>390&&y<1170)||(x>20&&x<254&&y>-69&&y<179));
  const wz=x< -915?6.14:.204;
  function paint(o,refl=false){
    const shadowPass=o===depth;
    uniforms(o,eye,forward,right,up,fr,t,refl,wz,water&&!refl);
    for(const a of items){
     if(shadowPass&&a.dist>(aerial?322:192))continue;
     if(!shadowPass){
      const dx=a.pc[0]-x,dy=a.pc[1]-y,dz=(refl?2*wz-a.pc[2]:a.pc[2])-z;
      const d=dx*forward[0]+dy*forward[1]+dz*forward[2],r=a.radius;
      if(d<-r||abs(dx*right[0]+dy*right[1])>d*fr[0]+r*hypot(1,fr[0])||
       abs(dx*up[0]+dy*up[1]+dz*up[2])>d*fr[1]+r*hypot(1,fr[1]))continue;
     }
     gl.uniform4f(o.basis,a.origin[0],a.origin[1],a.origin[2],a.scale);
     gl.bindVertexArray(a.va);gl.drawArraysInstanced(gl.TRIANGLES,0,a.count,a.visible);
    }
    gl.bindVertexArray(null);
    if(!shadowPass){
     uniforms(sky,eye,forward,right,up,fr,t,refl,wz,false);
     gl.drawArrays(gl.TRIANGLES,0,3);
    }
  }
  if(dirty||!lastShadow||hypot(lastShadow[0]-cx,lastShadow[1]-cy)>17){
    const sun=unit(modes[lighting][0]),L=unit(cross(sun,[0,0,1]));
    axes=[L,cross(L,sun)];lastShadow=anchor;
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);gl.viewport(0,0,shadow.size,shadow.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);paint(depth);lastMirror=0;
  }
  if(water&&(!lastMirror||t-lastMirror.t>.082||abs(cam.yaw-lastMirror.yaw)>.026||abs(cam.pitch-lastMirror.pitch)>.026)){
    gl.bindFramebuffer(gl.FRAMEBUFFER,mirror.fb);gl.viewport(0,0,mirror.size,mirror.size);
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,null);
    gl.clear(gl.DEPTH_BUFFER_BIT);paint(main,true);
    gl.bindTexture(gl.TEXTURE_2D,mirror.tex);lastMirror={t,yaw,pitch};
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
  gl.clear(gl.DEPTH_BUFFER_BIT);paint(main);dirty=false;
 }
 return {enter,frame,check:()=>gl.getError(),preload(x,y){current=[x,y];warmup()},setLight(i){lighting=i;dirty=true},setDetail(d){detail=d},
   ready:(x,y)=>packs.every(q=>distTo(q,x,y)>9||store.has(q)),
   get dirty(){return dirty}};
}
