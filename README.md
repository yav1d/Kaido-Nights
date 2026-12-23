# Kaido Nights

3D highway racing game. [Play it in your browser](https://yav1d.github.io/Kaido-Nights/) in Chrome or Edge. On an iPhone, open
[the iPhone version](https://yav1d.github.io/Kaido-Nights/iphone.html) in Safari.

## Where things are

| Looking for | File |
| --- | --- |
| Every car: shape, colors, engine, category | `src/cars/specs.js` |
| Car body builder, wheels, wings, paint finishes, lamps | `src/cars/carmodel.js` |
| Curved body surface math | `src/cars/shell.js` |
| Interiors, dashboards, steering wheels, helmet | `src/cars/cabin.js` |
| Carbon and trim of the Zafiro Aperta | `src/cars/aperta.js` |
| Cars built from a stored 3D model, and the models | `src/cars/scan.js`, `src/cars/scans/` |
| Number plates by country | `src/cars/plates.js` |
| Tracks: names, lanes, length, sky, light | `src/world/env.js` |
| Road shape | `src/world/track.js` |
| Scenery: buildings, barriers, signs | `src/world/world.js` |
| Engine, horn and crash sounds | `src/engine/audio.js` |
| Motion blur, bloom, color | `src/engine/post.js` |
| Small shared helpers | `src/engine/util.js` |
| Driving, rivals, traffic, horn reactions, cameras, Garage, keys | `src/main.js` |
| Menus and their styling | `src/index.html` |
| Main menu: idle camera, exhaust, throttle blip | `src/menu/showroom.js` |
| Track pictures in the menu | `src/world/shots/` |
| Garage: loading cars in the background | `src/garage/loader.js` |
| Garage: classes, filters, search, sorting | `src/garage/filter.js` |
| Garage: the All Cars grid, and its pictures | `src/garage/grid.js`, `src/garage/thumbs/` |
| Drag mode: engine, gears, grip, nitrous (no graphics) | `src/drag/physics.js` |
| Drag mode: lights, false starts, rivals, results (no graphics) | `src/drag/race.js` |
| Drag mode: parts, ratings | `src/drag/cardata.js` |
| Drag mode: driven wheels, wheelspin, grip threshold | `src/drag/traction.js` |
| Drag mode: camera beside the car | `src/drag/camera.js` |
| Drag mode: body pitch, smoke, flames, blurred rims | `src/drag/juice.js` |
| Drag mode: what the cars cost | `src/drag/prices.js` |
| Drag mode: brackets, stakes, XP, pink slips | `src/drag/lobby.js` |
| Drag mode: screens | `src/drag/mode.js` |
| Drag mode: rev counter | `src/drag/dial.js` |
| Drag mode: layout of the garage, computer and phone | `src/drag/glass.css` |
| iPhone version: touch buttons, layout | `src/phone/pad.js`, `src/phone/phone.css` |
| Tests (`npm test`) | `test/` |
| Web start page | `index.html` |

Useful words to search in `src/main.js`: `function drive`, `function ai`, `function honk`,
`function answer`, `function paddle`, `function camera`, `function cluster`, `function dash`,
`function renderGarage`, `function outfit`, `keydown`.

## Keys

W gas, S brake, A and D change lane, Space nitrous (and the slipstream slingshot, if set to Space),
Shift gear up, Ctrl (or Q) gear down, E horn and light flash, C camera, R look back, hold a mouse
button and drag to look around, H hide display, F full screen, G garage, Esc pause.
In the menu: left and right change car, V opens All Cars, and the gear button holds the settings.

In a drag race: W gas, Space launch, E or Right Shift gear up, Q or Ctrl gear down, N or Left Shift nitrous, C side or chase
camera, Esc pause. The same controls are buttons on the screen.

## On an iPhone

`iphone.html` is the same game with buttons on the screen, held sideways. The gas is automatic: tap the arrows to change
lane, and use Brake, Nitrous and the horn. Drag the road to look around. Settings can switch the gas to a pedal and the
gearbox to manual, which adds + and − buttons. For full screen, tap Share, then Add to Home Screen. It needs iOS 16.4.

## Rebuild after a change

Needs Node.js. Run `npm install` once, then `npm run build`. It writes three versions:

- `kaido-nights.html`: the computer version. It reads the car bodies and pictures from `src/`, so keep it beside that folder.
  Browsers block that for a page opened by double-clicking, so open it through the web link or a local server.
- `dist/index.html` plus `dist/scans/`, `dist/thumbs/` and `dist/shots/`: a small page that fetches each car body only when it
  is needed, behind a loading screen with a preview of the road. Serve the whole `dist` folder.
- `iphone.html`: the iPhone version. It reads the same files from `src/`.

## 3D models

Several car bodies come from Sketchfab models, converted and stripped of badges. Their authors and
licenses are listed in the game's Credits tab (from the `credit` field in `src/cars/specs.js`).
Some are licensed for non-commercial use only (CC BY-NC and CC BY-NC-SA). Six use the Sketchfab
Standard license, which does not allow redistributing the model in a free download, so check those
before sharing the game widely.

## Third-party code

`kaido-nights.html` includes [three.js](https://threejs.org), used under the MIT License:

> The MIT License
> 
> Copyright © 2010-2025 three.js authors
> 
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
> 
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
> 
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
> THE SOFTWARE.
