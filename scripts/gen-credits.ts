import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface CreditEntry {
  file: string;
  author: string;
  license: 'CC0' | 'CC-BY' | 'MIT' | 'fan-rip-private';
  url: string;
}

const VALID_LICENSES = new Set(['CC0', 'CC-BY', 'MIT', 'fan-rip-private']);

export function validateCredits(raw: unknown): { ok: true; entries: CreditEntry[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'credits.json must be an array' };
  }
  const entries: CreditEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `Entry ${i} must be an object` };
    }
    if (typeof item.file !== 'string' || item.file.trim() === '') {
      return { ok: false, error: `Entry ${i} missing file` };
    }
    if (typeof item.license !== 'string' || !VALID_LICENSES.has(item.license)) {
      return { ok: false, error: `Entry ${i} invalid license` };
    }
    if (item.license === 'CC-BY') {
      if (typeof item.author !== 'string' || item.author.trim() === '') {
        return { ok: false, error: `Entry ${i} (CC-BY) missing author` };
      }
      if (typeof item.url !== 'string' || item.url.trim() === '') {
        return { ok: false, error: `Entry ${i} (CC-BY) missing url` };
      }
    }
    entries.push({
      file: item.file,
      author: typeof item.author === 'string' ? item.author : '',
      license: item.license as CreditEntry['license'],
      url: typeof item.url === 'string' ? item.url : '',
    });
  }
  return { ok: true, entries };
}

export function genCredits(
  creditsJsonPath = join(process.cwd(), 'assets-src/credits.json'),
  outPath = join(process.cwd(), 'CREDITS.md'),
): { ok: true } | { ok: false; error: string } {
  if (!existsSync(creditsJsonPath)) {
    return { ok: false, error: `Missing ${creditsJsonPath}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(creditsJsonPath, 'utf8'));
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${String(err)}` };
  }
  const res = validateCredits(parsed);
  if (!res.ok) return res;

  const lines = [
    '# Asset Credits',
    '',
    '| File | Author | License | Source URL |',
    '|------|--------|---------|------------|',
    ...res.entries.map((e) => `| ${e.file} | ${e.author || '—'} | ${e.license} | ${e.url || '—'} |`),
    '',
  ];
  writeFileSync(outPath, lines.join('\n'), 'utf8');
  return { ok: true };
}

if (import.meta.main) {
  const res = genCredits();
  if (!res.ok) {
    console.error(res.error);
    process.exit(5);
  }
  console.log('Generated CREDITS.md');
}
