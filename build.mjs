import { build } from 'esbuild';
import fs from 'fs';
const r = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: 'es2022',
  charset: 'utf8',
  loader: { '.bin': 'binary' },
  legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/index.html', 'utf8').replace('<!--GAME-->', () => '<script>' + js + '</script>');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
fs.writeFileSync('kaido-nights.html', html);
console.log(((html.length / 1024) | 0) + ' KB');
