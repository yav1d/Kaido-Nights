import { clamp } from './util.js';
import { synth } from './synth.js';
import { spaceOf, voiceOf } from './voice.js';

/** Runs synth.js on the audio thread. It works at half the rate of the output, which nothing in an engine can tell, and
    fills in the samples between. */
const WORKLET = `const synth=${synth};
registerProcessor('kaido-engine',class extends AudioWorkletProcessor{
constructor(o){super();this.e=synth(sampleRate/2,o.processorOptions.v);this.h=new Float32Array(64);this.p=0;this.live=true;
this.port.onmessage=m=>{if(m.data.end)this.live=false;else Object.assign(this.e.to,m.data)}}
process(_,[[d]]){if(this.h.length!==d.length/2)this.h=new Float32Array(d.length/2);const h=this.e.run(this.h);let p=this.p;
for(let i=0;i<h.length;i++){d[2*i]=(p+h[i])/2;d[2*i+1]=p=h[i]}this.p=p;return this.live}});`;

/** One engine that can be heard, with its pipework and the street around it. */
class Motor {
  constructor(ac, v, out, worklet) {
    this.v = v;
    this.ac = ac;
    this.g = ac.createGain();
    this.g.gain.value = 0.5;
    this.lp = ac.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.5;
    this.lp.frequency.value = 16000;
    const space = ac.createConvolver(),
      ir = spaceOf(v, ac.sampleRate),
      b = ac.createBuffer(2, ir[0].length, ac.sampleRate);
    ir.forEach((d, i) => b.getChannelData(i).set(d));
    space.normalize = false;
    space.buffer = b;
    if (worklet) {
      this.node = new AudioWorkletNode(ac, 'kaido-engine', {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { v },
      });
      this.send = (o) => this.node.port.postMessage(o);
    } else {
      // browsers without audio worklets run it between frames
      const e = synth(ac.sampleRate, v);
      this.node = ac.createScriptProcessor(1024, 0, 1);
      this.node.onaudioprocess = (q) => e.run(q.outputBuffer.getChannelData(0));
      this.send = (o) => Object.assign(e.to, o);
    }
    this.node.connect(space);
    space.connect(this.lp);
    this.lp.connect(this.g);
    this.g.connect(out);
  }
  stop() {
    this.send({ on: 0 });
    setTimeout(() => {
      this.send({ end: 1 });
      this.node.onaudioprocess = null;
      this.node.disconnect();
      this.g.disconnect();
    }, 400);
  }
}
// Fully synthesised: voice.js says how a car is built, synth.js runs its engine.
export class Sound {
  constructor() {
    this.vol = 0.7;
    this.kick = 0;
  }
  start() {
    if (this.ac) {
      this.ac.resume();
      return;
    }
    try {
      const ac = (this.ac = new (window.AudioContext || window.webkitAudioContext)());
      this.out = ac.createGain();
      this.out.gain.value = this.vol;
      const cp = ac.createDynamicsCompressor();
      cp.threshold.value = -14;
      cp.ratio.value = 5;
      this.out.connect(cp);
      cp.connect(ac.destination);
      const n = (this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)),
        d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.wind = this.loopN('bandpass', 500, 0.5);
      this.road = this.loopN('lowpass', 160, 0.4);
      this.skid = this.loopN('bandpass', 950, 6);
      this.skid2 = this.loopN('bandpass', 1500, 9);
      this.nos = this.loopN('highpass', 2600, 0.4);
      this.pan = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
      this.pan.connect(this.out);
      this.ready = Promise.resolve(false);
      if (ac.audioWorklet) {
        const add = (url) => ac.audioWorklet.addModule(url).then(() => true);
        // a page opened from the disk may not load a blob, but it may load an address that holds the code itself
        this.ready = add(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
          .catch(() => add('data:text/javascript;charset=utf-8,' + encodeURIComponent(WORKLET)))
          .catch(() => false);
      }
    } catch (e) {
      this.ac = null;
    }
  }
  loopN(type, f, q) {
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const b = this.ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    const g = this.ac.createGain();
    g.gain.value = 0;
    s.connect(b);
    b.connect(g);
    g.connect(this.out);
    s.start();
    return { g, b };
  }
  /** Gives the player's car its voice. `done` is called when it can be heard, or at once where there is no sound. */
  engine(spec, cls, done = () => {}) {
    if (!this.ac || !spec.eng) return done();
    const v = voiceOf(spec, cls),
      want = (this.want = [v.id, v.turbo].join());
    this.ready.then((worklet) => {
      if (this.want !== want) return; // another car has been picked since
      if (this.eng?.want !== want) {
        this.eng?.stop();
        this.eng = new Motor(this.ac, v, this.out, worklet);
        this.eng.want = want;
      }
      done();
    });
  }
  /** The rival nearest to the player: { spec, cls, rpm, load, boost, v, d metres away, pan -1 to 1, closing m/s }, or nothing. */
  near(o) {
    if (!this.ac) return;
    if (!o || this.whoId !== o.spec.id) {
      this.whoId = o?.spec.id;
      this.other?.stop();
      this.other = null;
    }
    if (!o) return;
    if (!this.other) {
      this.ready.then((worklet) => {
        if (this.whoId === o.spec.id && !this.other) this.other = new Motor(this.ac, voiceOf(o.spec, o.cls), this.pan, worklet);
      });
      return;
    }
    // coming closer it sounds higher, going away lower
    const rpm = Math.min(o.rpm * (1 + clamp(o.closing, -60, 60) / 340), o.spec.eng.red * 0.985);
    this.other.send({ rpm, load: o.load, boost: o.boost, v: o.v, on: 1, cut: o.cut });
    this.set(this.other.g.gain, 0.42 / (1 + (o.d / 9) ** 2), 0.08);
    this.set(this.other.lp.frequency, 9000 / (1 + o.d / 12), 0.08);
    if (this.pan.pan) this.set(this.pan.pan, clamp(o.pan, -0.85, 0.85), 0.08);
  }
  set(p, v, k = 0.04) {
    p.setTargetAtTime(v, this.ac.currentTime, k);
  }
  update(o) {
    if (!this.ac || !this.eng) return;
    const k = +o.on || 0, // a share of full volume, or yes and no
      now = this.ac.currentTime;
    this.eng.send({
      rpm: o.rpm,
      load: o.load,
      boost: o.boost,
      v: o.v,
      on: k,
      cut: o.cut || now < this.kick ? 1 : 0,
      braking: o.braking ? 1 : 0,
      inside: o.inside ? 1 : 0,
    });
    const w = clamp(o.v / 85);
    this.set(this.wind.g.gain, k * w * w * 0.22 * (o.inside ? 0.5 : 1) * (1 - 0.6 * (o.tow || 0)));
    this.set(this.wind.b.frequency, 350 + w * 900);
    this.set(this.road.g.gain, k * w * 0.3);
    // tyres howl higher the faster they slide, and never quite steadily
    const howl = 760 + o.v * 7 + 50 * Math.sin(now * 23) + 35 * Math.sin(now * 37);
    this.set(this.skid.b.frequency, howl);
    this.set(this.skid2.b.frequency, howl * 1.52);
    this.set(this.skid.g.gain, k * o.skid * 0.22);
    this.set(this.skid2.g.gain, k * o.skid * o.skid * 0.16);
    this.set(this.nos.g.gain, k * o.nos * 0.09);
  }
  /** A backfire. */
  bang() {
    this.eng?.send({ bang: 1 });
  }
  burst(f, q, g, len, type = 'bandpass', f2) {
    if (!this.ac) return;
    const ac = this.ac,
      t = ac.currentTime,
      s = ac.createBufferSource(),
      b = ac.createBiquadFilter(),
      a = ac.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + len);
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(b);
    b.connect(a);
    a.connect(this.out);
    s.start(t, Math.random());
    s.stop(t + len);
  }
  tone(f, len, g = 0.12, type = 'sine') {
    if (!this.ac) return;
    const ac = this.ac,
      t = ac.currentTime,
      o = ac.createOscillator(),
      a = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(a);
    a.connect(this.out);
    o.start();
    o.stop(t + len);
  }
  // two quick presses of a dual-tone horn
  horn(k = 1, n = 2) {
    if (!this.ac) return;
    const ac = this.ac,
      t0 = ac.currentTime,
      lp = ac.createBiquadFilter(),
      a = ac.createGain();
    lp.type = 'lowpass';
    lp.frequency.value = 2600 * k;
    a.gain.value = 0;
    lp.connect(a);
    a.connect(this.out);
    const len = n === 2 ? 0.16 : 0.5;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.27;
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(0.16 * k, t + 0.012);
      a.gain.setValueAtTime(0.16 * k, t + len);
      a.gain.linearRampToValueAtTime(0, t + len + 0.04);
    }
    for (const f of [418, 524]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * (k < 1 ? 0.8 : 1);
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + n * 0.3 + 0.4);
    }
  }
  /** Changing gear: the throttle shuts for a moment, and the engine does the rest. */
  shift() {
    if (!this.eng || this.eng.v.kind === 'ev') return;
    this.kick = this.ac.currentTime + 0.1;
    this.burst(170, 0.9, 0.14, 0.07, 'lowpass');
  }
  crash(k) {
    this.burst(320, 0.6, 0.9 * k, 0.5, 'lowpass', 70);
    this.burst(2400, 0.8, 0.5 * k, 0.35, 'bandpass', 700);
    this.tone(62, 0.3, 0.5 * k);
  }
  pass() {
    this.burst(700, 0.9, 0.28, 0.45, 'bandpass', 240);
  }
  volume(v) {
    this.vol = v;
    if (this.ac) this.set(this.out.gain, v);
  }
}
