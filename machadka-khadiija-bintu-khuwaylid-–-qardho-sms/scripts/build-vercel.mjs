// Builds the app for Vercel using the Build Output API (v3):
//   .vercel/output/static            -> the Vite build (dist/), served by Vercel's CDN
//   .vercel/output/functions/api.func -> server.ts bundled into one file, serving /api/*
// Run after `vite build` (npm run build:vercel). Vercel uses .vercel/output as-is.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, '.vercel', 'output');
const distDir = path.join(root, 'dist');
const funcDir = path.join(out, 'functions', 'api.func');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('dist/index.html is missing: run `vite build` first.');
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(funcDir, { recursive: true });

// 1. Static files
fs.cpSync(distDir, path.join(out, 'static'), { recursive: true });

// 2. The API function: every dependency bundled in, so no node_modules are needed.
await build({
  entryPoints: [path.join(root, 'server.ts')],
  outfile: path.join(funcDir, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // vite is only loaded by the local dev server; pg-native is an optional pg add-on.
  external: ['vite', 'pg-native'],
  // CommonJS packages inside an ESM bundle still call require() for Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});

fs.writeFileSync(
  path.join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false, // Express parses bodies itself
      supportsResponseStreaming: true,
      maxDuration: 60,
      regions: ['fra1'], // Frankfurt, next to the Neon database (eu-central-1)
    },
    null,
    2
  )
);

// 3. Routing: /api/* -> function, real files from the CDN, everything else -> the SPA.
fs.writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        {
          src: '^/assets/(.*)$',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { src: '^/api(?:/.*)?$', dest: '/api' },
        // Bogga (index.html) ha la kaydin (cache): app-ka iyo browser-ku had iyo jeer ha helaan nooca ugu dambeeyay
        {
          src: '^/(?!assets/)(?!api)(?!icons/)(.*)$',
          headers: { 'cache-control': 'no-cache, no-store, must-revalidate' },
          continue: true,
        },
        { src: '^/privacy/?$', dest: '/privacy.html' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2
  )
);

const size = fs.statSync(path.join(funcDir, 'index.mjs')).size;
console.log(`Vercel output ready: .vercel/output (function bundle ${(size / 1024 / 1024).toFixed(1)} MB)`);
