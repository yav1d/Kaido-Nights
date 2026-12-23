/* The parked car on the main menu: how the camera drifts round it, how it idles, and the blip of throttle when a
   car takes its place. Plain functions: the caller owns the camera, the smoke and the sound.                       */
export const SHOWROOM = {
  camera: {
    turn: 0.055, // radians a second round the car
    height: [0.62, 1.55], // lowest and highest point of the drift, metres
    heightTime: 34, // seconds from low to high and back
    distance: [5.5, 6.7], // nearest and farthest
    distanceTime: 47,
    rest: 3, // seconds of peace after the player lets go of the mouse
    ease: 2.5, // seconds to get moving again
  },
  exhaust: { rate: 8, revRate: 46, speed: 0.55, rise: 0.22, size: 0.15, strength: 0.13 },
  // lamps that go round with the camera, so the side on show is lit wherever the sun of the track stands:
  // [metres to the camera's right of the car, up, toward the camera, brightness]
  lamps: [
    [-3.4, 3.6, 4.2, 95],
    [4.4, 2.2, 3.4, 60],
    [0.4, 5.2, -1.2, 40],
  ],
  lampColor: 0xfff1e2,
  tail: 2.5, // brightness of the tail lamps; 1.25 is a car driving by day
  rev: { time: 1.55, first: 0.66, second: 0.46, volume: 0.62 }, // two blips, as shares of the red line
};
const smooth = (x) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};
const swing = ([a, b], t, time) => a + (b - a) * (0.5 - 0.5 * Math.cos((t / time) * Math.PI * 2 + 1.1));

/** The slow drift. `touch()` while the player moves the camera; `step` says how far to turn and where to float. */
export class Drift {
  constructor(still = false) {
    this.still = still; // the player asked their system for less motion
    this.t = 0;
    this.calm = SHOWROOM.camera.rest + SHOWROOM.camera.ease;
  }
  touch() {
    this.calm = 0;
  }
  step(dt) {
    const C = SHOWROOM.camera;
    this.calm += dt;
    const k = this.still ? 0 : smooth((this.calm - C.rest) / C.ease);
    this.t += dt * k;
    return {
      k,
      turn: C.turn * k * dt,
      height: swing(C.height, this.t, C.heightTime),
      distance: swing(C.distance, this.t, C.distanceTime),
    };
  }
}

/** Engine speed, throttle and loudness `t` seconds into the blip; null once it is over. */
export function revAt(t, eng) {
  const R = SHOWROOM.rev;
  if (t < 0 || t >= R.time) return null;
  const blip = (at, up, down) => (t < at ? 0 : t < at + up ? smooth((t - at) / up) : Math.exp(-(t - at - up) / down)),
    a = blip(0.05, 0.22, 0.2) * R.first,
    b = blip(0.62, 0.17, 0.24) * R.second,
    low = eng.idle || 0;
  return {
    rpm: low + (eng.red - low) * Math.min(1, a + b),
    load: (t > 0.05 && t < 0.27) || (t > 0.62 && t < 0.79) ? 1 : 0.1,
    on: R.volume * smooth(t / 0.06) * smooth((R.time - t) / 0.5),
  };
}
