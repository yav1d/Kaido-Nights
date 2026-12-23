import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
// Three builds: one file with everything inside (kaido-nights.html), a web version (dist/) whose car bodies are files
// beside the page, read only when a car that wears them is first built, and the iPhone page (iphone.html), which reads
// the same files from src/ because it sits at the top of the project.
const THUMBS = 'src/garage/thumbs',
  SHOTS = 'src/world/shots',
  RIMS = 'src/garage/rims',
  webp = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.webp')) : []),
  // name the game imports: [folder here, folder beside the page, files]
  PICS = { thumbs: [THUMBS, 'thumbs/', webp(THUMBS)], shots: [SHOTS, 'shots/', webp(SHOTS)], rims: [RIMS, 'rims/', webp(RIMS)] };
const make = (web, phone) =>
  build({
    entryPoints: ['src/main.js'],
    bundle: true,
    minify: true,
    format: 'iife',
    write: false,
    target: 'es2022',
    charset: 'utf8',
    loader: { '.bin': 'binary' },
    legalComments: 'none',
    plugins: [
      {
        // the pictures of the cars, tracks and stored wheels, by id: inline in the single file, files beside the page on the web
        name: 'pictures',
        setup(b) {
          b.onResolve({ filter: /^(thumbs|shots|rims)$/ }, (a) => ({ path: a.path, namespace: 'pictures' }));
          b.onLoad({ filter: /.*/, namespace: 'pictures' }, (a) => {
            const [dir, to, files] = PICS[a.path],
              url = (f) =>
                phone
                  ? dir + '/' + f
                  : web
                    ? to + f
                    : 'data:image/webp;base64,' + fs.readFileSync(dir + '/' + f).toString('base64');
            return { contents: JSON.stringify(Object.fromEntries(files.map((f) => [f.slice(0, -5), url(f)]))), loader: 'json' };
          });
        },
      },
      ...(web
        ? [
            {
              name: 'scan-files',
              setup(b) {
                b.onLoad({ filter: /\.bin$/ }, (a) => ({
                  contents: 'export default ' + JSON.stringify((phone ? 'src/cars/scans/' : 'scans/') + path.basename(a.path)),
                  loader: 'js',
                }));
              },
            },
          ]
        : []),
    ],
  }).then((r) => {
    const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
    // the drag garage's own styles go last, after the phone's where there are any
    return fs
      .readFileSync('src/index.html', 'utf8')
      .replace('</head>', () => '<style>' + fs.readFileSync('src/drag/glass.css', 'utf8') + '</style></head>')
      .replace('<!--GAME-->', () => '<script>' + js + '</script>');
  });
const [one, web, plain] = await Promise.all([make(false), make(true), make(true, true)]);
// the same page, marked as the phone's, with its own styles after the shared ones
const phone = plain
  .replace('<html lang="en">', '<html lang="en" class="phone">')
  .replace(/<meta name="viewport"[^>]*>/, () => fs.readFileSync('src/phone/head.html', 'utf8').trim())
  .replace(/<\/style>(?=\s*<style>)/, () => '</style><style>' + fs.readFileSync('src/phone/phone.css', 'utf8') + '</style>')
  .replace('<div id="stage">', () => fs.readFileSync('src/phone/turn.html', 'utf8').trim() + '<div id="stage">');
fs.mkdirSync('dist/scans', { recursive: true });
for (const f of fs.readdirSync('src/cars/scans')) fs.copyFileSync('src/cars/scans/' + f, 'dist/scans/' + f);
for (const [dir, to, files] of Object.values(PICS)) {
  fs.mkdirSync('dist/' + to, { recursive: true });
  for (const f of files) fs.copyFileSync(dir + '/' + f, 'dist/' + to + f);
}
// the page knows which build it is, and version.json says which one is current, so an old page left open can tell
const hash = createHash('sha256').update(web);
for (const f of fs.readdirSync('src/cars/scans').sort()) hash.update(fs.readFileSync('src/cars/scans/' + f));
const id = hash.digest('hex').slice(0, 12);
fs.writeFileSync('dist/version.json', JSON.stringify({ build: id }));
fs.writeFileSync('dist/index.html', web.replace('BUILD_ID', id));
fs.writeFileSync('kaido-nights.html', one);
fs.writeFileSync('iphone.html', phone);
console.log(
  `single file ${(one.length / 1024) | 0} KB, web page ${(web.length / 1024) | 0} KB + bodies, iPhone page ${(phone.length / 1024) | 0} KB + bodies`,
);
