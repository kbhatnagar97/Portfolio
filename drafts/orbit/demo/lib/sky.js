// the sky: light bent around a black hole, traced step by step, with the app films burning in its disk.
// It is drawn small into its own target and laid behind the scene, so phones can afford it.
import * as THREE from 'three'; import { canvas, tex } from './kit.js';
const FRAG = `precision highp float; in vec2 q; out vec4 o; uniform vec3 cam; uniform mat3 M; uniform float tanF,asp,time,filmA,spin,gain,pick; uniform vec2 off,lens; uniform sampler2D films;
  float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }
  vec3 stars(vec3 d){ vec3 c=vec3(0.); vec2 uv=vec2(atan(d.z,d.x)/6.2831853,asin(clamp(d.y,-1.,1.))/3.1415926); for(int k=0;k<3;k++){ float n=110.+130.*float(k); vec2 g=uv*vec2(2.,1.)*n; vec2 i=floor(g),f=fract(g)-.5; float r=h1(i+float(k)*17.3); if(r>.945){ vec2 of=(vec2(h1(i+3.1),h1(i+9.7))-.5)*.7; float l=length((f-of)*vec2(max(.25,sqrt(1.-d.y*d.y)),1.)); float s=smoothstep(.11,.0,l); c+=s*mix(vec3(1.,.82,.62),vec3(.72,.84,1.),h1(i+5.5))*pow((r-.945)*18.,3.)*1.5; } }
    float band=exp(-pow((d.y*.9+d.x*.35+.12)*2.6,2.)); float n=fbm(d.xz*4.5+d.y*3.1+3.); c+=band*(.004+.055*n*n*n)*vec3(1.,.74,.55)+band*.003*vec3(.4,.5,.9); return c; }
  vec4 disk(vec3 p,vec3 v){ float r=length(p.xz); float a=atan(p.z,p.x); vec4 c=vec4(0.);
    float g=smoothstep(2.55,3.05,r)*(1.-smoothstep(4.1,5.0,r)); float outer=smoothstep(4.3,5.2,r)*(1.-smoothstep(9.2,12.5,r));
    float w=a+spin*3.2/sqrt(r); float st=fbm(vec2(r*5.5,0.)+vec2(cos(w),sin(w))*1.6); float fine=fbm(vec2(r*26.,w*2.)); float dop=1.+.62*dot(normalize(vec3(-p.z,0.,p.x)),-normalize(v)); dop=dop*dop;
    vec3 hot=mix(vec3(1.,.42,.12),vec3(1.,.86,.62),smoothstep(4.6,2.7,r)); c.rgb+=hot*g*(.10+2.6*st*st*st*2.)*(.35+1.1*fine)*1.5*dop; c.a=g*.93;
    c.rgb+=vec3(1.,.55,.24)*outer*(.012+.16*pow(st,3.))*(.3+fine)*dop*.55; c.a=max(c.a,outer*.22);
    // the films, lying in the outer disk
    float N=16.; float pk0=0.; float aa=a+spin*.16; float s=aa/6.2831853*N; float id=floor(s); float x=(fract(s)-.5)/.76+.5; float y=(r-4.95)/3.55; float up=sin(a-atan(cam.z,cam.x)); vec2 ca=normalize(cam.xz); float far=dot(normalize(p.xz),-ca); if(far<0.) y=1.-y,x=1.-x; float vis=smoothstep(.0,.35,abs(far));
    vec2 e=smoothstep(vec2(0.),vec2(.035,.022),vec2(x,y))*smoothstep(vec2(0.),vec2(.035,.022),1.-vec2(x,y)); float mk=e.x*e.y*vis*filmA; float pk=smoothstep(.8,.42,abs(mod(id+.5-(pick+spin*.16)/6.2831853*N+8.,16.)-8.)); pk0=pk; if(mk>0.){ float k=mod(id*3.,8.); vec2 fu=vec2((k+clamp(x,.01,.99))/8.,clamp(y,0.,1.)); vec3 f=textureLod(films,fu,.6).rgb; c.rgb=mix(c.rgb,f*mix(.8,1.12,clamp(dop-.6,0.,1.))*mix(.5,1.25,pk),mk); c.a=mix(c.a,1.,mk); }
    float bx=max(abs(x-.5),0.),by=abs(y-.5); float edge=smoothstep(.56,.5,max(bx,by))*(1.-smoothstep(.5,.47,max(bx,by))); c.rgb+=vec3(1.,.7,.38)*edge*pk0*1.6*filmA*vis; return c; }
  vec3 tone(vec3 c){ vec3 k=step(vec3(.72),c); vec3 h=.72+.28*(1.-exp(-(c-.72)/.55)); return mix(c,h,k); }
  vec3 enc(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c)); }
  void main(){ vec2 e=(q-lens)*vec2(asp,1.); vec2 w=q+off-(e/vec2(asp,1.))*.10*exp(-dot(e,e)*26.); vec3 d=normalize(M*vec3(w.x*tanF*asp,w.y*tanF,-1.)); vec3 p=cam,v=d; vec3 L=cross(p,v); float h2=dot(L,L); vec3 col=vec3(0.); float al=0.; float glow=0.; float minr=1e9; bool hit=false;
    // jump close first: far from the hole light is almost straight
    float b=-dot(p,v); float far=length(p)-22.; if(far>0.){ float disc=b*b-(dot(p,p)-22.*22.); if(disc<0.){ col=stars(v); vec3 cp=p+v*b; float rr=length(cp); col+=vec3(1.,.5,.2)*.0/(rr*rr)*step(0.,b); o=vec4(enc(tone(col*gain)),1.); return; } p+=v*max(0.,b-sqrt(disc)); }
    for(int i=0;i<STEPS;i++){ float r2=dot(p,p),r=sqrt(r2); minr=min(minr,r); if(r<1.){ hit=true; break; } if(r>24.&&dot(p,v)>0.) break; float dt=clamp(.075*(r-.55),.02,1.3); if(abs(p.y)<dt*abs(v.y)*1.2) dt=max(.02,min(dt,abs(p.y)/max(abs(v.y),.02)+.012)); vec3 ac=-1.5*h2*p/(r2*r2*r); vec3 np=p+v*dt+ac*dt*dt*.5; v+=ac*dt; if(p.y*np.y<0.){ float f=p.y/(p.y-np.y); vec3 c=mix(p,np,f); vec4 k=disk(c,normalize(v)); col+=(1.-al)*k.rgb; al+=(1.-al)*k.a; if(al>.985) break; } if(r>1.6) glow+=dt*exp(-abs(np.y)*1.7)*smoothstep(7.,2.0,r)*.0075; p=np; }
    if(!hit&&al<.985) col+=(1.-al)*stars(normalize(v)); col+=vec3(1.,.55,.24)*glow*.55; col+=vec3(1.,.8,.55)*.035*exp(-pow((minr-1.5)*6.,2.))*(1.-al); o=vec4(enc(tone(col*gain)),1.); }`;
export function createSky({ steps = 130, pictures }) {
  const [atlas, ax] = canvas(2160, 480); pictures.forEach((p, i) => ax.drawImage(p, i * 270, 0, 270, 480));
  const u = { cam: { value: new THREE.Vector3() }, M: { value: new THREE.Matrix3() }, tanF: { value: 1 }, asp: { value: 1 }, time: { value: 0 }, films: { value: tex(atlas) }, filmA: { value: 1 }, spin: { value: 0 }, gain: { value: 1 }, pick: { value: 1.2 }, off: { value: new THREE.Vector2() }, lens: { value: new THREE.Vector2(9, 9) } };
  const quad = (m) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; return q; };
  const vs = 'out vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,1.,1.); }';
  const trace = quad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: vs, fragmentShader: FRAG.replace('STEPS', String(steps)) }));
  const tint = { value: new THREE.Color('#000') }, at = { value: new THREE.Vector2() }, amt = { value: 0 };
  const own = new THREE.Scene(), flat = new THREE.Camera(); own.add(trace);
  const target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const back = quad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { t: { value: target.texture }, tint: tint, at: at, amt: amt, asp: u.asp }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: vs, fragmentShader: 'precision highp float; in vec2 q; out vec4 o; uniform sampler2D t; uniform vec3 tint; uniform vec2 at; uniform float amt,asp; float n(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } void main(){ vec3 c=texture(t,q*.5+.5).rgb; vec2 d=(q-at)*vec2(asp,1.); float r=length(d*vec2(1.,.82)); float g=exp(-r*r*1.05)*.62+exp(-r*r*6.)*.2+.13*smoothstep(1.4,-1.,q.y)*.5; vec3 k=tint*g*amt; c=1.-(1.-c)*(1.-k); c+=(n(gl_FragCoord.xy)-.5)/200.; o=vec4(c,1.); }' }));
  back.renderOrder = -10;
  return { back, u, tint, at, amt, size(w, h) { target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); },
    draw(r, cam, t, asp) { u.cam.value.copy(cam.position); u.M.value.setFromMatrix4(cam.matrixWorld); u.tanF.value = Math.tan((cam.fov * Math.PI) / 360); u.asp.value = asp; u.time.value = t; r.setRenderTarget(target); r.render(own, flat); r.setRenderTarget(null); } };
}
