// Campus metres, +Z up. Heading is positive counter-clockwise from +X.
// The eye offset belongs to the camera, never to the collision grid.
export const spawns = [
  {id:'gate', name:'正门广场', en:'SOUTH PLAZA', zone:'下园', x:298, y:-49, z:.15625, yaw:Math.PI/2, pitch:.17},
  {id:'library', name:'图书馆镜池', en:'UNIVERSITY LIBRARY', zone:'下园', x:210, y:-5.8, z:.125, yaw:2.25, pitch:.13},
  {id:'tower', name:'钟楼步道', en:'BELL TOWER', zone:'下园', x:-184.32, y:-17.04, z:.1875, yaw:3.141, pitch:.16},
  {id:'sports', name:'大学体育馆', en:'SPORTS HALL', zone:'下园', x:-392.8, y:-11.8, z:.125, yaw:-1.554, pitch:.15},
  {id:'muse', name:'思廷书院 · 内庭', en:'MUSE COLLEGE', zone:'上园', x:-530.04959, y:866.44109, z:23.3125, yaw:2.498876, pitch:0.059},
  {id:'court', name:'厚含广场', en:'MINERVA COLLEGE', zone:'上园', x:-369.77, y:1079.91, z:28.84375, yaw:-1.511, pitch:.07},
  {id:'lake', name:'神仙湖栈道', en:'FAIRY LAKE', zone:'神仙湖 · 含规划区', x:-1155.58, y:831.54, z:8, yaw:-1.8385, pitch:-.035},
  {id:'diligentia', name:'学勤餐厅台阶', en:'DILIGENTIA · DINING', zone:'上园', x:-428.31984, y:853.01926, z:20.3125, yaw:-.40489, pitch:-.317},
  {id:'zlb', name:'教学楼 D · 校巴站', en:'TEACHING D · SHUTTLE', zone:'下园', x:121.1, y:-136.39, z:-2.03125, yaw:-2.4991, pitch:-.004},
  {id:'mirror', name:'镜池双峰', en:'TWIN PEAKS', zone:'下园', x:183.15, y:20.25, z:.1875, yaw:-2.687, pitch:.068},
  {id:'winter', name:'中央大道', en:'CENTRAL AVENUE', zone:'下园', x:211.1, y:-22.95, z:0, yaw:-.018, pitch:.063},
  {id:'teaching', name:'综合教学楼 A 座', en:'TEACHING COMPLEX A', zone:'下园', x:531.5, y:-120.25, z:-3.6875, yaw:Math.PI, pitch:.324},
  {id:'archway', name:'学勤书院 · 牌坊', en:'DILIGENTIA · PORTAL', zone:'上园', x:-469.11281, y:873.64618, z:20.3125, yaw:-.431, pitch:.10},
  {id:'stand', name:'体育馆 · 田径场看台', en:'ATHLETICS · GRANDSTAND', zone:'下园', x:-495.50000, y:-65.90000, z:-0.78125, yaw:0.342751, pitch:0.21887},
  {id:'rabbits', name:'思廷 · 门口双兔', en:'MUSE · RABBITS', zone:'上园', x:-536.38159, y:874.34540, z:23.402955, yaw:2.961466, pitch:-0.04815}
];

export async function loadNav() {
  const response = await fetch(new URL('./assets/walk.gz?v=1', import.meta.url));
  if (!response.ok) throw new Error('校园步道加载失败 · ' + response.status);
  let bytes = new Uint8Array(await response.arrayBuffer());
  // A proxy might already have decompressed the response.
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const header = new DataView(bytes.buffer);
  if (bytes.length < 24 || header.getUint32(0, true) !== 0x314b4c57) {
    throw new Error('未读到校园步道数据，请刷新后重试');
  }
  const x0 = header.getInt32(4,true), y0 = header.getInt32(8,true);
  const width = header.getUint32(12,true), height = header.getUint32(16,true);
  const scale = header.getUint32(20,true), count = width*height;
  if (count*2+24 !== bytes.length || scale === 0) throw new Error('校园步道数据不完整');
  const field = new Int16Array(count);
  for (let j = 0; j < count; j += width) {
    let z = 0;
    for (let i = j; i < j + width; ++i) {
      z = (z + bytes[24+i] + (bytes[24+count+i]<<8)) & 65535;
      field[i] = z;
    }
  }
  bytes = null;
  // A single walkable level at each sample. Reject walls, water and abrupt drops.
  const voidCell = -32768, limit = .47;
  function ground(x,y,zHint) {
    const u = (x-x0)*scale, v = (y-y0)*scale;
    const i = Math.round(u), j = Math.round(v);
    if (!(i>0 && i<width-1 && j>0 && j<height-1)) return null;
    const k = j*width+i, z = field[k];
    if (z===voidCell || (Number.isFinite(zHint) && Math.abs(z/32-zHint)>limit)) return null;
    const du=u-i, dv=v-j, a=du<0?-1:1, b=dv<0?-width:width;
    const xw=Math.abs(du), yw=Math.abs(dv);
    const east=field[k+a], north=field[k+b], corner=field[k+a+b];
    // Interpolate only reachable neighbours. Edges stay level beside voids.
    const ea=Math.abs(east-z)<=15?east:z, no=Math.abs(north-z)<=15?north:z;
    const co=Math.abs(corner-z)<=15?corner:(ea+no)/2;
    return ((z+(ea-z)*xw)*(1-yw)+(no+(co-no)*xw)*yw)/32;
  }
  function move(x,y,z,dx,dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return [x,y,z];
    const steps = Math.max(1,Math.ceil(Math.hypot(dx,dy)*scale*2.5));
    dx/=steps; dy/=steps;
    for(let n=0;n<steps;n++) {
      // Resolve each axis independently so diagonal motion slides along a wall.
      const h1=ground(x+dx,y,z);
      if(h1!==null) { x+=dx; z=h1; }
      const h2=ground(x,y+dy,z);
      if(h2!==null) { y+=dy; z=h2; }
    }
    return [x,y,z];
  }
  return {ground,move};
}
