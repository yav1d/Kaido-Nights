import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
// Two builds: one file with everything inside (kaido-nights.html), and a web version (dist/) whose car bodies are
// files beside the page, read only when a car that wears them is first built.
const make = (web) =>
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
    plugins: web
      ? [
          {
            name: 'scan-files',
            setup(b) {
              b.onLoad({ filter: /\.bin$/ }, (a) => ({
                contents: 'export default ' + JSON.stringify('scans/' + path.basename(a.path)),
                loader: 'js',
              }));
            },
          },
        ]
      : [],
  }).then((r) => {
    const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
    return fs.readFileSync('src/index.html', 'utf8').replace('<!--GAME-->', () => '<script>' + js + '</script>');
  });
const [one, web] = await Promise.all([make(false), make(true)]);
fs.mkdirSync('dist/scans', { recursive: true });
for (const f of fs.readdirSync('src/cars/scans')) fs.copyFileSync('src/cars/scans/' + f, 'dist/scans/' + f);
fs.writeFileSync('dist/index.html', web);
fs.writeFileSync('kaido-nights.html', one);
console.log(`single file ${(one.length / 1024) | 0} KB, web page ${(web.length / 1024) | 0} KB + bodies`);
