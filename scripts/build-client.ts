import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { BunPlugin } from 'bun';

const distDir = join(process.cwd(), 'public/dist');
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

const cssChunks: string[] = [];

function hashPath(filePath: string): string {
  let h = 2166136261;
  for (let i = 0; i < filePath.length; i++) {
    h ^= filePath.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

const cssModulesPlugin: BunPlugin = {
  name: 'css-modules-plugin',
  setup(build) {
    build.onLoad({ filter: /\.module\.css$/ }, (args) => {
      const raw = readFileSync(args.path, 'utf8');
      const suffix = hashPath(args.path);
      const prefix = basename(args.path, '.module.css');
      const map: Record<string, string> = {};

      // Rewrite class selectors (.foo) outside of values/decimals (e.g. 0.5rem, .9)
      const transformed = raw.replace(/(^|[^\w\d-])\.([a-zA-Z_][a-zA-Z0-9_-]*)/g, (_m, lead: string, cls: string) => {
        const scoped = `${prefix}_${cls}_${suffix}`;
        map[cls] = scoped;
        return `${lead}.${scoped}`;
      });

      cssChunks.push(`/* ${basename(args.path)} */\n${transformed}`);
      return {
        contents: `export default ${JSON.stringify(map)};`,
        loader: 'js',
      };
    });

    build.onLoad({ filter: /(?<!\.module)\.css$/ }, (args) => {
      const raw = readFileSync(args.path, 'utf8');
      cssChunks.push(`/* ${basename(args.path)} */\n${raw}`);
      return {
        contents: '',
        loader: 'js',
      };
    });
  },
};

const mainRes = await Bun.build({
  entrypoints: ['src/client/main.tsx'],
  outdir: './public/dist',
  target: 'browser',
  minify: true,
  plugins: [cssModulesPlugin],
});

if (!mainRes.success) {
  for (const log of mainRes.logs) console.error(log);
  process.exit(1);
}

writeFileSync(join(distDir, 'main.css'), cssChunks.join('\n\n'), 'utf8');

const workerRes = await Bun.build({
  entrypoints: ['src/client/bot/worker.ts'],
  outdir: './public/dist/bot',
  target: 'browser',
  minify: true,
});

if (!workerRes.success) {
  for (const log of workerRes.logs) console.error(log);
  process.exit(1);
}

console.log(`Built client + main.css (${cssChunks.length} CSS files) + bot worker`);
