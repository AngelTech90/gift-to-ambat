import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

function findFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      findFiles(full, out);
    } else if (st.isFile()) {
      out.push(full);
    }
  }
  return out;
}

export function copyEngine(
  stockfishDir = join(process.cwd(), 'node_modules/stockfish'),
  outDir = join(process.cwd(), 'public/engine'),
): { ok: true; files: string[] } | { ok: false; reason: string } {
  const all = findFiles(stockfishDir);
  const jsFile = all.find((f) => /^stockfish.*lite-single.*\.js$/.test(basename(f)));
  const wasmFile = all.find((f) => /^stockfish.*lite-single.*\.wasm$/.test(basename(f)));

  if (!jsFile || !wasmFile) {
    return { ok: false, reason: `Missing stockfish*lite-single*.{js,wasm} in ${stockfishDir}` };
  }

  mkdirSync(outDir, { recursive: true });
  const jsOut = join(outDir, basename(jsFile));
  const wasmOut = join(outDir, basename(wasmFile));
  copyFileSync(jsFile, jsOut);
  copyFileSync(wasmFile, wasmOut);
  return { ok: true, files: [basename(jsFile), basename(wasmFile)] };
}

if (import.meta.main) {
  const res = copyEngine();
  if (!res.ok) {
    console.error(res.reason);
    process.exit(3);
  }
  console.log(`Copied engine files to public/engine: ${res.files.join(', ')}`);
}
