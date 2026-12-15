const $=name=>document.getElementById(name);
const rad=Math.PI/180,angle=47.5*rad;
const num=i=>String(i+1).padStart(2,'0');
const path=(line,close=true)=>{
 let p=new Path2D();
 line.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));
 if(close)p.closePath();return p;
};
function pen(el){
 const dx=Math.round(el.clientWidth*2),dy=Math.round(el.clientHeight*2);
 if(el.width!==dx||el.height!==dy){el.width=dx;el.height=dy}
 const ctx=el.getContext('2d');ctx.setTransform(2,0,0,2,0,0);
 ctx.clearRect(0,0,dx/2,dy/2);
 return [ctx,dx/2,dy/2];
}
export async function createAtlas(spawns,go){
 const data=await (await fetch('assets/map.json?v=1')).json();
 // Estimate the skyline once at each walking position. Blend adjacent bearings
 // so the orbit climbs gently when a nearby block would hide the centre.
 function skyline(x,y){
   const step=Math.PI/36,angles=new Float32Array(72);
   for(const [rings,height] of [[data.footprints,y>445?39:29],[data.planned,88]]){
    for(const ring of rings)for(let j=0;j<ring.length;j++){
     const [ax,ay]=ring[j],[bx,by]=ring[(j+1)%ring.length];
     if(x<Math.min(ax,bx)-100||x>Math.max(ax,bx)+100||y<Math.min(ay,by)-100||y>Math.max(ay,by)+100)continue;
     const ex=bx-ax,ey=by-ay,dx=ax-x,dy=ay-y;
     for(let k=0;k<angles.length;k++){
      const u=-Math.cos(k*step),v=-Math.sin(k*step),den=u*ey-v*ex;
      if(Math.abs(den)<1e-6)continue;
      const f=(dx*v-dy*u)/den,d=(dx*ey-dy*ex)/den;
      if(f>=0&&f<=1&&d>0)angles[k]=Math.max(angles[k],Math.atan2(height,d));
     }
    }
   }
   const profile=angles.map((angle,i)=>{
    for(let j=-5;j<=5;j++)angle=Math.max(angle,angles[(i+j+72)%72]-.115*Math.max(0,Math.abs(j)-1));
    return angle;
   });
   return yaw=>{
    const k=(yaw/step%72+72)%72,i=Math.floor(k),f=k-i;
    return profile[i]*(1-f)+profile[(i+1)%72]*f;
   };
 }
 const roads=data.roads.map(([w,points])=>[w,path(points,false)]);
 const polygons=['fields','water','planned','footprints'].map((key,i)=>{
  const p=new Path2D();data[key].forEach(r=>p.addPath(path(r)));
  return [p,['#527566','#477f90','#857d72','#a6b3a4'][i]];
 });
 let active=0;
 function draw(ctx,scale){
   ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#799083';
   for(const [w,p] of roads){ctx.lineWidth=Math.max(.9/scale,w);ctx.stroke(p)}
   for(const [p,c] of polygons){ctx.fillStyle=c;ctx.fill(p)}
 }
 function label(i){
   $('where').textContent=spawns[i].name;$('zone').textContent=spawns[i].zone;
   $('serial').textContent=num(i);$('en').textContent=spawns[i].en;
 }
 $('stopCount').textContent=spawns.length;
 const pins=spawns.map((s,i)=>{
  const b=document.createElement('button'),pin=document.createElement('button');
  b.innerHTML='<img src="./assets/views/'+s.id+'.webp?v=1" alt=""><span><small>'+num(i)+'　'+s.zone+'</small>'+s.name+'</span><svg><use href="#arrow"/></svg>';
  b.onclick=pin.onclick=()=>go(i);
  pin.textContent=num(i);pin.title=s.name;pin.setAttribute('aria-label',s.name);
  $('stops').appendChild(b);$('pins').appendChild(pin);
  return {b,pin};
 });
 function point(ctx,a,r=1){
  ctx.save();ctx.scale(r,r);ctx.rotate(a);
  const l=ctx.createLinearGradient(0,-57,0,-4);l.addColorStop(0,'#f8bd6400');l.addColorStop(1,'#f8bd649a');
  ctx.fillStyle=l;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,60,-2.18,-.96);ctx.fill();
  ctx.fillStyle='#ffcb84';ctx.strokeStyle='#122e29';ctx.lineWidth=1.6;ctx.beginPath();
  ctx.moveTo(0,-10);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
 }
 function compass(heading){
   const [ctx,w,h]=pen($('heading'));
   const deg=heading/rad;
   ctx.textAlign='center';ctx.fillStyle='#fffef4';ctx.font='bold 11px system-ui';
   for(let i=Math.floor(deg/5)-14;i<=Math.ceil(deg/5)+14;i++){
    const x=w*.5+(i*5-deg)*w/120;
    if(i%9===0)ctx.fillText(['N','NE','E','SE','S','SW','W','NW'][(i/9%8+8)%8],x,12);
    ctx.fillRect(x,18,1,i%9===0?9:i%3===0?6:3);
   }
 }
 function radar(cam){
  const [ctx,w,h]=pen($('radar'));
  const heading=Math.PI/2-cam.yaw-angle;
  ctx.fillStyle='#192e2bec';ctx.fillRect(0,0,w,h);ctx.translate(w/2,h/2);ctx.save();
  ctx.rotate(-angle);ctx.scale(w/155,-w/155);ctx.translate(-cam.x,-cam.y);draw(ctx,w/155);ctx.restore();
  point(ctx,heading);if($('heading').clientWidth)compass(heading);
 }
 function bigMap(cam){
  const [ctx,w,h]=pen($('overview'));if(!w||!h)return;
  const scale=Math.min((w-65)/1850,(h-46)/1360);
  const u=x=>w/2+(x+372)*scale,v=y=>h/2-(y-480)*scale;
  ctx.fillStyle='#203a33';ctx.fillRect(0,0,w,h);
  ctx.save();ctx.translate(u(0),v(0));ctx.scale(scale,-scale);draw(ctx,scale);ctx.restore();
  ctx.fillStyle='#dce8d691';ctx.font='11px system-ui';ctx.textAlign='center';
  if(h>260)for(const [str,x,y] of [['下 园',130,235],['上 园',-175,1025],['神 仙 湖',-1180,1100]])ctx.fillText(str,u(x),Math.max(21,v(y)));
  ctx.save();ctx.translate(w-29,27);ctx.rotate(angle);ctx.fillText('N',0,-10);ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(4,8);ctx.lineTo(0,5);ctx.lineTo(-4,8);ctx.fill();ctx.restore();
  const used=[];
  spawns.forEach(({x,y},i)=>{
    let a=u(x),b=v(y);
    const size=pins[i].pin.offsetWidth+3;
    // Keep clustered destinations individually selectable, even on small displays.
    const cx=a,cy=b;
    const fits=(x,y)=>x>=size/2&&x<=w-size/2&&y>=size/2&&y<=h-size/2&&
      used.every(([px,py])=>Math.hypot(px-x,py-y)>=size);
    for(let j=0;j<420&&!fits(a,b);j++){
      const r=size*.34*Math.sqrt(j+1),phi=j*2.399963;
      a=cx+r*Math.cos(phi);b=cy+r*Math.sin(phi);
    }
    a=Math.min(w-size/2,Math.max(size/2,a));b=Math.min(h-size/2,Math.max(size/2,b));
    if(Math.hypot(cx-a,cy-b)>size*.54){
      ctx.strokeStyle='#efdfbd99';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(a,b);ctx.stroke();
      ctx.fillStyle='#f9e9cb';ctx.beginPath();ctx.arc(cx,cy,2,0,Math.PI*2);ctx.fill();
    }
    used.push([a,b]);const {pin}=pins[i];pin.style.left=a+'px';pin.style.top=b+'px';
  });
  ctx.translate(u(cam.x),v(cam.y));point(ctx,Math.PI/2-cam.yaw,1.15);
 }
 function set(i){
  active=i;label(i);
  pins.forEach(({b,pin},j)=>{for(const el of [b,pin])el.classList.toggle('chosen',active===j)});
 }
 let nearest=-1;
 function update(cam){
  radar(cam);
  let best=Infinity,n=active;
  spawns.forEach((s,i)=>{
   const d=Math.hypot(s.x-cam.x,s.y-cam.y);if(d<best){best=d;n=i}
  });
  if(n!==nearest){nearest=n;label(n)}
 }
 return {bigMap,set,update,skyline};
}
