// A tiny WebGL2 renderer. Every solid in the game is one of two rounded-box meshes drawn
// with instancing, plus the cable tube: three draw calls per frame.
import type { RGB } from './worlds.ts';

const STRIDE = 17, MAX = 1100, MAX_ARC = 160;
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aN; layout(location=1) in vec3 aC;
layout(location=2) in vec4 i0; // theta radius z kind
layout(location=3) in vec4 i1; // scale, corner radius
layout(location=4) in vec4 i2; // rgb, glow
layout(location=5) in vec4 i3; // quaternion
layout(location=6) in float i4; // x offset
uniform mat4 uVP; uniform vec2 uBend; uniform float uRoll; uniform float uPulse;
out vec3 vN; out vec3 vP; out vec4 vCol; out vec3 vL; flat out float vKind;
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
  vP=p; float d=max(0.,abs(p.z)-3.); p.xy+=uBend*d*d;
  vN=n; vCol=i2; vKind=i0.w;
  gl_Position=uVP*vec4(p,1.);
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vP; in vec4 vCol; in vec3 vL; flat in float vKind;
uniform vec3 uEye,uSky,uC1,uC2; uniform float uScroll,uFar,uShade,uRoll;
out vec4 o;
void main(){
  vec3 n=normalize(vN), v=normalize(uEye-vP), L=normalize(vec3(-.42,.8,.5));
  vec3 c=vCol.rgb; float gloss=.35; float dist=length(uEye-vP);
  if(vKind>1.5){
    float u=vL.x/6.28318, z=vL.y-uScroll, fade=1.-smoothstep(25.,75.,dist);
    float a=sin(u*6.28318*9.+z*3.2), b=sin(u*6.28318*9.-z*3.2);
    float braid=smoothstep(-.25,.25,a*b);
    c=mix(uC1,uC2,braid*.38*fade+.19*(1.-fade));
    float line=abs(fract(u+.75)-.5)*2.; // two printed stripes make rotation readable
    c=mix(c,uC2*.82,smoothstep(.035,.02,min(line,1.-line)));
    float ring=abs(fract(z/11.)-.5)*11.; c=mix(c,uC2*.7,smoothstep(.34,.26,ring)*(1.-smoothstep(50.,110.,dist)));
    if(vP.y>0.){ vec2 s=(vP.xz-vec2(0.,.1))*vec2(1.25,1.); c*=1.-uShade*.5*exp(-dot(s,s)*2.2); }
    gloss=.2;
  } else if(vKind>.5) c*=mix(.72,1.,smoothstep(-.6,.5,vL.y));
  float d=dot(n,L)*.5+.5; d*=d;
  vec3 amb=mix(uSky*.75+.12,vec3(1.),n.y*.4+.55);
  vec3 col=c*(amb*.62+vec3(1.,.97,.92)*d*.6);
  float sp=pow(max(dot(n,normalize(L+v)),0.),48.);
  float rim=pow(1.-max(dot(n,v),0.),3.);
  col+=sp*gloss+uSky*rim*.28;
  col=mix(col,c*1.12,vCol.a);
  float f=1.-smoothstep(uFar*.52,uFar,dist);
  o=vec4(min(col,1.)*f,f);
}`;

export interface Frame {
  eye: number[]; look: number[]; fov: number; up: number;
  bend: [number, number]; roll: number; pulse: number; scroll: number; shade: number;
  sky: RGB; c1: RGB; c2: RGB;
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
  draw(gl: WebGL2RenderingContext) {
    if (!this.n) return;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * STRIDE);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, this.n);
    this.n = 0;
  }
}

export const CABLE_R = 1.15;
const FAR = 150;

export class Renderer {
  gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; box!: Batch; arc!: Batch; tube!: Batch;
  quality = 1; aspect = 1; ready = false;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private vp = new Float32Array(16);
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no-webgl2');
    this.gl = gl; this.init();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.resize(); });
  }
  private init() {
    const gl = this.gl, prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
      if (import.meta.env.DEV && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['uVP', 'uBend', 'uRoll', 'uPulse', 'uEye', 'uSky', 'uC1', 'uC2', 'uScroll', 'uFar', 'uShade']) this.u[n] = gl.getUniformLocation(prog, n);
    this.box = new Batch(gl, boxMesh(3, 1), MAX);
    this.arc = new Batch(gl, boxMesh(2, 30), MAX_ARC);
    this.tube = new Batch(gl, tubeMesh(FAR, -FAR - 10, 200, 36), 1);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0);
    this.ready = true;
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.aspect = w / h; this.gl.viewport(0, 0, w, h);
  }
  render(f: Frame) {
    const gl = this.gl, u = this.u;
    if (!this.ready) { this.box.n = this.arc.n = 0; return; }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.camera(f);
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniform2f(u.uBend, f.bend[0], f.bend[1]);
    gl.uniform1f(u.uRoll, f.roll); gl.uniform1f(u.uPulse, f.pulse); gl.uniform1f(u.uFar, FAR); gl.uniform1f(u.uShade, f.shade);
    gl.uniform1f(u.uScroll, f.scroll);
    gl.uniform3f(u.uEye, f.eye[0], f.eye[1], f.eye[2]);
    gl.uniform3fv(u.uSky, f.sky); gl.uniform3fv(u.uC1, f.c1); gl.uniform3fv(u.uC2, f.c2);
    this.tube.put(0, CABLE_R, 0, 2, 1, 1, 1, 0, f.c1, 0, Q0, 0);
    this.arc.draw(gl); this.box.draw(gl); this.tube.draw(gl);
  }
  private camera(f: Frame) {
    const [ex, ey, ez] = f.eye;
    let zx = ex - f.look[0], zy = ey - f.look[1], zz = ez - f.look[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    const ux = Math.sin(f.up), uy = Math.cos(f.up);
    let xx = uy * zz, xy = -ux * zz, xz = ux * zy - uy * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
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
