// All distances are in metres. The campus uses a right-handed, Z-up local frame.
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
uniform vec3 eye, rightDir, upDir, forwardDir, sun, pivot, lightX, lightY;
uniform float halfSpan, time, waterZ, night, warm;
uniform vec2 frame;
uniform bool reflected,aerial;
vec3 shadowPos(vec3 p){
  vec3 q=p-pivot;
  return vec3(dot(q,lightX)/halfSpan,dot(q,lightY)/halfSpan,-dot(q,sun)/310.);
}
`;
const geo=head+`
layout(location=0) in vec3 xyz;
layout(location=1) in vec4 rgba;
layout(location=2) in vec2 octNormal;
layout(location=3) in vec3 offset;
layout(location=4) in vec2 instance;
uniform vec4 basis;
vec3 world(mat2 rot){
  vec3 p=(basis.xyz+basis.w*xyz)*instance.y;
  return vec3(rot*p.xy,p.z)+offset;
}
mat2 rotation(){float a=instance.x;return mat2(cos(a),sin(a),-sin(a),cos(a));}
`;
export const depthVertex=geo+`
void main(){
  vec3 p=shadowPos(world(rotation()));
  gl_Position=rgba.a==5.?vec4(2.,2.,2.,1.):vec4(p,1.);
}`;
export const depthFragment=head+`void main(){}`;
export const vertex=geo+`
out vec3 p,n,color;
flat out int kind;
void main(){
  mat2 rot=rotation();p=world(rot);kind=int(rgba.w);color=rgba.rgb/255.;
  vec3 N=vec3(octNormal,1.-abs(octNormal.x)-abs(octNormal.y));
  N.xy+=mix(vec2(1.),vec2(-1.),step(vec2(0),N.xy))*max(0.,-N.z);
  n=normalize(vec3(rot*N.xy,N.z));
  vec3 q=p-eye;
  if(reflected)q.z=2.*waterZ-p.z-eye.z;
  float d=dot(q,forwardDir);
  // A higher near plane preserves pavement and roof depth precision from above.
  float clipZ=aerial?d*1.004608-4.009216:d*1.00023-.200023;
  gl_Position=vec4(vec2(dot(q,rightDir),dot(q,upDir))/frame,clipZ,d);
}`;
const sky=head+`
uniform sampler2D skyDay,skyDusk;
vec3 atmosphere(vec3 r,float lod){
  float u=(atan(r.y,r.x)-atan(sun.y,sun.x))*.159154943+mix(.59473,.59961,warm);
  vec2 uv=vec2(u,acos(clamp(r.z,.008,1.))*.31830989);
  vec3 day=textureLod(skyDay,uv,lod).rgb;
  vec3 dusk=textureLod(skyDusk,uv,lod).rgb;
  vec3 c=mix(day*vec3(.91,.99,1.04),dusk+.06*day,warm);
  c=mix(c,(.24+.89*day)*vec3(.18,.29,.51)+vec3(.10,.055,.024)*exp(-3.8*abs(r.z)),night);
  float t=max(dot(r,sun),0.);
  c+=vec3(1.,.81,.55)*(.20*pow(t,26.)+.34*pow(t,660.)+smoothstep(.99989,.99996,t))*(1.-night);
  return mix(mix(vec3(.74,.80,.84),vec3(.19,.27,.42),night),c,smoothstep(-.12,.065,r.z));
}
vec3 film(vec3 c){
  c=max(vec3(0.),c-.003);
  return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.46));
}
`;
export const skyVertex=head+`
out vec2 xy;
void main(){
 xy=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(xy,1.,1.);
}`;
export const skyFrag=sky+`
in vec2 xy;
out vec4 pixel;
void main(){
 vec3 d=normalize(forwardDir+rightDir*xy.x*frame.x+upDir*xy.y*frame.y);
 if(reflected)d.z=-d.z;
 pixel=vec4(atmosphere(d,.05),1.);
}`;
export const fragment=sky+`
in vec3 p,n,color;
flat in int kind;
uniform sampler2DArray surfaces;
uniform sampler2D lightField,mirrorImage;
uniform sampler2DShadow shadowMap;
uniform vec2 screen;
uniform bool hasMirror;
out vec4 pixel;
float hash(vec2 v){return fract(52.982*fract(dot(floor(v),vec2(.06711056,.00583715))));}
float visibility(vec3 N){
 vec3 w=shadowPos(p+N*.044)*.5+.5;
 float fade=smoothstep(.445,.5,max(abs(w.x-.5),abs(w.y-.5)));
 if(fade>=1.)return .79;
 w.z-=.000056+.00010*(1.-max(dot(N,sun),0.));
 vec2 px=.58/vec2(textureSize(shadowMap,0));
 float vis=texture(shadowMap,w+vec3(px,0.))+texture(shadowMap,w-vec3(px,0.))
  +texture(shadowMap,w+vec3(px.x,-px.y,0.))+texture(shadowMap,w+vec3(-px.x,px.y,0.));
 return mix(vis*.25,.79,fade);
}
void main(){
 if(reflected&&(p.z<waterZ+.006||kind==5))discard;
 vec3 V=eye-p;if(reflected)V.z=2.*waterZ-eye.z-p.z;
 float d=max(.01,length(V));V/=d;
 vec3 N=dot(n,V)<0.?-n:n;
 vec3 R=reflect(-V,N);
 float nv=max(dot(V,N),0.),fres=pow(max(0.,1.-nv),5.);
 float exposure=1.-night*.80;
 vec3 A=pow(max(color,vec3(.001)),vec3(2.17));
 vec3 field=texture(lightField,(p.xy+vec2(1650.75,405.75))/vec2(2400.,1980.)).rgb;
 float localZ=p.z-field.g*115.+9.;
 float ground=1.-smoothstep(1.8,21.,localZ);
 vec2 uv=abs(N.z)>.64?p.xy:vec2(dot(normalize(vec2(-N.y,N.x)),p.xy),p.z);
 float grain=0.;
 if((kind==0||kind==6||kind==7||kind==8)&&d<225.){
   bool bark=kind==0&&color.r<.52&&color.g>.2&&color.r>color.b*1.26&&abs(N.z)<.89;
   int layer=kind==7?2:kind==8?3:kind==6?(p.x<10.?5:1):bark?4:0;
   float scale=layer==0?3.4:layer==1?3.2:layer==2?4.35:layer==3?4.75:layer==4?1.5:4.;
   vec3 t=texture(surfaces,vec3(uv/scale,float(layer))).rgb;
   float mid=layer==0?.446:layer==1?.477:layer==2?.52:layer==3?.352:layer==4?.556:.407;
   grain=dot(t,vec3(.28,.62,.1))/mid-1.;
   float tx=kind==7?1.23:kind==6?.84:kind==8?.98:.69;
   A*=clamp(1.+grain*tx*(1.-smoothstep(92.,225.,d)),.39,1.77);
   if(kind==6){
     vec2 q=uv*vec2(.91,1.79);q.x+=.5*mod(floor(q.y),2.);
     vec2 fw=max(vec2(.0001),fwidth(q)),edge=abs(fract(q+.5)-.5);
     vec2 seam=(1.-smoothstep(vec2(.001),.009+fw*.68,edge))*(1.-smoothstep(vec2(.03),vec2(.35),fw));
     A*=(1.-.36*max(seam.x,seam.y))*(.94+.12*hash(q));
   }
   if(kind==7)A*=.8+.42*texture(surfaces,vec3(uv/29.,2.)).g;
 }
 if(kind==14&&abs(N.z)>.65){
   vec2 xy=p.xy;
   if(p.y>700.)xy=mat2(.919145,.393919,-.393919,.919145)*(xy-vec2(-458.8,864.2));
   vec2 q=xy/vec2(.306,.153),fw=max(fwidth(q),vec2(.0001));
   q.x+=.5*mod(floor(q.y),2.);
   vec2 seams=(1.-smoothstep(vec2(.002,.005),vec2(.012,.024)+fw*.61,abs(fract(q+.5)-.5)))*(1.-smoothstep(vec2(.08),vec2(.6),fw));
   A*=.81+.42*texture(surfaces,vec3(xy/3.1,0.)).g+.16*(hash(q)-.5)*(1.-smoothstep(.22,1.,fw.y));
   A=mix(A,vec3(.116,.101,.086),max(seams.x,seams.y)*.57);
 }
 if(kind==16)A*=.75+.5*texture(surfaces,vec3(uv*vec2(.38,2.7),0.)).g;
 float vis=visibility(N),lit=max(0.,dot(N,sun)),spec=max(dot(R,sun),0.);
 vec3 ambient=mix(vec3(.19,.159,.139),vec3(.424,.50,.617),N.z*.5+.5);
 ambient*=1.-.52*ground*(1.-field.r);
 ambient*=mix(vec3(1.),vec3(.29,.38,.55),night);
 vec3 energy=mix(vec3(2.08,1.86,1.57),vec3(2.49,1.24,.55),warm)*vis*max(.03,1.-night*1.1);
 if(kind==4){
   lit=abs(dot(N,sun))*.72+.18;
   float through=pow(max(dot(-sun,V),0.),4.);
   ambient+=(vec3(.06,.065,.033)+vec3(.56,.42,.10)*through*vis)*(1.-night*.65);
   A*=.78+.48*texture(surfaces,vec3((p.xy+p.z*.39)*.19,2.)).g;
 }
 vec3 c=A*(ambient+energy*lit);
 if(kind==1||kind==60){
   vec3 env=atmosphere(R,kind==60?1.:3.5);
   c=mix(c,A*(.115+env*env*.74),.27+.54*fres)+energy*pow(spec,85.)*(A+.03);
   if(kind==60)c+=.07*A;
 }
 if(kind==2||kind==9||kind==10||kind==12||kind==13){
   vec3 env=atmosphere(R,2.);
   env=mix(vec3(.24,.27,.24)*(.82+.2*hash(uv*.29)),env,smoothstep(-.10,.045,R.z));
   float rnd=hash(uv/vec2(3.1,4.12));
   vec2 ce=fract((uv+vec2(dot(V,vec3(-N.y,N.x,0.)),V.z)*1.6/(nv+.47))/vec2(3.,4.12));
   float strip=(1.-smoothstep(.008,.028,abs(ce.y-.81)))*(1.-smoothstep(.19,.23,abs(ce.x-.48)));
   c=A*(ambient*.31+vis*lit*.13)+env*env*mix(vec3(.35,.41,.48),vec3(.85,.89,.95),fres)*(.74+A*.71)*(.85+.18*rnd);
   c+=vec3(1.,.79,.49)*(.027+strip*.11)*(.3+rnd)+pow(spec,165.)*energy*.72;
   if(kind==9||rnd>.73)c+=vec3(1.,.695,.37)*night*(.17+strip*.69)*(.55+rnd);
 }
 if(kind==5||kind==11){
   vec2 a=texture(surfaces,vec3(p.xy*vec2(.026,.13)+time*vec2(.003,.012),3.)).rg;
   vec2 b=texture(surfaces,vec3(p.yx*vec2(.034,.15)-time*vec2(.017,.008),2.)).rg;
   vec2 wave=vec2(a.r-.355,b.g-.516);
   vec3 waveR=normalize(R+vec3(wave*.20,0.));
   vec3 water=atmosphere(waveR,1.);
   if(hasMirror){
    vec2 q=gl_FragCoord.xy/screen+wave*vec2(.025,.073);
    water=mix(texture(mirrorImage,clamp(q,.002,.998)).rgb,water,smoothstep(.46,.5,max(abs(q.x-.5),abs(q.y-.5))));
   }
   c=mix(vec3(.017,.067,.073)*(.37+.63*vis)*exposure,water*water*.87,.27+.69*pow(max(0.,1.-nv),3.));
   c+=energy*pow(max(dot(waveR,sun),0.),166.);
 }
 float treeDist=min(length(p.xy-vec2(298.,-24.)),length(p.xy-vec2(-515.04,876.20)));
 if(kind==3||kind==15||kind==61||kind==62){
    float k=kind==62?3.2:kind==61?1.83:1.36;
    c+=A*(.24+night*k*2.)+night*vec3(.12,.088,.04);
 }
 if(night>.05){
    c+=(A+.022)*vec3(1.,.62,.245)*night*(field.b*2.74*exp(-.21*max(localZ,0.))+exp(-.029*treeDist*treeDist)*1.14);
    if(distance(p.xy,vec2(-296.34,-16.93))<8.8&&p.z>5.)c+=vec3(.81,.32,.07)*night*max(0.,.72-length(p.xy-vec2(-296.34,-16.93))*.105);
 }
 float haze=1.-exp(-max((aerial?distance(p,pivot):d)-12.,0.)*.00088);
 haze=max(haze,smoothstep(465.,830.,d));
 vec3 skyColor=mix(vec3(.61,.69,.77),vec3(.047,.078,.143),night);
 c=mix(c,skyColor,haze);
 c+=pow(max(0.,dot(-V,sun)),10.)*min(d*.00075,.35)*vec3(1.,.7,.39)*(1.-night);
 vec3 finalColor=film(c*.88);
 pixel=vec4(mix(vec3(dot(finalColor,vec3(.24,.65,.11))),finalColor,.958),1.);
}`;
