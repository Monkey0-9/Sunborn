"use client"

// The long-exposure field pictures from the Long Exposure Agency Template by
// Kedhareswer Naidu (https://kedhar.pages.dev), MIT License (see the notice in
// long-exposure.tsx). Split out of that file so the playground page can draw
// the same light without loading the whole template.
import * as React from "react"

export type FieldPreset = "ember" | "moss" | "copper" | "redline" | "glacier" | "dusk" | "noir" | "sand"
/** A preset name, or five hex colours: sky, far, mid, glow, shadow. */
export type LxField = FieldPreset | { colors: [string, string, string, string, string]; seed?: number; angle?: number }

export type RGB = [number, number, number]

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v))
}

export function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function hexToRgb(hex: string, fallback: RGB = [0.5, 0.5, 0.5]): RGB {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return fallback
  let h = m[1]
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  const n = parseInt(h, 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}


// sky, far, mid, glow, shadow — the five stops every landscape is drawn from
const FIELDS: Record<FieldPreset, { colors: [string, string, string, string, string]; angle: number }> = {
  ember: { colors: ["#2a1519", "#7a3036", "#c23a2a", "#ff6a2c", "#070505"], angle: 0.12 },
  moss: { colors: ["#d8dac8", "#9fa47c", "#56602c", "#e4e2b4", "#151a0a"], angle: -0.35 },
  copper: { colors: ["#3e4d6c", "#9a5530", "#c87038", "#ffb070", "#2b0f06"], angle: 0.5 },
  redline: { colors: ["#f1efeb", "#c9c3c0", "#c51f26", "#ff6a4a", "#141b33"], angle: -0.08 },
  glacier: { colors: ["#e3ebef", "#9fb6c6", "#4d6c88", "#d6ecfa", "#0f1a28"], angle: 0.22 },
  dusk: { colors: ["#2c2442", "#5c3b6e", "#b0567a", "#ff9a6a", "#0d0814"], angle: 0.18 },
  noir: { colors: ["#1d2126", "#2e3843", "#55687a", "#ff8a4a", "#060708"], angle: 0.0 },
  sand: { colors: ["#efe6d8", "#d6b48a", "#b0703e", "#fff0d0", "#2a160a"], angle: -0.2 },
}
const PRESETS = Object.keys(FIELDS) as FieldPreset[]

function resolveField(field: LxField | undefined, salt: string): { colors: string[]; seed: number; angle: number } {
  const h = hashStr(salt)
  const seed = ((h % 1000) / 1000) * 9 + 0.5
  if (!field) field = PRESETS[h % PRESETS.length]
  if (typeof field === "string") {
    const p = FIELDS[field] ?? FIELDS.ember
    return { colors: p.colors, seed, angle: p.angle }
  }
  return { colors: field.colors, seed: field.seed ?? seed, angle: field.angle ?? 0 }
}

/* ------------------------------------------------------------------ webgl */

const VERT = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);gl_Position=vec4(p,0.0,1.0);}`

// mode 0: a motion-blurred aerial landscape, ridges stacked back to front,
// lit along their crests and brushed sideways. mode 1: glass blades fanned
// around a point, dispersing light into warm and cool fringes.
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uSeed;
uniform float uMode;
uniform float uAngle;
uniform vec2 uPtr;
uniform vec3 uC[5];
out vec4 outColor;

float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=0.5,s=0.0;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){s+=a*vn(p);p=m*p;a*=0.5;}return s;}

vec3 body(float d,float n){
  d=clamp(d+(n-0.5)*0.35,0.0,1.0);
  return d<0.5?mix(uC[1],uC[2],d*2.0):mix(uC[2],uC[4],(d-0.5)*2.0);
}

vec3 land(vec2 p){
  float s=uSeed;
  float t=uTime*0.05;
  vec2 w=vec2(fbm(p*vec2(0.6,1.4)+s+t),fbm(p*vec2(0.6,1.4)+s*1.7+3.1-t));
  vec2 q=p+(w-0.5)*vec2(0.9,0.35)+uPtr*vec2(0.05,0.03);
  q.x+=uTime*0.025;
  vec3 col=mix(uC[0],uC[1],smoothstep(0.75,-0.5,q.y));
  for(int i=0;i<5;i++){
    float fi=float(i);
    float base=0.42-fi*0.23;
    float y=base+0.15*sin(q.x*(1.1+fi*0.35)+s*(1.3+fi)+fi*1.7)+0.22*(fbm(vec2(q.x*0.8+fi*7.0+s,fi))-0.5);
    float soft=0.04+0.09*vn(vec2(q.x*0.7+fi*3.0,s+fi));
    float below=q.y-y;
    float m=smoothstep(soft,-soft,below);
    float crest=exp(-pow(below/(soft*1.4+0.015),2.0));
    float depth=(fi+0.6)/5.0;
    vec3 b=body(depth,vn(q*vec2(0.5,3.0)+fi*4.0));
    b=mix(b,uC[4],smoothstep(0.0,0.45,-below)*0.65);
    col=mix(col,b,m);
    float hot=smoothstep(0.3,0.9,vn(vec2(q.x*0.9+s*2.0+fi*5.0,fi*2.3)));
    col+=uC[3]*crest*hot*(0.7-0.1*fi)*smoothstep(-soft*2.0,0.0,soft-below);
  }
  float st=fbm(vec2(q.x*0.25,q.y*14.0)+s*3.0);
  col*=0.86+0.28*st;
  return col;
}

vec3 prism(vec2 p){
  float t=uTime*0.1;
  vec2 c=vec2(0.1,-0.02)+uPtr*vec2(0.06,0.04);
  vec2 ld=normalize(vec2(0.55,0.8)+uPtr*0.9);
  vec3 bg=mix(vec3(0.028,0.03,0.034),vec3(0.12,0.125,0.13),smoothstep(-0.7,0.7,p.y*0.8-p.x*0.35));
  vec3 acc=vec3(0.0);
  for(int i=0;i<7;i++){
    float fi=float(i);
    float a=fi*0.897+t*(0.6+0.13*fi)+0.25*sin(t*1.3+fi*2.0)+uSeed;
    vec2 d=vec2(cos(a),sin(a));
    vec2 n=vec2(-d.y,d.x);
    vec2 rel=p-c-d*(0.16+0.06*sin(fi*2.3+t*1.7));
    float u=dot(rel,d);
    float L=0.3+0.14*fract(sin(fi*12.9)*43758.5);
    float W=0.05+0.045*fract(sin(fi*7.3)*1531.7);
    float v=dot(rel,n)+0.9*sin(fi*1.7+0.6)*u*u;
    float lit=0.2+0.8*pow(dot(d,ld)*0.5+0.5,3.0);
    vec3 e=vec3(0.0);
    for(int k=0;k<3;k++){
      float vk=v+(float(k)-1.0)*0.007*(1.0+abs(u)*5.0);
      float ek=length(vec2(u/L,vk/W));
      float rim=exp(-pow((ek-1.0)*4.0,2.0));
      float core=smoothstep(1.05,0.15,ek);
      float caus=pow(0.5+0.5*sin(u*22.0-vk*40.0+fi*1.9+t*4.0),6.0);
      float glow=exp(-max(ek-1.0,0.0)*2.0)*0.06;
      e[k]=rim*0.8+core*(0.16+caus*0.8)+glow;
    }
    acc+=e*lit;
  }
  float ang=atan(p.y-c.y,p.x-c.x);
  vec3 tint=mix(vec3(1.0,0.5,0.24),vec3(0.7,0.82,1.0),smoothstep(-0.6,1.0,sin(ang*2.0+t*2.0)));
  vec3 col=1.0-exp(-acc*mix(vec3(1.0),tint,0.5)*1.55);
  return bg+col*(1.0-bg);
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 p=(gl_FragCoord.xy-0.5*uRes)/uRes.y;
  vec3 col;
  if(uMode<0.5){
    float ca=cos(uAngle),sa=sin(uAngle);
    col=land(mat2(ca,-sa,sa,ca)*p);
    vec2 g=vec2(-0.25+0.5*fract(uSeed*0.37),0.05)+uPtr*0.06;
    col+=uC[3]*0.3*exp(-dot(p-g,p-g)*5.0);
    col*=mix(0.62,1.0,smoothstep(1.25,0.25,length((uv-0.5)*vec2(1.25,1.0))));
    col=clamp(col/(1.0+0.15*col),0.0,1.0);
    col=mix(col,col*col*(3.0-2.0*col),0.45);
  }else{
    col=prism(p);
    col*=mix(0.7,1.0,smoothstep(1.2,0.3,length((uv-0.5)*vec2(1.1,1.0))));
  }
  col+=(h21(gl_FragCoord.xy+fract(uTime*7.0)*91.0)-0.5)*0.04;
  outColor=vec4(clamp(col,0.0,1.0),1.0);
}`

const MAX_W = 1600
const MAX_H = 1000

type GLState = { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; loc: Record<string, WebGLUniformLocation | null> }
let glState = null as GLState | null | false

// One context for every picture on the page. Browsers cap live contexts at a
// handful, and a case grid alone has more cards than that.
function getGL(): GLState | null {
  if (glState === false || typeof document === "undefined") return null
  if (glState && !glState.gl.isContextLost()) return glState
  const canvas = document.createElement("canvas")
  canvas.width = MAX_W
  canvas.height = MAX_H
  let gl = null as WebGL2RenderingContext | null
  try {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true })
  } catch {
    gl = null
  }
  if (!gl) {
    glState = false
    return null
  }
  const g = gl
  const sh = (type: number, src: string) => {
    const s = g.createShader(type)
    if (!s) return null
    g.shaderSource(s, src)
    g.compileShader(s)
    return g.getShaderParameter(s, g.COMPILE_STATUS) ? s : null
  }
  const vs = sh(g.VERTEX_SHADER, VERT)
  const fs = sh(g.FRAGMENT_SHADER, FRAG)
  const prog = g.createProgram()
  if (!vs || !fs || !prog) {
    glState = false
    return null
  }
  g.attachShader(prog, vs)
  g.attachShader(prog, fs)
  g.linkProgram(prog)
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) {
    glState = false
    return null
  }
  g.useProgram(prog)
  g.bindVertexArray(g.createVertexArray())
  const loc: Record<string, WebGLUniformLocation | null> = {}
  for (const n of ["uRes", "uTime", "uSeed", "uMode", "uAngle", "uPtr", "uC"]) loc[n] = g.getUniformLocation(prog, n)
  glState = { canvas, gl: g, loc }
  return glState
}

type PaintArgs = { mode: number; colors: number[]; seed: number; angle: number; time: number; ptr: [number, number] }

function paintField(target: HTMLCanvasElement, a: PaintArgs): boolean {
  const s = getGL()
  if (!s) return false
  const r = target.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return true
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const k = Math.min(1, MAX_W / (r.width * dpr), MAX_H / (r.height * dpr))
  const w = Math.max(1, Math.round(r.width * dpr * k))
  const h = Math.max(1, Math.round(r.height * dpr * k))
  if (target.width !== w || target.height !== h) {
    target.width = w
    target.height = h
  }
  const ctx = target.getContext("2d")
  if (!ctx) return false
  const { gl, loc, canvas } = s
  gl.viewport(0, 0, w, h)
  gl.uniform2f(loc.uRes, w, h)
  gl.uniform1f(loc.uTime, a.time)
  gl.uniform1f(loc.uSeed, a.seed)
  gl.uniform1f(loc.uMode, a.mode)
  gl.uniform1f(loc.uAngle, a.angle)
  gl.uniform2f(loc.uPtr, a.ptr[0], a.ptr[1])
  gl.uniform3fv(loc.uC, a.colors)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  // GL draws from the bottom-left; the 2D copy reads from the top-left
  ctx.drawImage(canvas, 0, MAX_H - h, w, h, 0, 0, w, h)
  return true
}

export function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => {
    if (typeof matchMedia !== "function") return
    const mq = matchMedia("(prefers-reduced-motion: reduce)")
    const read = () => setReduced(mq.matches)
    read()
    mq.addEventListener?.("change", read)
    return () => mq.removeEventListener?.("change", read)
  }, [])
  return reduced
}

/* ------------------------------------------------------------------ pictures */

const fieldBackground = (colors: string[]) =>
  "radial-gradient(80% 90% at 40% 45%, " + colors[3] + "66, transparent 60%), linear-gradient(170deg, " + colors[0] + ", " + colors[2] + " 55%, " + colors[4] + ")"

export function FieldCanvas({
  field,
  salt,
  mode = 0,
  live = false,
  track = false,
  className,
  children,
}: {
  field?: LxField
  salt: string
  mode?: number
  live?: boolean
  /** Follow the pointer over the parent, and spin up on press. */
  track?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const ref = React.useRef(null as HTMLCanvasElement | null)
  const reduced = useReducedMotion()
  const [failed, setFailed] = React.useState(false)
  const f = resolveField(field, salt)
  const key = f.colors.join(",") + "|" + f.seed + "|" + f.angle
  const st = React.useRef({ ptr: [0, 0] as [number, number], tgt: [0, 0] as [number, number], time: (f.seed * 3.7) % 10, boost: 0 })

  React.useEffect(() => {
    const cv = ref.current
    const host = cv?.parentElement
    if (!cv || !host) return
    const s = st.current
    const colors = f.colors.flatMap((c) => hexToRgb(c))
    let raf = 0
    let visible = false
    let dirty = true
    let last = performance.now()
    const loop = () => {
      raf = 0
      if (!visible) return
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const animate = live && !reduced
      s.boost *= Math.exp(-dt * 1.8)
      if (s.boost < 0.01) s.boost = 0
      if (animate || s.boost) s.time += dt * (1 + s.boost * 7)
      const ex = s.tgt[0] - s.ptr[0]
      const ey = s.tgt[1] - s.ptr[1]
      const moving = Math.abs(ex) + Math.abs(ey) > 0.002
      if (moving) {
        const k = reduced ? 1 : Math.min(1, dt * 3.5)
        s.ptr = [s.ptr[0] + ex * k, s.ptr[1] + ey * k]
      }
      if (animate || moving || s.boost || dirty) {
        dirty = false
        if (!paintField(cv, { mode, colors, seed: f.seed, angle: f.angle, time: s.time, ptr: s.ptr })) {
          setFailed(true)
          return
        }
      }
      if (animate || moving || s.boost) raf = requestAnimationFrame(loop)
    }
    const kick = () => {
      if (!raf && visible) {
        last = performance.now()
        raf = requestAnimationFrame(loop)
      }
    }
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting
        if (visible) kick()
      },
      { rootMargin: "120px" },
    )
    io.observe(cv)
    const ro = new ResizeObserver(() => {
      dirty = true
      kick()
    })
    ro.observe(cv)
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      s.tgt = [clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1), clamp(-((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1)]
      kick()
    }
    const onLeave = () => {
      s.tgt = [0, 0]
      kick()
    }
    const onDown = () => {
      if (reduced) return
      s.boost = Math.min(2.5, s.boost + 1.4)
      kick()
    }
    if (track) {
      host.addEventListener("pointermove", onMove)
      host.addEventListener("pointerleave", onLeave)
      host.addEventListener("pointerdown", onDown)
    }
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      ro.disconnect()
      host.removeEventListener("pointermove", onMove)
      host.removeEventListener("pointerleave", onLeave)
      host.removeEventListener("pointerdown", onDown)
    }
    // key carries every input of f
  }, [key, mode, live, track, reduced])

  return (
    <div className={"lx-field" + (className ? " " + className : "")} style={{ background: mode === 1 ? "#0d0f11" : fieldBackground(f.colors) }}>
      {failed ? null : <canvas ref={ref} aria-hidden="true" />}
      {children}
    </div>
  )
}
