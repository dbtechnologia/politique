/* motor.js — motor gráfico do Globo de Crises (WebGL2 puro, sem bibliotecas).
   Como fica leve:
   1. O planeta (superfície, noite, nuvens, atmosfera) sai de UM shader e é guardado numa imagem; só é refeito quando a câmera se move.
   2. Marcadores, feixes, arcos, estrelas e siglas são desenhados em lote na placa: uma chamada por tipo, sem elementos HTML.
   3. A resolução do planeta se ajusta ao tempo de cada quadro durante o movimento e volta ao máximo quando a câmera para.
   4. Sem interação, o laço de desenho baixa o ritmo e depois para por completo.
   Uso: const G=Motor(canvas,{modo:'leve'|'cinema',...callbacks}). */
'use strict';
function Motor(cv,op){
const gl=cv.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance',desynchronized:false});
if(!gl)return null;
const RAD=Math.PI/180,FOV=50*RAD,TF=Math.tan(FOV/2),calmo=matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,mix=(a,b,t)=>a+(b-a)*t,ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const vec=(la,ln,r=1)=>{const c=Math.cos(la*RAD)*r;return[c*Math.sin(ln*RAD),Math.sin(la*RAD)*r,c*Math.cos(ln*RAD)]};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]};
const rgb=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
let modo=op.modo||'cinema',W=1,H=1,dpr=1;

/* ================= shaders ================= */
const HEAD='#version 300 es\nprecision highp float;precision highp int;\n';
// visibilidade de um ponto P visto de C, com a Terra (raio 1) na frente
const VIS=`uniform mat4 uM;uniform vec3 uC;uniform vec2 uR;
float vis(vec3 p){vec3 d=p-uC;float L=length(d);d/=L;float t=-dot(uC,d);if(t>L-.0005)return 1.;float b=length(uC+d*t);return smoothstep(.992,1.001,b);}
`;
const SH={
planeta:[`layout(location=0)in vec2 q;uniform vec4 uCx;uniform vec3 uX,uY,uZ;uniform vec2 uP,uS;out vec3 vD;
void main(){vec2 n=mix(uCx.xy,uCx.zw,q);gl_Position=vec4(n,0,1);vD=uX*((n.x-uS.x)/uP.x)+uY*((n.y-uS.y)/uP.y)-uZ;}`,
`in vec3 vD;out vec4 o;uniform vec3 uC,uSol;uniform sampler2D uDia,uDados,uTinta;uniform float uNuvem,uGiro,uChega;
#ifdef CINEMA
uniform sampler2D uRelevo;
#endif
const float PI=3.14159265;
void main(){
 vec3 d=normalize(vD);float tc=-dot(uC,d);vec3 q=uC+d*tc;float b=length(q),px=fwidth(b)+1e-6;
 // atmosfera fora do disco
 float s0=dot(q/b,uSol),dia0=smoothstep(-.45,.45,s0),h=max(b-1.,0.);
 float halo=exp(-h*36.)*.5+exp(-h*110.)*.5;halo*=clamp((1.17-b)*9.,0.,1.);
 vec3 ar=mix(vec3(.05,.13,.36),vec3(.24,.56,1.),dia0);ar=mix(ar,vec3(1.,.5,.24),.55*exp(-pow((s0+.12)*5.,2.)));
 ar*=halo*(.3+.85*dia0);
 float cob=1.-smoothstep(1.-px,1.+px*.35,b);
 vec3 col=vec3(0);
 if(cob>0.){
  float ndv=sqrt(max(1.-b*b,0.));vec3 n=uC+d*(tc-ndv);n=normalize(n);
  float ua=atan(n.x,n.z)/(2.*PI)+.5,ub=fract(ua+.5)-.5;float u=fwidth(ua)<=fwidth(ub)+1e-5?ua:ub;
  vec2 uv=vec2(u,acos(clamp(n.y,-1.,1.))/PI);
  vec3 t=texture(uDia,uv).rgb;t*=t;vec3 m=texture(uDados,uv).rgb;
  float l0=dot(n,uSol),l=l0;
#ifdef CINEMA
  vec3 e=normalize(vec3(n.z,0.,-n.x)+vec3(1e-5,0,0)),no=cross(n,e);vec2 r=(texture(uRelevo,uv).rg-.502)*2.;
  vec3 nn=normalize(n+(e*r.x+no*r.y)*1.5);l=dot(nn,uSol);
  // relevo também legível à noite, sob uma luz rasante fixa à câmera
  float rel=1.+dot(r,vec2(-.8,.8))*1.4;
  float cu=texture(uDados,uv+vec2(uGiro,0.)).r;
  float so=texture(uDados,uv+vec2(uGiro,0.)+vec2(dot(uSol,e),-dot(uSol,no))*.0035).r;
#else
  float rel=1.,cu=m.r,so=0.;
#endif
  float dia=smoothstep(-.16,.22,l0);
  float lum=dot(t,vec3(.3,.6,.1));vec3 sup=mix(vec3(lum),t,1.18);
  vec3 diu=sup*(.05+1.75*max(l,0.))*(1.-so*uNuvem*.55*dia);
  // reflexo do sol no mar
  vec3 hv=normalize(uSol-d);float es=pow(max(dot(n,hv),0.),90.)*.55+pow(max(dot(n,hv),0.),14.)*.07;diu+=vec3(1.,.86,.66)*es*m.g*dia;
  // noite: luar azul e luzes das cidades
  float lz=max(m.b-.09,0.)*1.1*(1.-m.g*.85);vec3 noi=(sup*vec3(.16,.24,.42)+vec3(.0012,.0028,.0075))*rel*(.55+.45*ndv)+vec3(1.,.62,.27)*(lz*lz*2.6+lz*.3);
  col=mix(noi,diu,dia);
  col+=vec3(1.,.36,.12)*sup*.55*exp(-pow((l0-.02)*8.,2.));
  // países em risco
  vec4 c=texture(uTinta,uv);col=mix(col,c.rgb*c.rgb*(.16+.5*dia)+col*.8,c.a);col+=c.rgb*c.rgb*c.a*.05;
  float nv=cu*cu*uNuvem*1.25+cu*uNuvem*.18;col=mix(col,mix(vec3(.03,.045,.085),vec3(.95,.97,1.)*(.12+1.05*max(l0,0.)),dia),clamp(nv,0.,.92));
  // ar visto de dentro para a borda
  float f=1.-ndv;col=mix(col,ar*1.15+vec3(.003,.008,.02),clamp(f*f*f*.85,0.,1.));
 }
 col=mix(ar,col,cob);float a=max(cob,clamp(halo*1.4*(.35+dia0),0.,1.));
 col=col*(1.+col*.25)/(1.+col*.85);col=sqrt(max(col,0.));
 float gr=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);col+=(gr-.5)/200.;
 o=vec4(max(col,0.)*uChega,a*uChega);}`],
tinta:[`layout(location=0)in vec2 q;out vec2 v;void main(){v=q;gl_Position=vec4(q*2.-1.,0,1);}`,
`in vec2 v;out vec4 o;uniform sampler2D uId,uPal;uniform vec2 uT;
vec4 c(vec2 d){float i=texture(uId,v+d*uT).r*255.;vec4 k=texelFetch(uPal,ivec2(int(i+.5),0),0);return vec4(k.rgb*k.a,k.a);}
void main(){vec4 s=(c(vec2(-.5,-.5))+c(vec2(.5,-.5))+c(vec2(-.5,.5))+c(vec2(.5,.5)))*.25;o=vec4(s.a>0.?s.rgb/s.a:vec3(0),s.a);}`],
linha:[VIS+`layout(location=0)in vec2 q;layout(location=1)in vec4 ab;layout(location=2)in uvec2 id;uniform sampler2D uPal;uniform float uLg;out vec4 vK;out float vL;
vec3 p3(vec2 g){g*=.0001745329;return vec3(cos(g.y)*sin(g.x),sin(g.y),cos(g.y)*cos(g.x))*1.0006;}
void main(){vec3 A=p3(ab.xy),B=p3(ab.zw);float va=dot(A,uC)-1.,vb=dot(B,uC)-1.;
 if(max(va,vb)<0.){gl_Position=vec4(2,2,2,1);return;}
 vec4 a=uM*vec4(A,1),b=uM*vec4(B,1);vec2 sa=a.xy/a.w,sb=b.xy/b.w;if(min(sa.x,sb.x)>1.02||max(sa.x,sb.x)<-1.02||min(sa.y,sb.y)>1.02||max(sa.y,sb.y)<-1.02){gl_Position=vec4(2,2,2,1);return;}
 vec4 k1=texelFetch(uPal,ivec2(int(id.x),1),0),k2=texelFetch(uPal,ivec2(int(id.y),1),0);vec4 k=k1.a>=k2.a?k1:k2;
 float lg=uLg*(k.a>.95?1.9:k.a>.4?1.25:1.);
 vec2 dir=(sb-sa)*uR;float L=length(dir);dir=L>1e-4?dir/L:vec2(1,0);vec2 nn=vec2(-dir.y,dir.x);float hw=lg*.5+1.;
 vec2 s=mix(sa,sb,q.x)+(nn*(q.y*2.-1.)*hw+dir*(q.x*2.-1.)*.3)*2./uR;
 vK=vec4(k.rgb,k.a*smoothstep(0.,.5,mix(va,vb,q.x)));vL=(q.y*2.-1.)*hw;gl_Position=vec4(s,0,1);}`,
`in vec4 vK;in float vL;out vec4 o;uniform float uLg;void main(){float a=vK.a*clamp(uLg*.5+.5-abs(vL)+(vK.a>.9?.4:0.),0.,1.);o=vec4(vK.rgb*a,a);}`],
copia:[`layout(location=0)in vec2 q;uniform vec4 uCx;uniform vec2 uE;out vec2 v;void main(){vec2 n=mix(uCx.xy,uCx.zw,q);gl_Position=vec4(n,0,1);v=(n*.5+.5)*uE;}`,
`in vec2 v;out vec4 o;uniform sampler2D uF;void main(){o=texture(uF,v);}`],
estrela:[VIS+`layout(location=0)in vec3 p;layout(location=1)in vec4 k;uniform float uT,uD;out vec4 vK;
void main(){vec3 d=p;float t=-dot(uC,d);float b=t>0.?length(uC+d*t):9.;gl_Position=uM*vec4(uC+d*4.,1);
 float c=.78+.22*sin(uT*(1.+k.w*2.3)+k.w*50.);float a=k.x*c*smoothstep(1.,1.1,b);gl_PointSize=max(k.y*uD,1.);vK=vec4(mix(vec3(1.,.86,.72),vec3(.75,.86,1.),k.z)*a,k.y);if(b<1.)gl_Position=vec4(2,2,2,1);}`,
`in vec4 vK;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(vK.rgb*(vK.w>1.3?exp(-r*r*3.2):1.),0.);}`],
feixe:[VIS+`layout(location=0)in vec2 q;layout(location=1)in vec4 p;layout(location=2)in vec4 k;out vec2 v;out vec4 vK;uniform float uD;
void main(){float alt=k.w*p.w;vec3 A=p.xyz*1.001,B=p.xyz*(1.+alt);vec4 a=uM*vec4(A,1),b=uM*vec4(B,1);vec2 sa=a.xy/a.w,sb=b.xy/b.w;vec2 d=(sb-sa)*uR;float L=length(d);d=L>.01?d/L:vec2(0,1);
 float w=mix(5.,3.,q.y)*uD;vec2 s=mix(sa,sb,q.y)+vec2(-d.y,d.x)*(q.x*2.-1.)*w*2./uR;v=vec2(q.x*2.-1.,q.y);
 vK=vec4(k.rgb,vis(mix(A,B,q.y))*smoothstep(2.,18.,L)*p.w);gl_Position=vec4(s,0,1);}`,
`in vec2 v;in vec4 vK;out vec4 o;uniform float uT;void main(){float x=abs(v.x),y=1.-v.y;float a=(exp(-x*x*30.)*.95+exp(-x*x*5.)*.28)*y*y*vK.a;a*=.85+.15*sin(v.y*9.-uT*2.6);o=vec4(mix(vK.rgb,vec3(1),exp(-x*x*60.)*.45*y)*a,0.);}`],
arco:[VIS+`layout(location=0)in vec2 q;layout(location=1)in vec4 a;layout(location=2)in vec4 b;layout(location=3)in vec4 k;layout(location=4)in vec4 w;uniform float uD;out vec2 v;out vec4 vK;out vec4 vW;
vec3 pt(float t){float c=clamp(dot(a.xyz,b.xyz),-1.,1.),o=acos(c),s=sin(o);vec3 p=s<1e-3?mix(a.xyz,b.xyz,t):(sin((1.-t)*o)*a.xyz+sin(t*o)*b.xyz)/s;return normalize(p)*(1.003+a.w*4.*t*(1.-t));}
void main(){float t=q.x;vec3 P=pt(t);vec4 c=uM*vec4(P,1),c2=uM*vec4(pt(t+.01),1),c1=uM*vec4(pt(t-.01),1);vec2 d=(c2.xy/c2.w-c1.xy/c1.w)*uR;float L=length(d);d=L>1e-4?d/L:vec2(1,0);
 float hw=(w.x*.5+2.5)*uD;vec2 s=c.xy/c.w+vec2(-d.y,d.x)*(q.y*2.-1.)*hw*2./uR;v=vec2(t,(q.y*2.-1.)*hw/uD);vK=vec4(k.rgb,k.a*vis(P)*b.w);vW=w;gl_Position=vec4(s,0,1);}`,
`in vec2 v;in vec4 vK;in vec4 vW;out vec4 o;uniform float uT;
void main(){float n=abs(v.y),fio=clamp(vW.x*.5+.5-n,0.,1.);float f=fract(v.x*vW.z-uT*vW.y+vW.w);float ca=pow(f,7.);float pontas=smoothstep(0.,.06,v.x)*smoothstep(1.,.94,v.x);
 float a=fio*(.26+.9*ca)+exp(-n*n*.7)*ca*.5;a*=pontas*vK.a;o=vec4(mix(vK.rgb,vec3(1),ca*.55*fio)*a,a*.35);}`],
marca:[VIS+`layout(location=0)in vec2 q;layout(location=1)in vec4 p;layout(location=2)in vec4 k;layout(location=3)in vec4 w;uniform float uD,uT,uPulso;out vec2 v;flat out vec4 vK;flat out vec4 vW;
void main(){vec4 c=uM*vec4(p.xyz*1.004,1);float V=vis(p.xyz*1.012);float a=p.w*V;if(a<.01){gl_Position=vec4(2,2,2,1);return;}
 float r=k.w*(1.+w.y*.35)*(.6+.4*p.w),R=w.x>2.5?r+5.:r*3.6+3.;v=(q*2.-1.)*R;vK=vec4(k.rgb,a);
 float f=fract(uT*(w.z>1.5?.75:.4)+w.w);vW=vec4(w.x,r,w.z>0.?f:2.,uPulso);gl_Position=vec4(c.xy/c.w+(q*2.-1.)*R*uD*2./uR,0,1);}`,
`in vec2 v;flat in vec4 vK;flat in vec4 vW;out vec4 o;uniform float uD;
float forma(vec2 p,float r){if(vW.x<.5||vW.x>2.5)return length(p)-r;if(vW.x<1.5)return(abs(p.x)+abs(p.y)-r*1.25)*.7071;p.y+=r*.25;p.x=abs(p.x);return max(dot(p,vec2(.866,.5))-r*.62,-p.y-r*.62);}
void main(){float r=vW.y,d=forma(v,r),aa=.6/uD+.15;vec3 c=vK.rgb;float L=length(v);
 float cheio=1.-smoothstep(-aa,aa,d),borda=1.-smoothstep(-aa,aa,d-1.4);
 vec3 cor=mix(c*.82,vec3(1),.75*exp(-dot(v-vec2(-.28,.3)*r,v-vec2(-.28,.3)*r)/(r*r*.16)));
 float al=borda*.85;vec3 co=cor*cheio+vec3(.01,.015,.03)*(borda-cheio)*.85;al=mix(al,1.,cheio);
 float br=vW.x>2.5?exp(-max(d,0.)*.9)*.35:exp(-max(d,0.)/(r*.62))*.5;br*=1.-borda;
 float an=0.;if(vW.z<1.5){float f=1.-pow(1.-vW.z,2.2);float rr=r*(.9+2.4*f);float e=abs(forma(v,rr));an=(1.-smoothstep(.35,1.5,e))*pow(1.-vW.z,1.4)*.9*vW.w*(1.-borda);}
 o=vec4(co+c*(br+an),al+an*.25)*vK.a;}`],
sigla:[VIS+`layout(location=0)in vec2 q;layout(location=1)in vec4 p;layout(location=2)in vec4 k;layout(location=3)in vec4 r;layout(location=4)in vec4 z;uniform float uD;out vec2 v;out vec2 vP;flat out vec4 vK;flat out vec4 vZ;
void main(){vec4 c=uM*vec4(p.xyz*1.004,1);float a=p.w*vis(p.xyz*1.012);if(a<.01){gl_Position=vec4(2,2,2,1);return;}
 float e=(1.+z.y*.12)*(.75+.25*z.x);vec2 s=vec2((q.x-.5)*z.z,q.y*z.w-3.)*e;v=vec2(mix(r.x,r.z,q.x),mix(r.w,r.y,q.y));vP=vec2(q.y*z.w,0.);vK=vec4(k.rgb,a);vZ=vec4(z.x,k.w,z.y,z.w);
 vec2 base=(c.xy/c.w*.5+.5)*uR;if(z.x>.99)base=floor(base)+.5;gl_Position=vec4((base+s*uD)/uR*2.-1.,0,1);}`,
`in vec2 v;in vec2 vP;flat in vec4 vK;flat in vec4 vZ;out vec4 o;uniform sampler2D uA;
void main(){vec3 m=texture(uA,v).rgb;float pe=step(vP.x,7.);float vi=mix(vZ.x,1.,pe);float corpo=m.b,bo=m.g,tx=m.r;
 vec3 fundo=mix(vec3(.022,.036,.066),vK.rgb,max(vZ.y,vZ.z*.22)),letra=mix(vec3(.93,.95,.98),vec3(.02,.03,.05),vZ.y);
 float a=max(corpo*.92,bo);vec3 c=mix(fundo,vK.rgb,bo);c=mix(c,letra,tx);a*=vi*vK.a;o=vec4(c*a,a);}`]};
function prog(nome,def=''){
  const p=gl.createProgram();for(const [t,s] of [[gl.VERTEX_SHADER,SH[nome][0]],[gl.FRAGMENT_SHADER,SH[nome][1]]]){const h=gl.createShader(t);gl.shaderSource(h,HEAD+def+s);gl.compileShader(h);
    if(!gl.getShaderParameter(h,gl.COMPILE_STATUS)&&!gl.isContextLost())console.error(nome,gl.getShaderInfoLog(h));gl.attachShader(p,h)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())console.error(nome,gl.getProgramInfoLog(p));
  const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)||0;for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name]=gl.getUniformLocation(p,a.name)}
  return{p,u}}

/* ================= recursos ================= */
let P={},quad,tira,vao={},buf={},cont={},T={},palTex,tintaTex,tintaFb,fbTex,fb,fbW=0,fbH=0,aniso=null,TW=2048;
const N_ARCO=40;
const lotes={ // atributos por instância: [local, componentes, tipo]
  linha:{passo:20,at:[[1,4,'F'],[2,2,'U8',16]]},feixe:{passo:32,at:[[1,4],[2,4]]},arco:{passo:64,at:[[1,4],[2,4],[3,4],[4,4]]},marca:{passo:48,at:[[1,4],[2,4],[3,4]]},sigla:{passo:64,at:[[1,4],[2,4],[3,4],[4,4]]}};
function tex(w,h,int,fmt,filtro,dados=null,rep=false){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,int,w,h,0,fmt,gl.UNSIGNED_BYTE,dados);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filtro);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filtro);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,rep?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
function sobe(t,im,int,fmt,mip){gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.texImage2D(gl.TEXTURE_2D,0,int,fmt,gl.UNSIGNED_BYTE,im);
  if(mip){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,modo==='cinema'?6:2)}}
function criaRecursos(){
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  aniso=gl.getExtension('EXT_texture_filter_anisotropic');
  for(const n of Object.keys(SH))if(n!=='planeta')P[n]=prog(n);
  P.leve=prog('planeta');P.cinema=null;
  quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
  tira=gl.createBuffer();const s=[];for(let i=0;i<=N_ARCO;i++)s.push(i/N_ARCO,0,i/N_ARCO,1);gl.bindBuffer(gl.ARRAY_BUFFER,tira);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(s),gl.STATIC_DRAW);
  vao.quad=gl.createVertexArray();gl.bindVertexArray(vao.quad);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  for(const [n,l] of Object.entries(lotes)){vao[n]=gl.createVertexArray();buf[n]=gl.createBuffer();cont[n]=0;gl.bindVertexArray(vao[n]);gl.bindBuffer(gl.ARRAY_BUFFER,n==='arco'?tira:quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,buf[n]);let o=0;for(const [loc,c,t] of l.at){gl.enableVertexAttribArray(loc);if(t==='U8')gl.vertexAttribIPointer(loc,c,gl.UNSIGNED_BYTE,l.passo,o);else gl.vertexAttribPointer(loc,c,gl.FLOAT,false,l.passo,o);gl.vertexAttribDivisor(loc,1);o+=c*(t==='U8'?1:4)}}
  // céu: estrelas com cor e brilho variados e uma faixa difusa da Via Láctea
  let sem=7;const rnd=()=>(sem=(sem*16807)%2147483647)/2147483647,e=[],eixo=norm([.45,.8,.35]);
  const nE=1500,nV=2600;for(let i=0;i<nE+nV;i++){let z=rnd()*2-1,a=rnd()*6.2832,r=Math.sqrt(1-z*z),p=[r*Math.cos(a),z,r*Math.sin(a)];const via=i>=nE;
    if(via){const k=dot(p,eixo),g=(rnd()+rnd()+rnd()-1.5)*.32;p=norm([p[0]+eixo[0]*(g-k),p[1]+eixo[1]*(g-k),p[2]+eixo[2]*(g-k)])}
    const m=Math.pow(rnd(),via?1.5:7);e.push(...p,via?.06+.16*m:.16+.84*m,via?1.1:1.1+m*3.2,rnd(),rnd())}
  buf.estrela=gl.createBuffer();vao.estrela=gl.createVertexArray();gl.bindVertexArray(vao.estrela);gl.bindBuffer(gl.ARRAY_BUFFER,buf.estrela);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(e),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);cont.estrela=nE+nV;
  gl.bindVertexArray(null);
  const z=new Uint8Array(4);
  for(const n of ['dia','dados','relevo'])T[n]=tex(1,1,gl.RGBA8,gl.RGBA,gl.LINEAR,n==='relevo'?new Uint8Array([128,128,0,255]):z,true);
  T.id=tex(1,1,gl.RGBA8,gl.RGBA,gl.NEAREST,z,true);T.atlas=tex(1,1,gl.RGBA8,gl.RGBA,gl.LINEAR,z);
  palTex=tex(256,2,gl.RGBA8,gl.RGBA,gl.NEAREST,new Uint8Array(2048));
  TW=modo==='cinema'?2048:1024;tintaTex=tex(TW,TW/2,gl.RGBA8,gl.RGBA,gl.LINEAR,null,true);tintaFb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,tintaFb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tintaTex,0);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  fbTex=null;fb=gl.createFramebuffer();fbW=0;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
/* ================= carga em duas etapas: rápida e, no modo cinema, detalhada ================= */
let carregado={},idCPU=null,nomes=[''],nomeId=new Map(),pronto=false;
const cacheJ={};
const bitmap=u=>fetch(u).then(r=>{if(!r.ok)throw new Error(u);return r.blob()}).then(b=>createImageBitmap(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'}));
async function poe(n,u,int=gl.RGB8,fmt=gl.RGB,mip=true){if(carregado[n]===u)return;const im=await bitmap(u);sobe(T[n],im,int,fmt,mip);carregado[n]=u;planetaSujo=true;if(n==='id')leCPU(im);else im.close();pede()}
function leCPU(im){const f=()=>{const c=document.createElement('canvas');c.width=2048;c.height=1024;const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingEnabled=false;x.drawImage(im,0,0,2048,1024);im.close();
    const d=x.getImageData(0,0,2048,1024).data;idCPU=new Uint8Array(2048*1024);for(let i=0;i<idCPU.length;i++)idCPU[i]=d[i*4]};(self.requestIdleCallback||setTimeout)(f)}
/* fronteiras em dois níveis de detalhe, agrupadas por blocos de 15°: só vão para a placa os blocos do lado visível */
const LIN={leve:null,cinema:null};
async function fronteiras(m){if(LIN[m])return;const u=`dados/fronteiras-${m}.json`,j=cacheJ[u]=cacheJ[u]||await fetch(u).then(r=>{if(!r.ok)throw new Error(u);return r.json()});
  nomes=j.nomes;nomeId=new Map(nomes.map((n,i)=>[n,i]));const bl=Array.from({length:288},()=>[]);
  for(const a of j.arcos){let x=a[2],y=a[3];for(let i=4;i<a.length;i+=2){const X=x+a[i],Y=y+a[i+1];
      if(Math.abs(X-x)<18000&&Math.min(y,Y)>-8990&&!(Math.abs(x)>17990&&Math.abs(X)>17990))bl[Math.min(11,Math.floor((y+9000)/1500))*24+Math.min(23,Math.floor((x+18000)/1500))].push(x,y,X,Y,a[0],a[1]);x=X;y=Y}}
  let n=0;for(const b of bl)n+=b.length/6;const ab=new ArrayBuffer(n*20),f=new Float32Array(ab),b8=new Uint8Array(ab),bs=[];let k=0;
  bl.forEach((b,i)=>{if(!b.length)return;const la=Math.floor(i/24)*15-82.5,o={ini:k,n:b.length/6,v:vec(la,(i%24)*15-172.5)};for(let q=0;q<b.length;q+=6,k++){f.set(b.slice(q,q+4),k*5);b8[k*20+16]=b[q+4];b8[k*20+17]=b[q+5]}bs.push(o)});
  const bf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,bf);gl.bufferData(gl.ARRAY_BUFFER,ab,gl.STATIC_DRAW);LIN[m]={bf,bs,n};palSuja=true;planetaSujo=true;pede()}
function linhas(w,h,esc){const L=cam.alt<1.15&&LIN.cinema&&modo==='cinema'?LIN.cinema:LIN.leve||LIN.cinema;if(!L)return;
  usa('linha');comum(w,h);liga(0,palTex,'uPal');gl.uniform1f(pr.u.uLg,Math.max(.75,dpr*esc*(cam.alt<.8?1.15:.95)));gl.bindVertexArray(vao.linha);gl.bindBuffer(gl.ARRAY_BUFFER,L.bf);
  const D=Math.hypot(...C),lim=Math.cos(Math.min(3.1,Math.acos(1/D)+11*RAD)),c=C.map(x=>x/D);let ini=0,n=0;cont.linha=0;
  const vai=()=>{if(!n)return;gl.vertexAttribPointer(1,4,gl.FLOAT,false,20,ini*20);gl.vertexAttribIPointer(2,2,gl.UNSIGNED_BYTE,20,ini*20+16);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);cont.linha+=n;n=0};
  for(const b of L.bs){if(dot(b.v,c)<lim){vai();continue}if(!n)ini=b.ini;n+=b.n}vai()}
async function carrega(){
  const m=modo;await Promise.all([poe('dia','img/lite/earth-blue-marble.jpg'),poe('dados','dados/mapa-dados.jpg'),fronteiras('leve').catch(()=>{}),poe('id','dados/paises-id.png',gl.RGBA8,gl.RGBA,false).then(()=>{palSuja=true}).catch(()=>{})]);
  pronto=true;planetaSujo=true;pede();
  if(m==='cinema'){const depois=()=>Promise.all([gl.getParameter(gl.MAX_TEXTURE_SIZE)>=4096?poe('dia','img/earth-blue-marble.jpg'):0,poe('relevo','dados/relevo.jpg'),fronteiras('cinema')]).catch(()=>{});setTimeout(()=>{if(modo==='cinema')depois()},3800)}
}

/* ================= tamanho e resolução ================= */
let escala=1,escMin=.5,escMax=1;
function mede(){const r=cv.parentNode.getBoundingClientRect(),lim=modo==='cinema'?2:1.5;W=Math.max(1,Math.round(r.width));H=Math.max(1,Math.round(r.height));dpr=Math.min(devicePixelRatio||1,lim);
  const w=Math.round(W*dpr),h=Math.round(H*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  // o planeta nunca passa de ~2,6 MP (cinema) ou ~1,1 MP (leve)
  const alvo=modo==='cinema'?2.6e6:1.1e6;escMax=Math.min(1,Math.sqrt(alvo/(w*h)));escMin=Math.min(escMax,Math.max(.28,(modo==='cinema'?.62:.5)/dpr));escala=clamp(escala,escMin,escMax);
  const fw=Math.ceil(w*escMax),fh=Math.ceil(h*escMax);if(fw!==fbW||fh!==fbH){if(fbTex)gl.deleteTexture(fbTex);fbTex=tex(fw,fh,gl.RGBA8,gl.RGBA,gl.LINEAR);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,fbTex,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);fbW=fw;fbH=fh}
  planetaSujo=true;pede()}

/* ================= câmera ================= */
const cam={lat:14,lng:0,alt:5.2},alvo={alt:5.2},vel={lat:0,lng:0};
let desl=[0,0],deslAlvo=[0,0],voo=null,gira=false,giraF=0,C=[0,0,3],M=new Float32Array(16),ex=[1,0,0],ey=[0,1,0],ez=[0,0,1],p0=1,p1=1;
const ALT0=.16,ALT1=6;
function camera(){
  const n=vec(cam.lat,cam.lng),leste=vec(0,cam.lng+90),norte=cross(n,leste);
  // de longe olha o centro da Terra; de perto inclina, para dar horizonte e volume aos feixes
  const s=1-clamp((cam.alt-.35)/1.5,0,1),k=s*s*(3-2*s),T0=k*.92,inc=k*34*RAD,d=1+cam.alt-T0,ci=Math.cos(inc),si=Math.sin(inc);
  const dir=[0,1,2].map(i=>n[i]*ci-norte[i]*si);C=[0,1,2].map(i=>n[i]*T0+dir[i]*d);ez=dir;ex=leste;ey=cross(ez,ex);
  p1=1/TF;p0=p1*H/W;const a=-dot(ex,C),b=-dot(ey,C),c=-dot(ez,C),[sx,sy]=desl;
  // projeção infinita sem profundidade: x = p0*X - s*Z, w = -Z
  for(let i=0;i<3;i++){M[i*4]=p0*ex[i]-sx*ez[i];M[i*4+1]=p1*ey[i]-sy*ez[i];M[i*4+2]=0;M[i*4+3]=-ez[i]}
  M[12]=p0*a-sx*c;M[13]=p1*b-sy*c;M[14]=0;M[15]=-c}
function projeta(v){const w=M[3]*v[0]+M[7]*v[1]+M[11]*v[2]+M[15];if(w<=0)return null;return[((M[0]*v[0]+M[4]*v[1]+M[8]*v[2]+M[12])/w*.5+.5)*W,(.5-(M[1]*v[0]+M[5]*v[1]+M[9]*v[2]+M[13])/w*.5)*H]}
const visivel=n=>dot(n,C)>1.0;
function raio(x,y){const a=(x/W*2-1-desl[0])/p0,b=(1-y/H*2-desl[1])/p1,d=norm([0,1,2].map(i=>ex[i]*a+ey[i]*b-ez[i])),t=-dot(C,d),q=dot(C,C)-t*t;if(q>1||t<0)return null;const s=t-Math.sqrt(1-q),p=[0,1,2].map(i=>C[i]+d[i]*s);
  return{lat:Math.asin(clamp(p[1],-1,1))/RAD,lng:Math.atan2(p[0],p[2])/RAD}}
const grausPorPx=()=>Math.min(.32,2*TF*Math.max(cam.alt,.12)/H/RAD);
function voa(o,ms){const a=vec(cam.lat,cam.lng),b=vec(clamp(o.lat,-82,82),o.lng),ang=Math.acos(clamp(dot(a,b),-1,1)),al=o.alt??cam.alt;vel.lat=vel.lng=0;
  if(calmo){cam.lat=clamp(o.lat,-82,82);cam.lng=o.lng;cam.alt=alvo.alt=al;planetaSujo=true;return pede()}
  voo={a,b,ang,a0:cam.alt,a1:al,sobe:Math.max(0,ang*.55-Math.abs(al-cam.alt)*.25),t0:performance.now(),ms:ms||clamp(750+ang*620,750,1900)};alvo.alt=al;pede()}

/* ================= dados desenhados ================= */
let marcas=[],pinos=[],arcos=[],palAlvo=new Float32Array(2048),palAt=new Float32Array(2048),palSuja=true,palAnim=false,planetaSujo=true,loteSujo=true,siglasVer=0,sobre=null;
const idx=new Map();
/* marcas: {id,lat,lng,cor,tam,forma(0 círculo,1 losango,2 triângulo,3 ponto),pulso(0,1,2),feixe,alfa,zoom} ; pinos: {id,lat,lng,cor,sigla,trac,prio,alfa,on} */
function funde(antes,novos){const m=new Map(antes.map(x=>[x.id,x]));return novos.map(n=>{const o=m.get(n.id);if(o){m.delete(n.id);if(o.lat!==n.lat||o.lng!==n.lng)o.v=vec(n.lat,n.lng);return Object.assign(o,n,{sai:false})}return Object.assign(n,{v:vec(n.lat,n.lng),a:0,h:0,s:Math.random(),lb:0,la:0})}).concat([...m.values()].filter(o=>o.a>.02).map(o=>Object.assign(o,{alfa:0,sai:true})))}
let atlasCh='';
function atlas(){const ch=pinos.map(p=>p.sigla+(p.trac?1:0)).join('|')+dpr;if(ch===atlasCh)return;atlasCh=ch;
  const e=Math.max(2,Math.ceil(dpr)),c=document.createElement('canvas'),x=c.getContext('2d'),LG=1024;let X=2,Y=2;const AL=32;c.width=LG;x.font=`700 ${10.5*e}px Archivo,system-ui,sans-serif`;
  const u=new Map();for(const p of pinos){const k=p.sigla+(p.trac?1:0);if(!u.has(k)){const w=Math.ceil(x.measureText(p.sigla).width/e)+14;if(X+w*e+2>LG){X=2;Y+=AL*e+2}u.set(k,{x:X,y:Y,w,t:p.sigla,tr:p.trac});X+=w*e+2}}
  c.height=Y+AL*e+2;x.fillStyle='#000';x.fillRect(0,0,c.width,c.height);x.globalCompositeOperation='lighter';x.font=`700 ${10.5*e}px Archivo,system-ui,sans-serif`;x.textAlign='center';x.textBaseline='middle';
  for(const r of u.values()){x.save();x.translate(r.x,r.y);x.scale(e,e);const w=r.w;x.beginPath();x.roundRect(1,1,w-2,18,r.tr?2.5:5);x.fillStyle='#00f';x.fill();x.strokeStyle='#0f0';x.lineWidth=1;if(r.tr)x.setLineDash([3,2]);x.stroke();x.setLineDash([]);
    x.fillStyle='#0f0';x.fillRect(w/2-.5,19.5,1,8);x.beginPath();x.arc(w/2,28.6,2.6,0,7);x.fill();x.restore();x.fillStyle='#f00';x.fillText(r.t,r.x+w*e/2,r.y+10.4*e)}
  for(const p of pinos){const r=u.get(p.sigla+(p.trac?1:0));p.uv=[r.x/LG,r.y/c.height,(r.x+r.w*e)/LG,(r.y+AL*e)/c.height];p.w=r.w}
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.bindTexture(gl.TEXTURE_2D,T.atlas);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,c)}
/* siglas sem sobreposição: as mais importantes ficam; as demais viram só um ponto */
let ultDecl=0;
function organiza(){const oc=[];const bate=(x,y,w,h)=>{for(const o of oc)if(x<o[2]&&x+w>o[0]&&y<o[3]&&y+h>o[1])return true;oc.push([x,y,x+w,y+h]);return false};
  const L=[];for(const p of pinos){if(p.alfa<=0||!visivel(p.v)){p.la=0;continue}const s=projeta(p.v);if(!s||s[0]<-60||s[0]>W+60||s[1]<-20||s[1]>H+50){p.la=0;continue}L.push([p,s])}
  L.sort((a,b)=>(b[0].on-a[0].on)||(b[0].h>0)-(a[0].h>0)||a[0].prio-b[0].prio||(b[0].lb>.5)-(a[0].lb>.5)||(a[0].id<b[0].id?-1:1));
  for(const [p,s] of L)p.la=bate(s[0]-p.w/2-1,s[1]-30,p.w+2,21)?0:1;loteSujo=true}
const perto=(a,al,dt,ms)=>{const d=al-a;return Math.abs(d)<.004?al:a+d*(1-Math.exp(-dt/ms))};
function lote(dt){ // devolve true enquanto houver transição
  let mov=false;const zf=1-clamp((cam.alt-1)/.7,0,1);let n=0;
  for(const m of marcas){const al=m.alfa*(m.zoom?Math.max(zf,m.zoom>1?1:0):1);const a=perto(m.a,al,dt,150),h=perto(m.h,sobre===m.id?1:0,dt,70);if(a!==m.a||h!==m.h){m.a=a;m.h=h;mov=true}if(a>.01)n++}
  for(const p of pinos){const a=perto(p.a,p.alfa,dt,150),h=perto(p.h,sobre===p.id?1:0,dt,70),l=perto(p.lb,p.la,dt,110);if(a!==p.a||h!==p.h||l!==p.lb){p.a=a;p.h=h;p.lb=l;mov=true}}
  for(const r of arcos){const a=perto(r.a,r.sai?0:1,dt,220);if(a!==r.a){r.a=a;mov=true}}
  if(!mov&&!loteSujo)return false;loteSujo=false;
  marcas=marcas.filter(m=>!m.sai||m.a>.01);pinos=pinos.filter(m=>!m.sai||m.a>.01);arcos=arcos.filter(r=>!r.sai||r.a>.01);
  const fm=[],ff=[];for(const m of marcas){if(m.a<=.01)continue;const c=m.rgb;if(m.feixe)ff.push(m.v[0],m.v[1],m.v[2],m.a,c[0],c[1],c[2],m.feixe);fm.push(m.v[0],m.v[1],m.v[2],m.a,c[0],c[1],c[2],m.tam,m.forma,m.h,m.pulso,m.s)}
  const fs=[];for(const p of pinos){if(p.a<=.01||!p.uv)continue;const c=p.rgb;fs.push(p.v[0],p.v[1],p.v[2],p.a,c[0],c[1],c[2],p.on?1:0,...p.uv,p.lb,p.h,p.w,32)}
  const fa=[];for(const r of arcos)fa.push(...r.va,r.alt,...r.vb,r.a,...r.rgb,r.op,r.larg,r.vel,r.rep,r.fase);
  for(const [n,d] of [['marca',fm],['feixe',ff],['sigla',fs],['arco',fa]]){cont[n]=d.length*4/lotes[n].passo;gl.bindBuffer(gl.ARRAY_BUFFER,buf[n]);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(d),gl.DYNAMIC_DRAW)}
  return mov}
function paleta(dt){let m=false;for(let i=0;i<2048;i++){const a=perto(palAt[i],palAlvo[i],dt,130);if(Math.abs(a-palAt[i])>.0005){palAt[i]=a;m=true}else palAt[i]=palAlvo[i]}
  const b=new Uint8Array(2048);for(let i=0;i<2048;i++)b[i]=Math.round(palAt[i]*255);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.bindTexture(gl.TEXTURE_2D,palTex);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,256,2,gl.RGBA,gl.UNSIGNED_BYTE,b);
  gl.bindFramebuffer(gl.FRAMEBUFFER,tintaFb);gl.viewport(0,0,TW,TW/2);gl.disable(gl.BLEND);usa('tinta');liga(0,T.id,'uId');liga(1,palTex,'uPal');gl.uniform2f(pr.u.uT,1/TW,2/TW);gl.bindVertexArray(vao.quad);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.enable(gl.BLEND);
  palSuja=m;planetaSujo=true}

/* ================= desenho ================= */
let pr=null,sol=[1,0,0],tempo=0,pulso=calmo?0:1,chega=0,giroN=0;
function usa(n){pr=P[n];gl.useProgram(pr.p)}
function liga(i,t,u){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(pr.u[u],i)}
function comum(w,h){const u=pr.u;gl.uniformMatrix4fv(u.uM,false,M);if(u.uC)gl.uniform3fv(u.uC,C);if(u.uR)gl.uniform2f(u.uR,w,h);if(u.uT)gl.uniform1f(u.uT,tempo);if(u.uD)gl.uniform1f(u.uD,dpr)}
function caixa(){ // retângulo que contém planeta e atmosfera, em coordenadas de tela
  const d2=dot(C,C),r=1.175;if(d2<=r*r*1.02)return[-1,-1,1,1];const cz=-dot(ez,C),cx=-dot(ex,C),cy=-dot(ey,C),Z=-cz;if(Z<=r)return[-1,-1,1,1];
   const f=(c,p,s)=>{const te=Math.atan2(c,Z),fi=Math.asin(Math.min(1,r/Math.hypot(c,Z))),L=1.55;return[te-fi<-L?-1:Math.tan(te-fi)*p+s,te+fi>L?1:Math.tan(te+fi)*p+s]};
  const [x0,x1]=f(cx,p0,desl[0]),[y0,y1]=f(cy,p1,desl[1]);return[clamp(x0,-1,1),clamp(y0,-1,1),clamp(x1,-1,1),clamp(y1,-1,1)]}
let escDes=1,cx4=[-1,-1,1,1];
function planeta(esc){
  const w=Math.max(1,Math.round(cv.width*esc)),h=Math.max(1,Math.round(cv.height*esc));gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  escDes=[w/fbW,h/fbH];cx4=caixa();
  if(modo==='cinema'&&!P.cinema)P.cinema=prog('planeta','#define CINEMA\n');
  gl.disable(gl.BLEND);usa(modo);const u=pr.u;gl.uniform4fv(u.uCx,cx4);gl.uniform3fv(u.uX,ex);gl.uniform3fv(u.uY,ey);gl.uniform3fv(u.uZ,ez);gl.uniform2f(u.uP,p0,p1);gl.uniform2fv(u.uS,desl);gl.uniform3fv(u.uC,C);gl.uniform3fv(u.uSol,sol);
  gl.uniform1f(u.uNuvem,.18+.52*clamp((cam.alt-.7)/1.2,0,1));gl.uniform1f(u.uChega,chega);if(u.uGiro)gl.uniform1f(u.uGiro,giroN);
  liga(0,T.dia,'uDia');liga(1,T.dados,'uDados');liga(2,tintaTex,'uTinta');if(modo==='cinema')liga(3,T.relevo,'uRelevo');gl.bindVertexArray(vao.quad);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.enable(gl.BLEND);
  linhas(w,h,esc);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)}
function quadro(){
  gl.viewport(0,0,cv.width,cv.height);gl.clearColor(.0085,.0145,.031,1);gl.clear(gl.COLOR_BUFFER_BIT);
  usa('estrela');comum(cv.width,cv.height);gl.bindVertexArray(vao.estrela);gl.drawArrays(gl.POINTS,0,modo==='cinema'?cont.estrela:2300);
  usa('copia');gl.uniform4fv(pr.u.uCx,cx4);gl.uniform2fv(pr.u.uE,escDes);liga(0,fbTex,'uF');gl.bindVertexArray(vao.quad);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  for(const [n,nv] of [['feixe',4],['arco',(N_ARCO+1)*2],['marca',4],['sigla',4]]){if(!cont[n])continue;usa(n);comum(cv.width,cv.height);if(n==='marca')gl.uniform1f(pr.u.uPulso,pulso);if(n==='sigla')liga(0,T.atlas,'uA');gl.bindVertexArray(vao[n]);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,nv,cont[n])}
}

/* ================= laço: só trabalha quando há algo para mostrar ================= */
let raf=0,tAnt=0,tDes=0,media=16,lentos=0,rapidos=0,movAte=0,nitido=true,ultAto=performance.now(),morto=false,solT=0,qps={n:0,t:0,v:0};
const pede=()=>{if(!raf&&!document.hidden&&!morto)raf=requestAnimationFrame(passo)};
const ato=()=>{ultAto=performance.now();pede()};
function passo(t){
  raf=0;if(morto)return;const parado=t-ultAto;let dt=t-tAnt;const seguido=dt<120;dt=clamp(dt,1,60);
  // ritmo: cheio em movimento; 30 q/s só com pulsos; desliga após um tempo sem uso
  const ativo=voo||arrasta||Math.abs(vel.lat)+Math.abs(vel.lng)>1e-4||Math.abs(alvo.alt-cam.alt)>.0008||giraF>.002||gira||palSuja||loteSujo||chega<1||t<movAte;
  if(!ativo&&t-tDes<31){raf=requestAnimationFrame(passo);return}
  tAnt=t;tempo=(tempo+dt/1000)%3600;let mexeu=false;
  if(voo){const k=clamp((t-voo.t0)/voo.ms,0,1),e=ease(k),s=Math.sin(voo.ang);let v=voo.b;if(s>1e-4&&voo.ang<3.1){const a=Math.sin((1-e)*voo.ang)/s,b=Math.sin(e*voo.ang)/s;v=[0,1,2].map(i=>voo.a[i]*a+voo.b[i]*b)}
    v=norm(v);cam.lat=clamp(Math.asin(clamp(v[1],-1,1))/RAD,-84,84);cam.lng=Math.atan2(v[0],v[2])/RAD;cam.alt=mix(voo.a0,voo.a1,e)+voo.sobe*Math.sin(Math.PI*e);alvo.alt=cam.alt;if(k>=1){voo=null;alvo.alt=cam.alt}mexeu=true}
  else{
    if(!arrasta&&(Math.abs(vel.lat)+Math.abs(vel.lng)>1e-4)){cam.lat=clamp(cam.lat+vel.lat*dt,-84,84);cam.lng+=vel.lng*dt;const f=Math.exp(-dt/320);vel.lat*=f;vel.lng*=f;if(Math.abs(vel.lat)+Math.abs(vel.lng)<grausPorPx()*.012)vel.lat=vel.lng=0;mexeu=true}
    if(Math.abs(alvo.alt-cam.alt)>.0008){cam.alt+=(alvo.alt-cam.alt)*(1-Math.exp(-dt/95));mexeu=true}else cam.alt=alvo.alt}
  if(arrasta)mexeu=true;
  giraF=perto(giraF,gira&&!arrasta&&!voo?1:0,dt,900);if(giraF>.002&&!voo){cam.lng+=1.7*giraF*dt/1000;mexeu=true}
  for(const i of [0,1])if(Math.abs(deslAlvo[i]-desl[i])>.0006){desl[i]+=(deslAlvo[i]-desl[i])*(1-Math.exp(-dt/180));mexeu=true;movAte=t+60}
  if(pronto&&chega<1){chega=Math.min(1,chega+dt/900);planetaSujo=true}
  if(cam.lng>180)cam.lng-=360;else if(cam.lng<-180)cam.lng+=360;
  if(t-solT>30000||!solT){solT=t;sol=norm(vec(...solAgora()));planetaSujo=true;if(modo==='cinema')giroN=(Date.now()/864e5*.9)%1}
  if(mexeu){camera();planetaSujo=true;movAte=Math.max(movAte,t+140)}
  if(mexeu||t<movAte){if(t-ultDecl>140){ultDecl=t;organiza()}}else if(ultDecl){ultDecl=0;organiza()}
  if(lote(dt))movAte=Math.max(movAte,t+40);
  if(palSuja){paleta(dt);if(palSuja)movAte=Math.max(movAte,t+40)}
  // resolução dinâmica do planeta
  if(mexeu&&seguido&&dt<200){media=media*.85+dt*.15;if(media>21){if(++lentos>5){escala=clamp(escala*.86,escMin,escMax);lentos=0;media=17}rapidos=0}else if(media<17.6){if(++rapidos>45){escala=clamp(escala*1.08,escMin,escMax);rapidos=0}lentos=0}}
  if(planetaSujo){const cheio=!mexeu;planeta(cheio?escMax:escala);nitido=cheio||escala>=escMax;planetaSujo=false}
  else if(!nitido&&t>=movAte-100){planeta(escMax);nitido=true}
  const dorme=parado>(modo==='leve'?25000:90000)&&!gira;pulso=perto(pulso,calmo||dorme?0:1,dt,500);
  quadro();tDes=t;op.aoQuadro&&op.aoQuadro(mexeu);
  qps.n++;if(t-qps.t>1000){qps.v=qps.n*1000/(t-qps.t);qps.n=0;qps.t=t}
  if(calmo&&!ativo&&!mexeu||dorme&&pulso===0&&!mexeu)return; // tudo quieto: laço desligado até a próxima ação
  pede()}
function solAgora(d=new Date()){const dia=(d-Date.UTC(d.getUTCFullYear(),0,0))/864e5,dec=-23.44*Math.cos(2*Math.PI/365*(dia+10)),b=2*Math.PI*(dia-81)/364,eot=9.87*Math.sin(2*b)-7.53*Math.cos(b)-1.5*Math.sin(b),h=d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600;
  return[dec,((-15*(h-12+eot/60)+540)%360)-180]}

/* ================= interação ================= */
let arrasta=null;const dedos=new Map();let pin=0;
const acha=(x,y,folga=0)=>{let m=null,d0=1e9;
  for(const p of pinos){if(p.a<.3||p.lb<.5||!visivel(p.v))continue;const s=projeta(p.v);if(s&&Math.abs(x-s[0])<p.w/2+folga&&y<s[1]+4+folga&&y>s[1]-30-folga){const d=Math.abs(x-s[0])*.3+(p.on?-20:0);if(d<d0){d0=d;m=p}}}
  for(const p of marcas){if(p.a<.25||!visivel(p.v))continue;const s=projeta(p.v);if(!s)continue;const d=Math.hypot(x-s[0],y-s[1]),r=Math.max(p.tam*1.5,p.forma===3?7:11)+folga;if(d<r&&d-(p.forma===3?0:4)<d0){d0=d-(p.forma===3?0:4);m=p}}
  return m};
const paisEm=(x,y)=>{const g=raio(x,y);if(!g)return null;if(!idCPU)return{};const i=Math.min(2047,Math.floor((g.lng+180)/360*2048)),j=Math.min(1023,Math.floor((90-g.lat)/180*1024));return{nome:nomes[idCPU[j*2048+i]]||'',...g}};
cv.style.touchAction='none';
cv.addEventListener('pointerdown',e=>{if(e.button>0)return;try{cv.setPointerCapture(e.pointerId)}catch(_){}dedos.set(e.pointerId,[e.clientX,e.clientY]);voo=null;alvo.alt=cam.alt;vel.lat=vel.lng=0;
  if(dedos.size===1)arrasta={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),t0:performance.now(),mov:0};else{pin=0;if(arrasta)arrasta.mov=99}op.aoTocar&&op.aoTocar();ato()});
cv.addEventListener('pointermove',e=>{ultAto=performance.now();
  if(!dedos.has(e.pointerId)){if(e.pointerType==='mouse')pairar(e.clientX,e.clientY);return pede()}
  dedos.set(e.pointerId,[e.clientX,e.clientY]);
  if(dedos.size===2){const [a,b]=[...dedos.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pin)alvo.alt=cam.alt=clamp(cam.alt*pin/d,ALT0,ALT1);pin=d;planetaSujo=true;const g=[...dedos.values()][0];if(arrasta){arrasta.x=g[0];arrasta.y=g[1]}return pede()}
  if(!arrasta)return;const dx=e.clientX-arrasta.x,dy=e.clientY-arrasta.y,t=performance.now(),dt=Math.max(1,t-arrasta.t);arrasta.mov+=Math.abs(dx)+Math.abs(dy);if(arrasta.mov<4)return;
  const g=grausPorPx(),dl=-dx*g/Math.max(Math.cos(cam.lat*RAD),.35),da=dy*g;cam.lng+=dl;cam.lat=clamp(cam.lat+da,-84,84);const k=1-Math.exp(-dt/45);vel.lng=mix(vel.lng,dl/dt,k);vel.lat=mix(vel.lat,da/dt,k);arrasta.x=e.clientX;arrasta.y=e.clientY;arrasta.t=t;cv.style.cursor='grabbing';dica(null);pede()});
const solta=e=>{if(!dedos.delete(e.pointerId))return;pin=0;if(dedos.size){const g=[...dedos.values()][0];if(arrasta){arrasta.x=g[0];arrasta.y=g[1]}return}
  const a=arrasta;arrasta=null;cv.style.cursor='';dica(null);if(!a)return;if(performance.now()-a.t>70)vel.lat=vel.lng=0;if(calmo)vel.lat=vel.lng=0;
  if(e.type==='pointerup'&&a.mov<7&&performance.now()-a.t0<600){vel.lat=vel.lng=0;const m=acha(e.clientX,e.clientY,e.pointerType==='touch'?8:0);if(m)op.aoClicar&&op.aoClicar(m);else{const p=paisEm(e.clientX,e.clientY);if(p&&p.nome)op.aoPais&&op.aoPais(p.nome);else op.aoVazio&&op.aoVazio()}}
  op.aoSoltar&&op.aoSoltar();ato()};
cv.addEventListener('pointerup',solta);cv.addEventListener('pointercancel',solta);
cv.addEventListener('wheel',e=>{e.preventDefault();voo=null;const d=clamp(e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?300:1),-240,240);alvo.alt=clamp(alvo.alt*Math.exp(d*(e.ctrlKey?.008:.0016)),ALT0,ALT1);op.aoTocar&&op.aoTocar();op.aoSoltar&&op.aoSoltar();ato()},{passive:false});
cv.addEventListener('contextmenu',e=>{e.preventDefault();op.aoDireito&&op.aoDireito()});
cv.addEventListener('pointerleave',()=>dica(null));
let hx=0,hy=0,hT=0;
function pairar(x,y){hx=x;hy=y;if(hT)return;hT=requestAnimationFrame(()=>{hT=0;if(arrasta)return;const m=acha(hx,hy);if(m)return dica(m,hx,hy);if(cam.alt<4){const p=paisEm(hx,hy);if(p&&p.nome)return dica({pais:p.nome},hx,hy)}dica(null)})}
function dica(m,x,y){const s=m&&m.id||null;if(s!==sobre){sobre=s;loteSujo=true;pede()}if(!arrasta)cv.style.cursor=m?'pointer':'';op.aoPairar&&op.aoPairar(m,x,y)}
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0}else ato()});
new ResizeObserver(()=>{mede();camera()}).observe(cv.parentNode);
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();morto=true;cancelAnimationFrame(raf);raf=0});
cv.addEventListener('webglcontextrestored',()=>{morto=false;carregado={};LIN.leve=LIN.cinema=null;atlasCh='';P={};criaRecursos();mede();camera();palSuja=loteSujo=true;atlas();carrega().catch(()=>{});pede()});

criaRecursos();mede();camera();
const inicio=carrega();
return{
  pronto:inicio,camera:cam,projeta(la,ln){const v=vec(la,ln,1.004),s=projeta(v);return s?{x:s[0],y:s[1],frente:dot(vec(la,ln),C)>1.02}:null},
  marcas(l){for(const m of l)m.rgb=rgb(m.cor);marcas=funde(marcas,l);loteSujo=true;pede()},
  pinos(l){for(const m of l)m.rgb=rgb(m.cor);pinos=funde(pinos,l);atlas();organiza();pede()},
  arcos(l){const k=a=>a.de+'>'+a.para+a.cor+a.larg,m=new Map(arcos.map(a=>[a.k,a]));const nv=l.map(a=>{const c=k(a),o=m.get(c);if(o){m.delete(c);o.sai=false;return o}return{k:c,va:vec(...a.de),vb:vec(...a.para),alt:a.alto??Math.min(.45,Math.acos(clamp(dot(vec(...a.de),vec(...a.para)),-1,1))*.28),rgb:rgb(a.cor),op:a.op??1,larg:a.larg||1.6,vel:a.vel||.45,rep:a.rep||1,fase:Math.random(),a:0}});
    arcos=nv.concat([...m.values()].map(o=>Object.assign(o,{sai:true})));loteSujo=true;pede()},
  /* tinta: Map nome -> {cor,fundo,linha}; foco: nome do país selecionado */
  tinta(mp,foco){palAlvo.fill(0);for(let i=1;i<256;i++){const n=nomes[i],t=mp.get(n);let c=t?rgb(t.cor):[.72,.8,.95],f=t?t.fundo:0,l=t?t.linha:.2;palAlvo.set([c[0],c[1],c[2],f],i*4);palAlvo.set([c[0],c[1],c[2],l],1024+i*4);if(n&&n===foco){palAlvo.set([1,1,1,.2],i*4);palAlvo.set([1,1,1,1],1024+i*4)}}
    palAlvo.set([.72,.8,.95,.0],1024);palSuja=true;pede()},
  nomesProntos:()=>nomes.length>1,
  voa,gira(v){gira=v&&!calmo;pede()},girando:()=>gira,
  zoom(f){voo=null;alvo.alt=clamp(alvo.alt*f,ALT0,ALT1);ato()},desloca(x,y){deslAlvo=[x,y];movAte=performance.now()+400;pede()},
  modo(m){if(m===modo)return;modo=m;gl.deleteTexture(tintaTex);TW=m==='cinema'?2048:1024;tintaTex=tex(TW,TW/2,gl.RGBA8,gl.RGBA,gl.LINEAR,null,true);gl.bindFramebuffer(gl.FRAMEBUFFER,tintaFb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tintaTex,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    escala=1;mede();camera();palSuja=loteSujo=true;atlas();organiza();carrega().catch(()=>{});ato()},
  acorda:ato,estado:()=>({qps:Math.round(qps.v),escala:+escala.toFixed(2),escMin,escMax,modo,W,H,dpr,marcas:cont.marca,siglas:cont.sigla,linhas:cont.linha})
}}
