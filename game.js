import {loadNav,spawns} from './nav.js?v=1';
import {createWorld} from './world.js?v=1';
import {createAtlas} from './atlas.js?v=1';
const $=id=>document.getElementById(id),canvas=$('world'),places=$('places'),help=$('helpDialog');
const keys=new Set(),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const cam={x:0,y:0,z:0,yaw:0,pitch:0};
const fingers=new Map();
let orbit=null;
let world,nav,atlas,active=0,light=0,groundZ=0,ready=false,busy=false,redraw=true;
let walking=0,drag,stick,stickX=0,stickY=0,toastTimer,loadTimer,adapt=1,travel=0;
const noMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const exitLock=()=>{if(document.pointerLockElement===canvas)document.exitPointerLock()};
function toast(text,delay=2200){
 clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;
 toastTimer=setTimeout(()=>$('toast').hidden=true,delay);
}
function progress(f){
 const v=Math.round(f*100);$('pct').textContent=v+'%';document.querySelector('.meter b').style.width=v+'%';
}
function fail(e){
 ready=false;busy=false;clearTimeout(loadTimer);
 console.error(e);$('loading').hidden=false;$('loading').style.opacity=1;
 $('loadname').textContent='加载未完成';$('pct').textContent='';
 $('status').textContent=location.protocol==='file:'?'请从游戏网页链接进入，或使用本地 HTTP 服务打开。':
 /WebGL|硬件/.test(e.message)?e.message:'请检查网络连接，使用支持 WebGL 2 的新版浏览器重试。';
 $('retry').hidden=false;
}
$('retry').onclick=()=>location.reload();
function stop(){
 keys.clear();fingers.clear();drag=stick=undefined;stickX=stickY=0;
 $('joystick').firstElementChild.style.transform='none';
}
function orbitAtFeet(){
 return {yaw:cam.yaw,tilt:1.09,radius:133,skyline:atlas.skyline(cam.x,cam.y)};
}
function view(){
 if(!orbit)return cam;
 const {yaw,tilt,radius,skyline}=orbit;
 const pitch=-Math.min(1.565,Math.max(tilt,skyline(yaw)));
 // Keep the lens above the roofs. For tighter views narrow the field of
 // view instead of descending through the buildings around the player.
 const distance=Math.max(radius,108/-Math.sin(pitch)),offset=distance*Math.cos(pitch);
 return {x:cam.x-offset*Math.cos(yaw),y:cam.y-offset*Math.sin(yaw),z:cam.z-distance*Math.sin(pitch),
  yaw,pitch,anchor:[cam.x,cam.y,cam.z],lens:radius/distance};
}
const bearing=()=>orbit?{x:cam.x,y:cam.y,yaw:orbit.yaw}:cam;
function toggleBird(){
 if(!ready||busy)return;
 stop();exitLock();orbit=orbit?null:orbitAtFeet();redraw=true;
 document.body.classList.toggle('aerial',!!orbit);
 $('orbitTools').hidden=$('here').hidden=!orbit;
 const btn=$('bird'),name=orbit?'步行':'鸟瞰';
 btn.querySelector('span').textContent=name;btn.title=name+' B';
 btn.querySelector('use').setAttribute('href',orbit?'#walk-icon':'#aerial-icon');
 btn.setAttribute('aria-pressed',String(!!orbit));btn.setAttribute('aria-label','切换至'+name);
 if(orbit)toast('拖动旋转 · 滚轮或双指缩放',1800);
 else $('toast').hidden=true;
 canvas.focus({preventScroll:true});
}
function zoom(factor){
 if(!orbit)return;
 orbit.radius=clamp(orbit.radius*factor,29,275);redraw=true;
}
function reset(){
 stop();walking=travel=0;Object.assign(cam,spawns[active]);
 groundZ=nav.ground(cam.x,cam.y,cam.z)??cam.z;
 cam.z=groundZ+1.68;if(orbit)orbit=orbitAtFeet();
 redraw=true;atlas.set(active);atlas.update(bearing());
}
async function visit(i,first=false){
 if(busy||!world||!spawns[i])return;
 busy=true;active=i;stop();exitLock();places.close();help.close();
 const s=spawns[i];clearTimeout(loadTimer);
 $('loadname').textContent=s.name;$('status').textContent='正在载入周边建筑与道路';
 if(!first){progress(.05);$('loading').hidden=false;$('loading').style.opacity=1}
 try{
  await world.enter(s.x,s.y,p=>progress(.24+.72*p));
  reset();world.frame(view(),performance.now()/1000);
  const err=world.check();if(err)throw Error('WebGL 绘制失败 · '+err);
  history.replaceState(null,'','#'+s.id);progress(1);
  $('status').textContent='场景已就绪';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    $('loading').style.opacity=0;ready=true;busy=false;canvas.focus({preventScroll:true});
    loadTimer=setTimeout(()=>{
      $('loading').hidden=true;
    },405);
  }));
 }catch(e){fail(e)}
}
function toggle(d){
 if(!ready||busy)return;
 stop();exitLock();
 if(d.open){d.close();return}
 places.close();help.close();d.showModal();
 if(d===places)atlas.bigMap(bearing());
}
function timeOfDay(){
 light=(light+1)%3;world.setLight(light);redraw=true;
 $('light').querySelector('use').setAttribute('href','#'+['sun','evening','moon'][light]);
 const t=['白天','黄昏','夜晚'][light];$('light').querySelector('span').textContent=t;
 $('light').setAttribute('aria-label','当前'+t+'，点击切换');toast(t,1100);
}
async function screen(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{toast('可在浏览器菜单中切换全屏')}
}
function clean(){
 const on=document.body.classList.toggle('clean');
 if(on){toast('按 H 或轻触画面恢复界面',1800)}
}
$('mapBtn').onclick=$('mini').onclick=()=>toggle(places);
$('bird').onclick=toggleBird;
$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);
$('guide').onclick=()=>toggle(help);$('home').onclick=()=>{if(ready)reset()};
$('light').onclick=timeOfDay;$('fullscreen').onclick=screen;
for(const d of [help,places]){
 d.querySelector('.dismiss').onclick=()=>d.close();
 d.addEventListener('click',e=>{
  const b=d.getBoundingClientRect();
  if(e.target===d&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))d.close();
 });
 d.onclose=()=>{redraw=true;canvas.focus({preventScroll:true})};
}
window.addEventListener('keydown',e=>{
 if(!ready||busy||e.ctrlKey||e.metaKey||e.altKey)return;
 const k=e.code;
 if(k==='KeyM'&&!e.repeat){toggle(places);return}
 if(places.open||help.open)return;
 if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(k)){
  keys.add(k);e.preventDefault();return;
 }
 if(e.repeat)return;
 if(/^Digit[1-9]$/.test(k))visit(+k.at(-1)-1);
 else if(k==='KeyB')toggleBird();
 else if(k==='KeyR'){reset();toast('已回到'+spawns[active].name)}
 else if(k==='KeyT')timeOfDay();
 else if(k==='KeyH')clean();
 else if(k==='KeyF')screen();
 else if(k==='Escape'&&document.body.classList.contains('clean'))clean();
 else if(k==='Escape'&&orbit)toggleBird();
 else if(k==='Slash')toggle(help);
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',stop);
document.addEventListener('visibilitychange',()=>{stop();redraw=true});
function look(dx,dy,sensitivity){
 cam.yaw-=dx*sensitivity;cam.pitch=clamp(cam.pitch-dy*sensitivity,-1.43,1.43);redraw=true;
}
canvas.onpointerdown=e=>{
 if(document.pointerLockElement||busy||!ready||drag)return;
 if(orbit){
  if(fingers.size===2)return;
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,n:0});
  if(fingers.size===2)for(const p of fingers.values())p.n=6;
  return;
 }
 canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,n:0};
};
canvas.onpointermove=e=>{
 if(orbit){
  const p=fingers.get(e.pointerId);if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(fingers.size===2){
   const [a,b]=fingers.values(),q=p===a?b:a;
   zoom(Math.max(8,Math.hypot(q.x-p.x,q.y-p.y))/Math.max(8,Math.hypot(q.x-e.clientX,q.y-e.clientY)));
  }else{
   orbit.yaw+=dx*.0055;orbit.tilt=clamp(orbit.tilt+dy*.004,.86,1.565);redraw=true;
  }
  p.x=e.clientX;p.y=e.clientY;p.n+=Math.abs(dx)+Math.abs(dy);return;
 }
 if(!drag||drag.id!==e.pointerId||document.pointerLockElement)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.n+=Math.abs(dx)+Math.abs(dy);
 look(dx,dy,e.pointerType==='mouse' ? .0039 : .0051);drag.x=e.clientX;drag.y=e.clientY;
};
canvas.onpointerup=e=>{
 if(orbit){
  if(fingers.get(e.pointerId)?.n<6&&document.body.classList.contains('clean'))clean();
  fingers.delete(e.pointerId);return;
 }
 if(!drag||drag.id!==e.pointerId)return;
 if(drag.n<6&&document.body.classList.contains('clean'))clean();drag=null;
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{
 fingers.delete(e.pointerId);if(drag?.id===e.pointerId)drag=null;
};
canvas.addEventListener('wheel',e=>{
 if(!orbit||!ready||busy)return;
 e.preventDefault();
 const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
 zoom(Math.exp(clamp(pixels*.00145,-.48,.48)));
},{passive:false});
canvas.ondblclick=async e=>{
 if(orbit||matchMedia('(pointer: coarse)').matches)return;
 try{await canvas.requestPointerLock()}catch{toast('按住鼠标拖动即可环视')}
};
document.addEventListener('pointerlockchange',()=>{drag=null;if(orbit)exitLock();else if(document.pointerLockElement)toast('按 Esc 释放鼠标')});
document.addEventListener('mousemove',e=>{if(!orbit&&document.pointerLockElement===canvas)look(e.movementX,e.movementY,.0022)});
const joy=$('joystick');
function joystick(e){
 if(stick!==e.pointerId)return;
 const b=joy.getBoundingClientRect(),x=(e.clientX-b.x-b.width/2)/(.34*b.width),y=(e.clientY-b.y-b.height/2)/(.34*b.height);
 const n=Math.max(1,Math.hypot(x,y));stickX=x/n;stickY=-y/n;
 joy.firstElementChild.style.transform='translate('+stickX*b.width*.29+'px,'+-stickY*b.height*.29+'px)';
}
joy.onpointerdown=e=>{stick=e.pointerId;joy.setPointerCapture(stick);joystick(e)};
joy.onpointermove=joystick;joy.onlostpointercapture=()=>{stick=null;stickX=stickY=0;joy.firstElementChild.style.transform='none'};
window.addEventListener('resize',()=>{redraw=true;if(places.open)atlas.bigMap(bearing())});
function requestedStop(){
 const i=spawns.findIndex(s=>s.id===location.hash.slice(1));
 return i<0?spawns.findIndex(s=>s.id==='muse'):i;
}
window.addEventListener('hashchange',()=>{if(ready)visit(requestedStop())});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(Error('WebGL 暂时不可用，请关闭其他占用显存的页面再重试。'))});
const pressed=(a,b)=>Number(keys.has(a)||keys.has(b));
let last=0,lastDraw=0,lastHud=0,slow=0;
function tick(now){
 requestAnimationFrame(tick);
 const dt=Math.min(.085,(now-last)/1000);last=now;
 if(!ready||busy||document.hidden||places.open||help.open)return;
 const f=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')+stickY;
 const r=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')+stickX;
 const len=Math.hypot(f,r);
 if(orbit){
  if(r){orbit.yaw-=r*dt*1.45;redraw=true}
  if(f)zoom(Math.exp(-f*dt*1.26));
 }else if(len>.065){
  const dist=dt*(pressed('ShiftLeft','ShiftRight')?6.15:stick!=null?3.45:2.72)/Math.max(1,len);
  const a=Math.cos(cam.yaw),b=Math.sin(cam.yaw);
  const [x,y,z]=nav.move(cam.x,cam.y,groundZ,(a*f+b*r)*dist,(b*f-a*r)*dist);
  if(world.ready(x,y)){
   const m=Math.hypot(x-cam.x,y-cam.y);
   walking+=m;travel+=m;cam.x=x;cam.y=y;groundZ=z;redraw=true;
   if(travel>4)$('tips').style.opacity='.25';
  }else if($('toast').hidden){toast('正在载入前方道路…',1600);world.preload(x,y)}
 }
 const eye=groundZ+1.68+(len>.065&&!noMotion ? .023*Math.sin(walking*4.05) : 0);
 if(!orbit&&Math.abs(cam.z-eye)>.001){cam.z+=(eye-cam.z)*(1-Math.exp(-dt*17));redraw=true}
 if(!redraw&&!world.dirty&&(orbit||noMotion||now-lastDraw<110||!(cam.x< -915||cam.x>20&&cam.x<254)))return;
 if(now-lastDraw<14)return;
 if(len>.065||drag||fingers.size||document.pointerLockElement){
   if(now-lastDraw>46&&now-lastDraw<320)slow++;else slow=Math.max(0,slow-1);
   if(slow>11&&adapt>.64){adapt*=.84;world.setDetail(adapt);slow=0}
 }
 world.frame(view(),now/1000);lastDraw=now;
 if(now-lastHud>47||!len){atlas.update(bearing());lastHud=now}
 redraw=false;
}
async function boot(){
 const i=requestedStop();
 $('loadname').textContent=spawns[i].name;
 if(typeof DecompressionStream==='undefined')throw Error('请使用支持 WebGL 2 与流式解压的新版浏览器。');
 progress(.08);
 [world,nav,atlas]=await Promise.all([createWorld(canvas),loadNav(),createAtlas(spawns,visit)]);
 progress(.24);await visit(i,true);requestAnimationFrame(tick);
}
boot().catch(fail);
