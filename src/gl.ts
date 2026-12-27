// A tiny WebGL2 renderer. Every solid in the game is one of two rounded-box meshes drawn
// with instancing, plus the cable tube. A frame is a shadow pass, sky and sea, their mirror image, then the scene.
import type { RGB, Sky } from './worlds.ts';

const STRIDE = 17, MAX = 1100, MAX_ARC = 160;
// Skies are painted once per device into a panorama, then shared by the background, the sea and every reflection.
const DIR = `
vec2 dirUV(vec3 d){return vec2(atan(d.x,-d.z)/6.2831853+.5,sqrt(asin(clamp(d.y,0.,1.))/1.5707963));}`;
const FULL = `#version 300 es
out vec2 uv; void main(){uv=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; gl_Position=vec4(uv*2.-1.,.99999,1.);}`;
const BAKE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec3 uHor,uMid,uZen,uSun,uLit,uDark,uGlow; uniform float uCloud,uSide,uAurora;
float h(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*43.7);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*no(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
void main(){
  float az=(uv.x-.5)*6.2831853, el=uv.y*uv.y*1.5707963;
  vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el)); float e=d.y, c=max(dot(d,uSun),0.);
  float near=pow(dot(normalize(d.xz),normalize(uSun.xz))*.5+.5,1.6);
  vec3 s=mix(uHor,uMid,smoothstep(0.,.2,e)); s=mix(s,uZen,smoothstep(.1,.62,e));
  s=mix(s,mix(s*vec3(.5,.45,.62)+uZen*.16,s,near),uSide);
  s+=uGlow*(pow(c,7.)*.2+pow(c,60.)*.35);
  // clouds on a flat layer overhead, so they compress toward the horizon like real ones
  vec2 p=d.xz/(e+.09)*vec2(.62,1.15)+3.7, sd=normalize(uSun.xz)*.32;
  vec2 q=p+vec2(fb(p*.7),fb(p*.7+5.2))*1.3;
  float a=fb(q), b=fb(q+sd), cov=smoothstep(uCloud,uCloud+.2,a)*smoothstep(.012,.09,e);
  float lit=clamp(.42+(a-b)*4.2,0.,1.)*mix(1.,.3+.7*near,uSide);
  s=mix(s,mix(uDark,uLit,lit),cov*.88);
  // thin high streaks catch the last light
  float w=fb(vec2(p.x*.5-p.y*.2,p.y*2.6)+20.); s=mix(s,uLit,smoothstep(.52,.8,w)*.42*mix(.6,near,uSide)*smoothstep(.05,.3,e));
  if(uAurora>0.){ // curtains: a wandering line with rays rising from it
    for(int i=0;i<3;i++){ float k=float(i), base=.07+k*.07+.09*fb(vec2(cos(az),sin(az))*(1.3+k*.5)+k*9.);
      float up=e-base, ray=.35+.65*no(vec2(az*26.+k*31.+fb(d.xz*3.)*5.,k)); float a2=smoothstep(-.008,.02,up)*exp(-max(up,0.)*(7.+k*2.))*ray;
      s+=mix(vec3(.1,.95,.55),vec3(.5,.25,.9),clamp(up*4.,0.,1.))*a2*.5*(.35+.65*fb(vec2(cos(az),sin(az))*2.+k*4.)*1.4); } }
  o=vec4(clamp(s,0.,1.),1.);
}`;
const BACK = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec3 uR,uU,uF,uEye,uSun,uSeaC,uNR,uNF,uGlow,uDisk,uNumC; uniform float uStars,uMoon,uT; uniform sampler2D uSkyA,uSkyB,uNum; uniform float uMix,uYaw,uH,uHot,uLod,uPh[6];
uniform vec4 uGX,uGW,uGI;
${DIR}
vec3 env(vec3 d,float l){vec2 t=dirUV(d);t.x+=uYaw;vec3 c=textureLod(uSkyB,t,l).rgb;return uMix<1.?mix(textureLod(uSkyA,t,l).rgb,c,uMix):c;}
float num(vec3 d,float l){ // the battery number, standing on the horizon
  float f=dot(d,uNF); if(f<=0.)return 0.;
  vec2 p=vec2(dot(d,uNR),d.y)/f/uH; if(p.y<-.02||p.y>1.05)return 0.;
  for(int i=0;i<4;i++){ float x=p.x-uGX[i]; if(uGW[i]>0.&&x>=0.&&x<uGW[i]){ float g=uGI[i];
    vec2 c=vec2(mod(g,6.),floor(g/6.)); return textureLod(uNum,(c+vec2((x+.04)/1.14,1.-(p.y+.09)/1.14))/vec2(6.,2.),l).r; } }
  return 0.;
}
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float stars(vec3 d){vec3 q=d*95.,i=floor(q),f=fract(q)-.5;float h=h3(i);if(h<.9)return 0.;
  vec3 o=(vec3(h3(i+7.),h3(i+13.),h3(i+29.))-.5)*.5;return smoothstep(.24,.03,length(f-o))*(.25+(h-.9)*9.)*(.75+.25*sin(uT*2.5+h*900.));}
void main(){
  vec3 d=normalize(uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU), c;
  vec3 nc=mix(uNumC,vec3(.18,.82,.35)+.08*uNumC,uHot);
  if(d.y>0.){
    c=env(d,0.);
    float s=dot(d,uSun); 
    if(uStars>0.)c+=stars(d)*uStars*smoothstep(.01,.12,d.y)*(1.-smoothstep(.12,.5,dot(c,vec3(.4))));
    float disk=smoothstep(.99905,.9993,s); vec3 face=uDisk;
    if(uMoon>0.&&disk>0.){vec3 m=(d-uSun*s)*24.;float sp=smoothstep(.35,.1,length(m-vec3(.25,.3,0.)))+smoothstep(.3,.08,length(m-vec3(-.35,.05,0.)))+smoothstep(.26,.05,length(m-vec3(.05,-.4,0.)));face*=1.-.14*min(sp,1.)*uMoon;}
    c=mix(c,max(face,c*(1.-uMoon)),disk)+uGlow*pow(max(s,0.),420.)*.45*(1.-disk);
    float a=num(d,uLod); c=mix(c,nc,smoothstep(.2,.8,a)*.97);
  } else {
    float t=(uEye.y+7.)/max(-d.y,.0025); vec2 p=uEye.xz+d.xz*t; float far=exp(-t*.0075);
    // six travelling waves, analytic slope
    vec2 g=vec2(0.);
    g+=vec2(.2,.98)*cos(dot(p,vec2(.05,.26))+uPh[0])*.05; g+=vec2(-.5,.86)*cos(dot(p,vec2(-.28,.47))+uPh[1])*.05;
    g+=vec2(.7,.7)*cos(dot(p,vec2(.77,.81))+uPh[2])*.045; g+=vec2(-.8,.6)*cos(dot(p,vec2(-1.36,1.13))+uPh[3])*.04*far;
    g+=vec2(.4,.9)*cos(dot(p,vec2(1.12,2.35))+uPh[4])*.035*far; g+=vec2(-.3,.95)*cos(dot(p,vec2(-1.7,3.6))+uPh[5])*.03*far;
    g*=mix(.32,1.,far);
    vec3 n=normalize(vec3(-g.x,1.,-g.y)), r=reflect(d,n); r.y=abs(r.y)+.004;
    float fr=.05+.95*pow(1.-max(dot(-d,n),0.),4.);
    c=mix(uSeaC,env(r,1.5)*.86,clamp(fr*.95+.1,0.,1.));
    c=mix(c,nc*.9,smoothstep(.1,.9,num(r,uLod+2.2*(1.-far)+.6))*(.28+.5*fr));
    float s=max(dot(r,uSun),0.); c+=mix(uGlow,uDisk,.35)*(pow(s,900.)*1.5+pow(s,60.)*.16);
    c=mix(env(vec3(d.x,.004,d.z),1.),c,smoothstep(0.,.03,-d.y)*.55+.45);
  }
  o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)/255.,1.);
}`;
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aN; layout(location=1) in vec3 aC;
layout(location=2) in vec4 i0; // theta radius z kind
layout(location=3) in vec4 i1; // scale, corner radius
layout(location=4) in vec4 i2; // rgb, glow (negative = metal)
layout(location=5) in vec4 i3; // quaternion
layout(location=6) in float i4; // x offset
uniform mat4 uVP,uLight; uniform vec2 uBend; uniform float uRoll,uPulse,uMirror,uTime;
out vec3 vN; out vec3 vP; out vec4 vCol; out vec3 vL; out vec3 vS; flat out float vKind;
vec2 rot(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(v.x*c+v.y*s,-v.x*s+v.y*c);}
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){
  vec3 n=aN,p; float a=i0.x+uRoll; vL=vec3(0.);
  if(i0.w>1.5){ // cable
    float z=aC.z; float sw=1.+.13*exp(-pow((mod(z+uPulse,46.)-23.)/3.,2.));
    p=vec3(aN.xy*i0.y*sw,z); vL=vec3(aC.x,z,0.);
  } else {
    vec3 l=aC*(i1.xyz*.5-i1.w)+aN*i1.w;
    if(i0.w>.5){ a+=l.x/1.9; p=vec3(0.,i0.y+l.y,i0.z+l.z); vL=vec3(0.,l.y,0.); }
    else { l=qr(i3,l); n=qr(i3,n); p=vec3(i4+l.x,i0.y+l.y,i0.z+l.z); }
  }
  p.xy=rot(p.xy,a); n.xy=rot(n.xy,a);
#ifdef SHADOW
  gl_Position=uLight*vec4(p,1.);
#else
  vP=p; vN=n; vCol=i2; vKind=i0.w; vS=(uLight*vec4(p+n*.05,1.)).xyz*.5+.5;
  float d=max(0.,abs(p.z)-3.); p.xy+=uBend*d*d;
  if(uMirror>.5){ p.y=-14.-p.y; p.x+=sin(p.z*1.3+p.y*2.1+uTime*2.2)*.2+sin(p.y*4.7-uTime*3.1)*.12; }
  gl_Position=uVP*vec4(p,1.);
#endif
}`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vN; in vec3 vP; in vec4 vCol; in vec3 vL; in vec3 vS; flat in float vKind;
uniform vec3 uEye,uAmb,uSunC,uGnd,uL,uC1,uC2; uniform float uScroll,uFar,uMirror,uShadow,uMix,uYaw;
uniform sampler2D uSkyA,uSkyB; uniform sampler2DShadow uMap;
out vec4 o;
${DIR}
vec3 env(vec3 d,float l){float k=smoothstep(-.12,.06,d.y);d.y=abs(d.y);vec2 t=dirUV(normalize(d));t.x+=uYaw;vec3 c=textureLod(uSkyB,t,l).rgb;
  if(uMix<1.)c=mix(textureLod(uSkyA,t,l).rgb,c,uMix);return c*mix(vec3(.42,.36,.46),vec3(1.),k);}
float shadow(){
  if(uShadow<.5)return 1.; vec3 s=vS; if(s.z>1.||any(lessThan(s.xy,vec2(.01)))||any(greaterThan(s.xy,vec2(.99))))return 1.;
  s.z-=.0016; const float e=.7/1024.;
  return .25*(texture(uMap,s+vec3(-e,-e,0.))+texture(uMap,s+vec3(e,-e,0.))+texture(uMap,s+vec3(-e,e,0.))+texture(uMap,s+vec3(e,e,0.)));
}
void main(){
  vec3 n=normalize(vN), v=normalize(uEye-vP); vec3 c=vCol.rgb; float gloss=.05,lod=3.6,dist=length(uEye-vP),glow=max(vCol.a,0.),metal=max(-vCol.a,0.);
  if(vKind>1.5){
    float u=vL.x/6.28318, z=vL.y-uScroll, fade=1.-smoothstep(25.,75.,dist);
    float a=sin(u*6.28318*9.+z*3.2), b=sin(u*6.28318*9.-z*3.2), braid=smoothstep(-.25,.25,a*b);
    c=mix(uC1,uC2,braid*.38*fade+.19*(1.-fade));
    float line=abs(fract(u+.75)-.5)*2.; c=mix(c,uC2*.82,smoothstep(.035,.02,min(line,1.-line)));
    float ring=abs(fract(z/11.)-.5)*11., rg=smoothstep(.34,.26,ring)*(1.-smoothstep(50.,110.,dist)); c=mix(c,uC2*.55,rg);
    gloss=.075+rg*.3; lod=2.6;
  } else if(vKind>.5){ c*=mix(.62,1.,smoothstep(-.6,.5,vL.y)); gloss=.1; lod=1.8; }
  float nl=dot(n,uL), nv=max(dot(n,v),0.);
  float sh=nl>0.?shadow():1.;
  vec3 light=mix(uGnd,uAmb,n.y*.5+.5)+uSunC*(max(nl,0.)*sh+max(nl*.5+.5,0.)*.16);
  vec3 col=c*light;
  if(uMirror<.5){
    float fr=gloss+(1.-gloss)*pow(1.-nv,5.)*.75; vec3 e=env(reflect(-v,n),metal>0.?1.:lod);
    col=mix(col,mix(e,e*c*1.25,metal),mix(fr,.85,metal));
    col+=uSunC*pow(max(dot(n,normalize(uL+v)),0.),60.)*.5*sh;
  }
  col=mix(col,c*1.1,glow);
  float f=1.-smoothstep(uFar*.52,uFar,dist);
  if(uMirror>.5){ col=col*.62; f*=.5*(.72+.28*sin(vP.y*9.+vP.z*1.7)); }
  o=vec4(min(col,1.)*f,f);
}`;
const NIL = `#version 300 es
precision lowp float; void main(){}`;

const AZ = -0.2; // the sun sits a little left of the track
export interface Frame {
  eye: number[]; look: number[]; fov: number; up: number;
  bend: [number, number]; roll: number; pulse: number; scroll: number; time: number; dist: number;
  amb: RGB; sun: RGB; gnd: RGB; sea: RGB; c1: RGB; c2: RGB; sunEl: number; high: number; glow: RGB; disk: RGB; num: RGB; stars: number; moon: number; text: string; bump: number; hot: number; casters: number;
}
export interface Quat { x: number; y: number; z: number; w: number }
export const Q0: Quat = { x: 0, y: 0, z: 0, w: 1 };

function boxMesh(oct: number, mid: number) {
  const list = (m: number) => {
    const out: [number, number][] = [];
    for (let i = 0; i <= oct; i++) out.push([Math.tan((-1 + i / oct) * Math.PI / 4), -1]);
    for (let i = 1; i < m; i++) out.push([0, -1 + (2 * i) / m]);
    for (let i = 0; i <= oct; i++) out.push([Math.tan((i / oct) * Math.PI / 4), 1]);
    return out;
  };
  const v: number[] = [], idx: number[] = [], short = list(1), long = list(mid);
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const u = (ax + 1) % 3, w = (ax + 2) % 3;
    const U = u === 0 ? long : short, W = w === 0 ? long : short, base = v.length / 6;
    for (const [pu, cu] of U) for (const [pw, cw] of W) {
      const n = [0, 0, 0], c = [0, 0, 0];
      n[ax] = s; n[u] = pu; n[w] = pw; c[ax] = s; c[u] = cu; c[w] = cw;
      const l = Math.hypot(n[0], n[1], n[2]);
      v.push(n[0] / l, n[1] / l, n[2] / l, c[0], c[1], c[2]);
    }
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < W.length - 1; j++) {
      const a = base + i * W.length + j, b = a + W.length;
      if (s > 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
  }
  return { v, idx };
}
function tubeMesh(z0: number, z1: number, nz: number, nr: number) {
  const v: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= nr; j++) {
    const a = (j / nr) * Math.PI * 2;
    v.push(Math.sin(a), Math.cos(a), 0, a, 0, z0 + ((z1 - z0) * i) / nz);
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nr; j++) {
    const a = i * (nr + 1) + j, b = a + nr + 1;
    idx.push(a, a + 1, b + 1, a, b + 1, b);
  }
  return { v, idx };
}

class Batch {
  data: Float32Array; n = 0; vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; cap: number;
  constructor(gl: WebGL2RenderingContext, mesh: { v: number[]; idx: number[] }, cap: number) {
    this.cap = cap; this.data = new Float32Array(cap * STRIDE); this.count = mesh.idx.length;
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.v), gl.STATIC_DRAW);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.idx), gl.STATIC_DRAW);
    this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, i === 4 ? 1 : 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.bindVertexArray(null);
  }
  put(th: number, r: number, z: number, kind: number, sx: number, sy: number, sz: number, rad: number,
    c: RGB, glow: number, q: Quat, x: number) {
    if (this.n >= this.cap) return;
    const d = this.data; let o = this.n++ * STRIDE;
    d[o++] = th; d[o++] = r; d[o++] = z; d[o++] = kind; d[o++] = sx; d[o++] = sy; d[o++] = sz; d[o++] = rad;
    d[o++] = c[0]; d[o++] = c[1]; d[o++] = c[2]; d[o++] = glow; d[o++] = q.x; d[o++] = q.y; d[o++] = q.z; d[o++] = q.w; d[o] = x;
  }
  upload(gl: WebGL2RenderingContext) {
    if (!this.n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * STRIDE);
  }
  draw(gl: WebGL2RenderingContext, n = this.n) {
    if (!n) return;
    gl.bindVertexArray(this.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, n);
  }
}

export const CABLE_R = 1.15;
const FAR = 150, SKY_W = 2048, SKY_H = 512, STRIPS = 16, MAP = 1024, CELL = 340;
const GLYPHS = '0123456789%';
const WAVES = [[0.26, 0.9], [0.47, 1.2], [0.81, 1.7], [1.13, 2.1], [2.35, 2.9], [3.6, 3.7]];
interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
/** Effects step down one at a time, cheapest loss first, only if a device can't hold its frame rate. */
export const LEVELS = [
  { res: 1, mirror: true, shadow: true }, { res: 0.85, mirror: true, shadow: true }, { res: 0.8, mirror: false, shadow: true },
  { res: 0.68, mirror: false, shadow: true }, { res: 0.62, mirror: false, shadow: false }, { res: 0.5, mirror: false, shadow: false },
];

export class Renderer {
  gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; box!: Batch; arc!: Batch; tube!: Batch;
  level = 0; aspect = 1; ready = false;
  private solid!: Prog; private depth!: Prog; private back!: Prog; private bake!: Prog;
  private skies: WebGLTexture[] = []; private cur = 0; private mix = 1; private sky?: Sky;
  private map!: WebGLTexture; private mapFbo!: WebGLFramebuffer; private skyFbo!: WebGLFramebuffer; private num!: WebGLTexture; private empty!: WebGLVertexArrayObject;
  private adv = new Float32Array(GLYPHS.length).fill(0.6);
  private vp = new Float32Array(16); private light = new Float32Array(16); private L = new Float32Array(3); private ph = new Float32Array(6);
  private gx = new Float32Array(4); private gw = new Float32Array(4); private gi = new Float32Array(4);
  private ax = { rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: -1 };
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no-webgl2');
    this.gl = gl; this.init();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.resize(); });
  }
  private program(vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (import.meta.env.DEV && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    const u: Prog['u'] = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  private texture(unit: number, wrap: number, min: number) {
    const gl = this.gl, t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }
  private init() {
    const gl = this.gl;
    this.solid = this.program(VS, FS); this.depth = this.program(VS.replace('300 es', '300 es\n#define SHADOW'), NIL);
    this.back = this.program(FULL, BACK); this.bake = this.program(FULL, BAKE);
    this.box = new Batch(gl, boxMesh(3, 1), MAX); this.arc = new Batch(gl, boxMesh(2, 30), MAX_ARC);
    this.tube = new Batch(gl, tubeMesh(FAR, -FAR - 10, 200, 36), 1); this.empty = gl.createVertexArray()!;
    this.skies = [0, 1].map((i) => {
      const t = this.texture(i, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 8, gl.RGBA8, SKY_W, SKY_H); return t;
    });
    this.skyFbo = gl.createFramebuffer()!;
    this.map = this.texture(3, gl.CLAMP_TO_EDGE, gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, MAP, MAP);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.mapFbo = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.mapFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.map, 0); gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.num = this.texture(2, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR); this.glyphs();
    gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
    for (const { p, u } of [this.solid, this.back]) {
      gl.useProgram(p); gl.uniform1i(u.uSkyA, 0); gl.uniform1i(u.uSkyB, 1); if (u.uNum) gl.uniform1i(u.uNum, 2); if (u.uMap) gl.uniform1i(u.uMap, 3);
    }
    this.ready = true;
    if (this.sky) { this.stale = true; this.paint(this.sky); }
  }
  /** Rasterise the ten digits and % once. Call again when the display font has loaded. */
  glyphs() {
    const c = document.createElement('canvas'); c.width = CELL * 6; c.height = CELL * 2;
    const g = c.getContext('2d')!, px = CELL / 1.14 / 0.76; g.font = `${px}px Bagel, system-ui`; g.fillStyle = '#fff';
    const cap = px * 0.76;
    [...GLYPHS].forEach((ch, i) => {
      const m = g.measureText(ch), k = cap / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), w = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * k;
      const x = (i % 6) * CELL + CELL * 0.04 / 1.14, y = Math.floor(i / 6) * CELL + CELL * 1.05 / 1.14;
      const fit = Math.min(1, cap / w); this.adv[i] = (w * fit) / cap; // each glyph fills the cap height exactly
      g.save(); g.translate(x, y); g.scale(k * fit, k); g.fillText(ch, m.actualBoundingBoxLeft, -m.actualBoundingBoxDescent); g.restore();
    });
    const gl = this.gl; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.num);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** Paint a new evening off screen, a strip per frame so nothing hitches, then cross-fade to it. */
  paint(s: Sky) {
    if (this.sky === s && !this.stale) return;
    const now = !this.sky || this.stale; this.sky = s; if (!this.ready) return;
    this.stale = false; this.mix = 1; this.strip = 0;
    if (now) while (this.strip >= 0) this.bakeStrip(STRIPS);
  }
  private strip = -1; private stale = false;
  private bakeStrip(n: number) {
    const gl = this.gl, { p, u } = this.bake, s = this.sky!, t = this.skies[1 - this.cur], h = SKY_H / STRIPS;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, SKY_W, SKY_H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, this.strip * h, SKY_W, h * n);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p); gl.bindVertexArray(this.empty);
    gl.uniform3fv(u.uHor, s.hor); gl.uniform3fv(u.uMid, s.mid); gl.uniform3fv(u.uZen, s.zen); gl.uniform1f(u.uCloud, s.cloud);
    gl.uniform3fv(u.uLit, s.lit); gl.uniform3fv(u.uDark, s.dark); gl.uniform3fv(u.uGlow, s.glow); gl.uniform1f(u.uSide, s.side); gl.uniform1f(u.uAurora, s.aurora);
    gl.uniform3f(u.uSun, Math.sin(AZ) * Math.cos(s.el), Math.sin(s.el), -Math.cos(AZ) * Math.cos(s.el));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.strip += n; if (this.strip < STRIPS) return;
    this.strip = -1; this.mix = n === STRIPS ? 1 : 0;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.skies[this.cur]); this.cur = 1 - this.cur;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
  }
  resize() {
    // sharp on small screens, but never more than 2.6 million pixels a frame
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (innerWidth * innerHeight))) * LEVELS[this.level].res;
    const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.aspect = w / h; this.gl.viewport(0, 0, w, h);
  }
  /** Orthographic sun view over the stretch of track you can read shadows on. */
  private lightMatrix(high: number) {
    let x = -0.4, y = high, z = -0.68; const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; this.L.set([x, y, z]);
    const h = Math.hypot(z, x), ax = z / h, az = -x / h; // cross(up, L)
    const bx = y * az, by = z * ax - x * az, bz = -y * ax, m = this.light, cz = -17, sx = 1 / 15, sy = 1 / 24, sz = -1 / 40;
    const put = [ax * sx, bx * sy, x * sz, 0, 0, by * sy, y * sz, 0, az * sx, bz * sy, z * sz, 0,
      -az * cz * sx, -bz * cz * sy, -z * cz * sz, 1]; m.set(put);
  }
  render(f: Frame, dt: number) {
    const gl = this.gl, q = LEVELS[this.level], { box, arc, tube } = this;
    if (!this.ready) { box.n = arc.n = 0; return; }
    if (this.strip >= 0) this.bakeStrip(1); else this.mix = Math.min(1, this.mix + dt * 1.6);
    this.camera(f); this.lightMatrix(f.high);
    tube.put(0, CABLE_R, 0, 2, 1, 1, 1, 0, f.c1, 0, Q0, 0);
    box.upload(gl); arc.upload(gl); tube.upload(gl);
    const world = (u: Prog['u']) => { gl.uniform1f(u.uRoll, f.roll); gl.uniform1f(u.uPulse, f.pulse); gl.uniformMatrix4fv(u.uLight, false, this.light); };

    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (q.shadow) { // 1. what the sun sees
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.mapFbo); gl.viewport(0, 0, MAP, MAP); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth.p); world(this.depth.u); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      arc.draw(gl); box.draw(gl, f.casters); tube.draw(gl);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const yaw = f.bend[0] * 17; this.background(f, yaw); // 2. sky, number, sea

    const { p, u } = this.solid; gl.useProgram(p); world(u);
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform2f(u.uBend, f.bend[0], f.bend[1]);
    gl.uniform1f(u.uFar, FAR); gl.uniform1f(u.uScroll, f.scroll); gl.uniform1f(u.uTime, f.time); gl.uniform1f(u.uMix, this.mix); gl.uniform1f(u.uYaw, yaw - this.az());
    gl.uniform1f(u.uShadow, q.shadow ? 1 : 0); gl.uniform3f(u.uEye, f.eye[0], f.eye[1], f.eye[2]); gl.uniform3fv(u.uL, this.L);
    gl.uniform3fv(u.uAmb, f.amb); gl.uniform3fv(u.uSunC, f.sun); gl.uniform3fv(u.uGnd, f.gnd); gl.uniform3fv(u.uC1, f.c1); gl.uniform3fv(u.uC2, f.c2);
    gl.enable(gl.BLEND);
    if (q.mirror) { // 3. the track, upside down in the water
      gl.uniform1f(u.uMirror, 1); gl.frontFace(gl.CW); arc.draw(gl); box.draw(gl, f.casters); tube.draw(gl); gl.frontFace(gl.CCW);
    }
    gl.uniform1f(u.uMirror, 0); arc.draw(gl); box.draw(gl); tube.draw(gl); // 4. the real thing
    box.n = arc.n = tube.n = 0;
  }
  /** The sunset stays ahead of the camera whichever way it looks. */
  private az() { return Math.atan2(this.ax.fx, -this.ax.fz) / (Math.PI * 2); }
  private background(f: Frame, yaw: number) {
    const gl = this.gl, { p, u } = this.back, a = this.ax, t = Math.tan(f.fov / 2), k = t * this.aspect;
    gl.useProgram(p); gl.bindVertexArray(this.empty); gl.depthMask(false);
    gl.uniform3f(u.uR, a.rx * k, a.ry * k, a.rz * k); gl.uniform3f(u.uU, a.ux * t, a.uy * t, a.uz * t); gl.uniform3f(u.uF, a.fx, a.fy, a.fz);
    gl.uniform3f(u.uEye, f.eye[0], f.eye[1], f.eye[2]); gl.uniform3fv(u.uSeaC, f.sea); gl.uniform1f(u.uMix, this.mix); gl.uniform1f(u.uHot, f.hot);
    gl.uniform3fv(u.uGlow, f.glow); gl.uniform3fv(u.uDisk, f.disk); gl.uniform3fv(u.uNumC, f.num); gl.uniform1f(u.uStars, f.stars); gl.uniform1f(u.uMoon, f.moon); gl.uniform1f(u.uT, f.time);
    const h = Math.hypot(a.fx, a.fz), nx = a.fx / h, nz = a.fz / h, view = Math.atan2(a.fx, -a.fz), sa = AZ + view - yaw * Math.PI * 2, ce = Math.cos(f.sunEl);
    gl.uniform1f(u.uYaw, yaw - view / (Math.PI * 2));
    gl.uniform3f(u.uSun, Math.sin(sa) * ce, Math.sin(f.sunEl), -Math.cos(sa) * ce); gl.uniform3f(u.uNF, nx, 0, nz); gl.uniform3f(u.uNR, -nz, 0, nx);
    WAVES.forEach(([kz, w], i) => { this.ph[i] = (f.time * w - f.dist * kz) % (Math.PI * 2); }); gl.uniform1fv(u.uPh, this.ph);
    // size the number to the sky it has: up to the header, never wider than the screen
    let w = 0; this.gw.fill(0);
    for (let i = 0; i < f.text.length && i < 4; i++) { const g = GLYPHS.indexOf(f.text[i]); this.gi[i] = g; this.gw[i] = this.adv[g]; this.gx[i] = w; w += this.adv[g] + 0.035; }
    const pitch = Math.asin(a.fy), top = Math.tan(f.fov / 2 - 0.02 + pitch), H = Math.max(0.05, Math.min(top * (this.aspect < 0.8 ? 0.66 : 0.8), (k * 1.8) / w)) * f.bump;
    for (let i = 0; i < 4; i++) this.gx[i] -= w / 2;
    gl.uniform1f(u.uH, H); gl.uniform1f(u.uLod, Math.max(0, Math.log2((CELL * t * 2) / (H * this.canvas.height)))); gl.uniform4fv(u.uGX, this.gx); gl.uniform4fv(u.uGW, this.gw); gl.uniform4fv(u.uGI, this.gi);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
  }
  private camera(f: Frame) {
    const [ex, ey, ez] = f.eye;
    let zx = ex - f.look[0], zy = ey - f.look[1], zz = ez - f.look[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    const ux = Math.sin(f.up), uy = Math.cos(f.up);
    let xx = uy * zz, xy = -ux * zz, xz = ux * zy - uy * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const o = this.ax; o.rx = xx; o.ry = xy; o.rz = xz; o.ux = yx; o.uy = yy; o.uz = yz; o.fx = -zx; o.fy = -zy; o.fz = -zz;
    const t = 1 / Math.tan(f.fov / 2), a = this.aspect, n = 0.3, fr = 260;
    const A = (fr + n) / (n - fr), B = (2 * fr * n) / (n - fr);
    const tx = -(xx * ex + xy * ey + xz * ez), ty = -(yx * ex + yy * ey + yz * ez), tz = -(zx * ex + zy * ey + zz * ez);
    const m = this.vp, sx = t / a;
    m[0] = xx * sx; m[1] = yx * t; m[2] = zx * A; m[3] = -zx;
    m[4] = xy * sx; m[5] = yy * t; m[6] = zy * A; m[7] = -zy;
    m[8] = xz * sx; m[9] = yz * t; m[10] = zz * A; m[11] = -zz;
    m[12] = tx * sx; m[13] = ty * t; m[14] = tz * A + B; m[15] = -tz;
  }
}
