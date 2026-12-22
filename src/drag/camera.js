import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../engine/util.js';
/* The camera of a drag race. It rides beside the player's car from the lights to the finish. What changes is
   how close it is, and how far the shot leans toward the rival.

     1 two cars   from the launch: a wider shot, slid a little toward the rival so both cars are in it
     2 hero lock  between 180 m and 100 m to go the rival's share fades to nothing while the camera moves in, and from
                  there the shot is the player's car alone, across the line and after it

   A close race ends on a third shot instead of the second:

     3 noses      over the same stretch the camera slides forward past the front of the cars and looks back at both noses,
                  side by side, until they are across the line

   It never looks ahead to the finish, and in the first two shots it does not turn at all: the camera and the point it aims
   at always shift together.
   Everything is worked out relative to the player's car and only then added to where that car is. The damping never has
   to chase a car doing 100 m/s, so nothing can stutter against it. Every damper is solved exactly for the length of the
   frame, so the shot is the same at 30 and at 144 frames per second. DRAG_CAMERA holds everything worth tuning.     */
export const DRAG_CAMERA = {
  // where the camera sits from the player's car, in metres: along the strip (+ is ahead), out to the side, and up
  startOffset: { along: -1.6, side: 6.9, height: 1.75 },
  closeInOffset: { along: -1.05, side: 4.9, height: 1.2 },
  lookOffset: { along: 0, side: 0, height: 0.7 }, // the point on the car it aims at
  baseOpponentWeight: 0.4, // how far the shot leans toward the rival: 0 is the player, 1 the rival
  maxFramingGap: 15, // metres apart at which the rival is let go
  finishLockDistance: 100, // metres to go at which only the player counts...
  lockTaperDistance: 80, // ...reached over this many metres before that
  closeRace: 8, // metres apart, or less, that make it a close race...
  closeRaceEnds: 12, // ...and at which it no longer is one
  noseOffset: { along: 2, side: 3.3, height: 0.95 }, // the camera in a close finish, along from the front bumper
  noseLook: { along: -0.45, side: -0.5, height: 0.62 }, // and what it aims at, from the same bumper
  // for each metre between the cars: a rival in front moves the shot toward it and the camera back a little; one behind
  // sends the camera further ahead, to where the player's own car no longer hides it
  noseWeight: 0.4,
  noseRoom: 0.4,
  noseAhead: 0.95,
  smoothTime: 0.35, // seconds the camera takes to settle; higher is softer
  fov: 52, // degrees standing still
  fovBoost: 9, // degrees added by speed
  fovSpeed: 160, // mph at which all of it is in
  lagPerAccel: 0.03, // metres it falls behind for each m/s2
  lagTime: 0.16, // seconds that takes to build up and die away
  launchKick: 1, // m/s it is thrown back by a launch...
  shiftKick: 0.8, // ...by a gear change
  perfectKick: 1.6, // ...and by a perfect one
  maxLag: 0.6,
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
export const shared = (remaining, C = DRAG_CAMERA) =>
  smooth(C.finishLockDistance, C.finishLockDistance + C.lockTaperDistance, remaining);
/** How far the shot leans toward the rival right now. */
export const opponentInfluence = (remaining, gap, C = DRAG_CAMERA) =>
  C.baseOpponentWeight * shared(remaining, C) * (1 - smooth(0, C.maxFramingGap, Math.abs(gap)));
/** 1 for a shot of both noses, 0 for the player's car alone: only near the finish, and only if the race is close. */
export const closeFinish = (remaining, gap, C = DRAG_CAMERA) =>
  (1 - shared(remaining, C)) * (1 - smooth(C.closeRace, C.closeRaceEnds, Math.abs(gap)));
const KEYS = ['along', 'side', 'height'];
export class DragCamera {
  constructor() {
    const C = DRAG_CAMERA;
    this.eye = KEYS.map((k) => new SmoothDamp(C.startOffset[k]));
    this.gap = new SmoothDamp(); // how far ahead the rival is, smoothed
    this.lag = new SmoothDamp();
    this.fov = C.fov;
    this.influence = 0;
    this.close = 0; // how much of a close finish this is...
    this.front = new SmoothDamp(); // ...and how far the camera has got to the noses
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
   * @param nose metres from the middle of the player's car to its front bumper
   */
  solve(dt, { remaining, gap, nose = 2.2, acc, v, nos = false }) {
    const C = DRAG_CAMERA,
      T = C.smoothTime,
      L = C.lookOffset,
      // it moves in for the finish, and also once the rival is too far away to be in the shot
      k = Math.max(1 - shared(remaining), smooth(C.maxFramingGap * 0.6, C.maxFramingGap, Math.abs(gap)));
    this.t += dt;
    this.influence = opponentInfluence(remaining, gap);
    // the first frame is already the finished shot
    if (this.fresh) this.gap.set(gap);
    this.fresh = false;
    // whatever the cars do after the line, the shot stays the one they crossed it in
    if (remaining > 0) {
      this.close = closeFinish(remaining, gap);
      this.last = gap;
    }
    const front = this.front.step(this.close, T, dt),
      from = [nose, 0, 0];
    // the weight itself is not smoothed over time, so it is exactly nothing from the lock to the line, unless it is close
    const apart = this.gap.step(this.last ?? gap, 0.2, dt),
      // metres between the cars, eased in from nothing so that changing places does not jolt the shot
      d = Math.hypot(apart, 1) - 1,
      room = apart > 0 ? [0, C.noseRoom * d, 0] : [C.noseAhead * d, 0, 0],
      lean = apart * this.influence + (apart > 0 ? C.noseWeight * d * front : 0),
      lag = clamp(this.lag.step(-Math.max(0, acc) * C.lagPerAccel, C.lagTime, dt), -C.maxLag, 0),
      eye = KEYS.map((q, i) => this.eye[i].step(lerp(C.startOffset[q], C.closeInOffset[q], k), T, dt)),
      look = KEYS.map((q, i) => lerp(L[q], from[i] + C.noseLook[q], front));
    KEYS.forEach((q, i) => (eye[i] = lerp(eye[i], from[i] + C.noseOffset[q] + room[i], front)));
    // the camera and its aim slide together: the car pulls away inside the frame, and the angle stays the same
    eye[0] += lag + lean;
    look[0] += lag + lean;
    this.fov = damp(this.fov, C.fov + C.fovBoost * clamp((v * MPH) / C.fovSpeed), 5, dt);
    if (nos) {
      // a tremble made of smooth waves: fast enough to feel, but never a jump from one frame to the next
      eye[1] += Math.sin(this.t * 61) * C.nosShake * 0.6;
      eye[2] += (Math.sin(this.t * 47) + Math.sin(this.t * 73)) * C.nosShake * 0.5;
    }
    // the further ahead it goes, the longer the lens, so the cars stay as big in the shot
    const away = (extra) => Math.hypot(C.noseOffset.along - C.noseLook.along + extra, C.noseOffset.side - C.noseLook.side),
      zoom = lerp(1, away(0) / away(room[0]), front);
    return { eye, look, fov: (Math.atan(Math.tan((this.fov * Math.PI) / 360) * zoom) * 360) / Math.PI };
  }
  /** @param o { a, b, c, length, shake, track }: the drawn cars, the player's simulated one, and the length of the race */
  step(dt, cam, { a, b, c, length, shake, track }) {
    const { eye, look, fov } = this.solve(dt, {
        remaining: length - (c.x || 0),
        gap: b ? b.s + b.hl - a.s - a.hl : 0,
        nose: a.hl,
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
    const w = 1080 * cam.aspect;
    cam.setViewOffset(w, 1080, 0, 95, w, 1080);
    cam.updateProjectionMatrix();
  }
}
