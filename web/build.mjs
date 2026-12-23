// Compila o shell e os MFEs, cada um para a sua pasta em dist/. Uso: node build.mjs [projeto...]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const todos = Object.keys(JSON.parse(readFileSync('angular.json', 'utf8')).projects);
const fila = process.argv.length > 2 ? process.argv.slice(2) : todos;

const compilar = (projeto) =>
  new Promise((ok, erro) => {
    const p = spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', projeto]);
    let saida = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (saida += d));
    p.on('close', (codigo) => {
      console.log(`${codigo ? 'FALHOU' : 'ok'}  ${projeto}`);
      codigo ? erro(new Error(`${projeto}\n${saida}`)) : ok();
    });
  });

// Três por vez: cada compilação ocupa um núcleo e centenas de MB.
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let p; (p = fila.shift()); ) await compilar(p);
  }),
).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
