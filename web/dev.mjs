// Desenvolvimento, em http://localhost:4300. Uso: npm start -- [mfe...]
// O shell recarrega sozinho. Os MFEs citados são recompilados a cada mudança: recarregue a página.
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';

if (!existsSync('dist/mfe')) {
  const { status } = spawnSync(process.execPath, ['build.mjs'], { stdio: 'inherit' });
  if (status) process.exit(status);
}

// Entrega dist/mfe direto do disco. O servidor do Angular só veria os arquivos que já existiam.
const TIPOS = { js: 'text/javascript', json: 'application/json', map: 'application/json' };
createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  res.setHeader('Content-Type', TIPOS[pathname.split('.').at(-1)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  createReadStream('dist' + pathname)
    .on('error', () => res.writeHead(404).end())
    .pipe(res);
}).listen(4301, '127.0.0.1');

const ng = (...args) =>
  spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', ...args], { stdio: 'inherit' });
ng('serve', 'web').on('exit', (codigo) => process.exit(codigo ?? 0));
for (const mfe of process.argv.slice(2)) ng('build', mfe, '--configuration', 'development', '--watch');
