// Un solo archivo HTML que se abre con doble clic, sin servidor.
const fs = require('fs');
const js = require('esbuild').buildSync({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'chrome120', write: false, legalComments: 'none' }).outputFiles[0].text;
const read = f => fs.readFileSync('src/' + f, 'utf8');
const html = read('index.html').replace('/*CSS*/', () => read('style.css')).replace('/*APP*/', () => js.replaceAll('</script', '<\\/script'));
fs.writeFileSync('Director.html', html);
console.log(`Director.html ${(html.length / 1048576).toFixed(2)} MB`);
