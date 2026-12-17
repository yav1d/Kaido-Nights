import * as THREE from 'three';
// HDR pipeline: MSAA scene -> bloom chain -> per-pixel motion blur, grade, tone map.
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const TONE = `vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
x=a*(x/.6);x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}`;
const NB = 8;
export class Post {
  constructor(r) {
    this.r = r;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.q.frustumCulled = false;
    this.sc = new THREE.Scene();
    this.sc.add(this.q);
    const M = (u, f, o = {}) =>
      new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false, ...o });
    this.down = M(
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } },
      `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float first;
      vec3 s(vec2 o){vec3 c=texture2D(t,vUv+o*px).rgb;if(first>.5){c=min(c,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(.9,2.2,l);c/=1.+.06*l;}return c;}
      void main(){vec3 c=s(vec2(0))*.25;c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125;c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;gl_FragColor=vec4(c,1.);}`,
    );
    this.up = M(
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.8 } },
      `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vUv).rgb*4.;
      c+=(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*2.;
      c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb;gl_FragColor=vec4(c/16.*k,1.);}`,
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    const U = (this.U = {
      t: { value: null },
      td: { value: null },
      tb: { value: null },
      bl: { value: 0.2 },
      ex: { value: 1 },
      iP: { value: new THREE.Matrix4() },
      cR: { value: new THREE.Matrix3() },
      pVP: { value: new THREE.Matrix4() },
      cd: { value: new THREE.Vector3() },
      mb: { value: 0 },
      bP: { value: Array.from({ length: NB }, () => new THREE.Vector4()) },
      bH: { value: Array.from({ length: NB }, () => new THREE.Vector3()) },
      bV: { value: Array.from({ length: NB }, () => new THREE.Vector3()) },
      lift: { value: new THREE.Vector3() },
      gain: { value: new THREE.Vector3(1, 1, 1) },
      sat: { value: 1 },
      tm: { value: 0 },
      boost: { value: 0 },
      asp: { value: 16 / 9 },
    });
    this.fin = M(
      U,
      `varying vec2 vUv;uniform sampler2D t,td,tb;uniform float bl,ex,mb,sat,tm,boost,asp;uniform mat4 iP,pVP;uniform mat3 cR;uniform vec3 cd,lift,gain;uniform vec4 bP[${NB}];uniform vec3 bH[${NB}],bV[${NB}];
      ${TONE}
      float h(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p+19.19);return fract(p.x*p.y);}
      float lin(float d){vec4 v=iP*vec4(0.,0.,d*2.-1.,1.);return -v.z/v.w;}
      void main(){
        float d=texture2D(td,vUv).r;vec4 v=iP*vec4(vUv*2.-1.,d*2.-1.,1.);v/=v.w;vec3 rel=cR*v.xyz;vec3 q=rel+cd;bool own=false;
        for(int i=0;i<${NB};i++){if(bH[i].x<=0.)continue;vec3 l=rel-bP[i].xyz;float c=cos(bP[i].w),s=sin(bP[i].w);vec3 b=vec3(c*l.x+s*l.z,l.y,-s*l.x+c*l.z);if(all(lessThan(abs(b),bH[i]))){q-=bV[i];own=true;break;}}
        vec2 vel=vec2(0.);if(mb>0.){vec4 p=pVP*vec4(q,1.);if(p.w>.01){vel=(vUv-(p.xy/p.w*.5+.5))*mb;float m=length(vel);if(m>.06)vel*=.06/m;}}
        vec2 c2=vUv-.5;vec3 col;float md=lin(d);
        if(length(vel)>.0006){float j=h(gl_FragCoord.xy+tm)-.5;vec3 a=vec3(0.);float w=0.;for(int i=0;i<12;i++){vec2 uv=vUv+vel*((float(i)+.5+j)/12.-.5);float sd=lin(texture2D(td,uv).r);float k=sd<md*.7-.2&&!own?.02:1.;a+=min(texture2D(t,uv).rgb,vec3(30.))*k;w+=k;}col=a/w;}
        else{col=texture2D(t,vUv).rgb;}
col*=1.+boost*.0;
        col+=texture2D(tb,vUv).rgb*bl;col*=ex;
        float vg=1.-dot(c2*vec2(1.,.85),c2*vec2(1.,.85))*.95;col*=vg*vg*.12+vg*.88;
        col=aces(col);float lu=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(lu),col,sat)*gain;col+=lift*(1.-col);
        col=srgb(clamp(col,0.,1.));col+=(h(gl_FragCoord.xy*.7+tm)-.5)*.009;gl_FragColor=vec4(col,1.);}`,
    );
    this.mirM = M(
      { t: { value: null }, ex: U.ex },
      `varying vec2 vUv;uniform sampler2D t;uniform float ex;${TONE}void main(){vec3 c=texture2D(t,vec2(.7-.4*vUv.x,.25+.5*vUv.y)).rgb*ex;gl_FragColor=vec4(srgb(aces(c)),1.);}`,
    );
    this.pv = new THREE.Matrix4();
    this.pc = new THREE.Vector3();
    this.has = false;
  }
  size(w, h, samples = 4) {
    if (this.w === w && this.h === h && this.sm === samples) return;
    this.w = w;
    this.h = h;
    this.sm = samples;
    this.rt?.dispose();
    this.rt?.depthTexture?.dispose();
    (this.mips || []).forEach((m) => m.dispose());
    const o = { type: THREE.HalfFloatType, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      ...o,
      samples,
      depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
    });
    this.mips = [];
    let a = w,
      b = h;
    for (let i = 0; i < 6; i++) {
      a = Math.max(4, a >> 1);
      b = Math.max(4, b >> 1);
      this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false }));
    }
  }
  pass(m, t, clear = false) {
    this.q.material = m;
    this.r.setRenderTarget(t);
    const a = this.r.autoClear;
    this.r.autoClear = clear;
    this.r.render(this.sc, this.cam);
    this.r.autoClear = a;
  }
  render(scene, cam, { theme, dt, blur, boxes, time, boost = 0 }) {
    const r = this.r,
      U = this.U;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, cam);
    let src = this.rt.texture,
      w = this.w,
      h = this.h;
    this.mips.forEach((m, i) => {
      const u = this.down.uniforms;
      u.t.value = src;
      u.px.value.set(1 / w, 1 / h);
      u.first.value = i ? 0 : 1;
      this.pass(this.down, m);
      src = m.texture;
      w = m.width;
      h = m.height;
    });
    for (let i = this.mips.length - 1; i > 0; i--) {
      const u = this.up.uniforms,
        m = this.mips[i];
      u.t.value = m.texture;
      u.px.value.set(1 / m.width, 1 / m.height);
      this.pass(this.up, this.mips[i - 1]);
    }
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld);
    U.t.value = this.rt.texture;
    U.td.value = this.rt.depthTexture;
    U.tb.value = this.mips[0].texture;
    U.bl.value = theme.bloom;
    U.ex.value = theme.exp;
    U.iP.value.copy(cam.projectionMatrixInverse);
    U.cR.value.setFromMatrix4(rot);
    U.pVP.value.copy(this.pv);
    U.cd.value.copy(cam.position).sub(this.pc);
    U.mb.value = this.has && blur && dt > 0 ? Math.min(2, blur / 60 / dt) : 0;
    U.tm.value = time % 10;
    U.boost.value = boost;
    U.lift.value.set(...theme.grade.lift);
    U.gain.value.set(...theme.grade.gain);
    U.sat.value = theme.grade.sat;
    for (let i = 0; i < NB; i++) {
      const b = boxes[i];
      if (!b) {
        U.bH.value[i].set(0, 0, 0);
        continue;
      }
      U.bP.value[i].set(b.x - cam.position.x, b.y - cam.position.y, b.z - cam.position.z, b.h);
      U.bH.value[i].set(b.w, b.t, b.l);
      U.bV.value[i].set(b.dx, b.dy, b.dz);
    }
    this.pass(this.fin, null);
    this.pv.multiplyMatrices(cam.projectionMatrix, rot.invert());
    this.pc.copy(cam.position);
    this.has = true;
  }
  mirror(tex, x, y, w, h) {
    const r = this.r;
    this.mirM.uniforms.t.value = tex;
    r.setRenderTarget(null);
    r.setViewport(x, y, w, h);
    this.pass(this.mirM, null);
    r.setViewport(0, 0, this.w, this.h);
  }
}
