import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIECE_TYPES, TEAM_IDS, type PieceType, type TeamId } from '../src/shared/types.ts';
import { TEAMS } from '../src/client/teams.ts';

const PIECE_BADGE: Record<PieceType, string> = {
  k: '♔',
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};

function escapeXml(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function renderPlaceholderSvg(teamId: TeamId, piece: PieceType): string {
  const team = TEAMS[teamId];
  const charName = team.pieces[piece].name;
  const badge = PIECE_BADGE[piece];
  const letter = piece.toUpperCase();
  const color = team.themeColor;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="g" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${color}" stop-opacity="1"/>
    </radialGradient>
  </defs>
  <ellipse cx="128" cy="230" rx="74" ry="14" fill="rgba(0,0,0,0.32)"/>
  <circle cx="128" cy="124" r="90" fill="${color}" stroke="#ffffff" stroke-width="6"/>
  <circle cx="128" cy="124" r="86" fill="url(#g)"/>
  <text x="128" y="130" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="82" font-weight="800" fill="#ffffff" stroke="rgba(0,0,0,0.45)" stroke-width="3">${badge}</text>
  <rect x="34" y="182" width="188" height="36" rx="18" fill="rgba(15,23,42,0.85)" stroke="#ffffff" stroke-width="2"/>
  <text x="128" y="206" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700" fill="#ffffff">${escapeXml(letter + ' · ' + charName)}</text>
</svg>
`;
}

export function genPlaceholders(spritesDir = join(process.cwd(), 'public/assets/sprites')): number {
  let count = 0;
  for (const teamId of TEAM_IDS) {
    const dir = join(spritesDir, teamId);
    mkdirSync(dir, { recursive: true });
    for (const piece of PIECE_TYPES) {
      const file = join(dir, `${piece}.svg`);
      writeFileSync(file, renderPlaceholderSvg(teamId, piece), 'utf8');
      count++;
    }
  }
  return count;
}

if (import.meta.main) {
  try {
    const count = genPlaceholders();
    console.log(`Generated ${count} placeholder sprites in public/assets/sprites`);
  } catch (err) {
    console.error('Failed to generate placeholder sprites:', err);
    process.exit(1);
  }
}
