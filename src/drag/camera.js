import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../engine/util.js';
/* The camera of a drag race. It always trails behind and beside the player's car, in two stages:

     1 chase      from the launch: both cars in the shot, aimed between them
     2 hero lock  the rival fades out of the aim between 180 m and 100 m to go, while the camera closes in on the player,
                  and stays there across the line

   Everything is worked out relative to the player's car and only then added to where that car is. The damping never has
   to chase a car doing 100 m/s, so nothing can stutter against it. Every damper is solved exactly for the length of the
   frame, so the shot is the same at 30 and at 144 frames per second. DRAG_CAMERA holds everything worth tuning.     */
export const DRAG_CAMERA = {
  // where the camera sits from the player's car, in metres: along the strip (+ is ahead), out to the side, and up
  startCameraOffset: { along: -9.2, side: 3.2, height: 2.7 },
  closeInCameraOffset: { along: -5.2, side: 2.7, height: 1.45 },
  lookOffset: { along: 0.6, side: 0, height: 0.75 }, // the point on a car the camera aims at
  opponentInfluence: 0.4, // how far the aim sits toward the rival: 0 is the player, 1 the rival
  maxFramingGap: 15, // metres apart at which the rival is let go
  finishLockDistance: 100, // metres to go at which only the player counts...
  taperWindow: 80, // ...reached over this many metres before that
  smoothTime: 0.35, // seconds the camera takes to settle; higher is softer
  fov: 52, // degrees standing still
  fovBoost: 9, // degrees added by speed
  fovSpeed: 160, // mph at which all of it is in
  lagPerAccel: 0.055, // metres it falls behind for each m/s2
  lagTime: 0.16, // seconds that takes to build up and die away
  launchKick: 1.4, // m/s it is thrown back by a launch...
  shiftKick: 0.8, // ...by a gear change
  perfectKick: 2.4, // ...and by a perfect one
  maxLag: 1.1,
  nosShake: 0.012, // metres
};
const MPH = 2.23694;

/** Critically damped follower: gets there as fast as it can without overshooting. The step is exact for any dt. */
export class SmoothDamp {
  constructor(x = 0) {
    this.x = x;
    this.v = 0;
  }
  kick(v) {
    this.v += v;
  }
  set(x) {
    this.x = x;
    this.v = 0;
  }
  step(to, time, dt) {
    const w = 2 / Math.max(time, 1e-4),
      d = this.x - to,
      k = this.v + w * d,
      e = Math.exp(-w * dt);
    this.v = (this.v - w * k * dt) * e;
    return (this.x = to + (d + k * dt) * e);
  }
}
/** 1 while both cars share the shot, 0 once the camera has locked on to the player. */
export const chase = (remaining, C = DRAG_CAMERA) =>
  smooth(C.finishLockDistance, C.finishLockDistance + C.taperWindow, remaining);
/** How far the aim sits toward the rival right now. */
export const opponentInfluence = (remaining, gap, C = DRAG_CAMERA) =>
  C.opponentInfluence * chase(remaining, C) * (1 - smooth(0, C.maxFramingGap, Math.abs(gap)));
const KEYS = ['along', 'side', 'height'];
export class DragCamera {
  constructor() {
    const C = DRAG_CAMERA;
    this.eye = KEYS.map((k) => new SmoothDamp(C.startCameraOffset[k]));
    this.rival = [new SmoothDamp(), new SmoothDamp()]; // how far the aim leans to the rival, along and across
    this.lag = new SmoothDamp();
    this.fov = C.fov;
    this.influence = 0;
    this.fresh = true;
    this.t = 0;
    this.at = new THREE.Vector3();
  }
  event(e) {
    const C = DRAG_CAMERA;
    if (e.type === 'launch') this.lag.kick(-C.launchKick);
    if (e.type === 'shift') this.lag.kick(-(e.q === 'perfect' ? C.perfectKick : C.shiftKick));
  }
  /**
   * The shot for this frame, relative to the player's car. No drawing in here, so the tests can run it.
   * @param remaining metres from the player's car to the finish line, negative once it is across
   * @param gap how far the rival is ahead along the strip
   * @param across how far the rival's lane is to the side
   */
  solve(dt, { remaining, gap, across, acc, v, nos = false }) {
    const C = DRAG_CAMERA,
      T = C.smoothTime,
      L = C.lookOffset,
      k = 1 - chase(remaining);
    this.t += dt;
    this.influence = opponentInfluence(remaining, gap);
    // the first frame is already the finished shot
    if (this.fresh) [gap, across].forEach((d, i) => this.rival[i].set(d * this.influence));
    this.fresh = false;
    const rival = [gap, across].map((d, i) => this.rival[i].step(d * this.influence, T, dt)),
      lag = clamp(this.lag.step(-Math.max(0, acc) * C.lagPerAccel, C.lagTime, dt), -C.maxLag, 0),
      eye = KEYS.map((q, i) => this.eye[i].step(lerp(C.startCameraOffset[q], C.closeInCameraOffset[q], k), T, dt)),
      look = [L.along + rival[0], L.side + rival[1], L.height];
    this.fov = damp(this.fov, C.fov + C.fovBoost * clamp((v * MPH) / C.fovSpeed), 5, dt);
    // only the camera itself is left behind by a launch, so the car pulls away inside the frame
    eye[0] += lag;
    if (nos) {
      // a tremble made of smooth waves: fast enough to feel, but never a jump from one frame to the next
      eye[1] += Math.sin(this.t * 61) * C.nosShake * 0.6;
      eye[2] += (Math.sin(this.t * 47) + Math.sin(this.t * 73)) * C.nosShake * 0.5;
    }
    return { eye, look, fov: this.fov };
  }
  /** @param o { a, b, c, length, shake, track }: the drawn cars, the player's simulated one, and the length of the race */
  step(dt, cam, { a, b, c, length, shake, track }) {
    const { eye, look, fov } = this.solve(dt, {
        remaining: length - (c.x || 0),
        gap: b ? b.s - a.s : 0,
        across: b ? b.lat - a.lat : 0,
        acc: c.launched && !c.et ? c.acc : 0,
        v: a.v,
        nos: c.nosOn,
      }),
      jolt = shake * 0.05;
    track().pos(a.s + eye[0] + Math.sin(this.t * 53) * jolt, a.lat + eye[1], eye[2] + Math.sin(this.t * 67) * jolt, cam.position);
    track().pos(a.s + look[0], a.lat + look[1], look[2], this.at);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.at);
    cam.near = 0.3;
    cam.fov = fov;
    cam.setViewOffset(1920, 1080, 0, 95, 1920, 1080);
    cam.updateProjectionMatrix();
  }
}
