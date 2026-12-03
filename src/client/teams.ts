import type { PieceType, TeamId } from '../shared/types.ts';

export interface PieceDef {
  name: string;
}

export interface TeamDef {
  id: TeamId;
  name: string;
  themeColor: `#${string}`;
  pieces: Record<PieceType, PieceDef>;
}

export const TEAMS: Record<TeamId, TeamDef> = {
  mario: {
    id: 'mario',
    name: 'Super Mario',
    themeColor: '#e52521',
    pieces: {
      k: { name: 'Mario' },
      q: { name: 'Peach' },
      r: { name: 'Thwomp' },
      b: { name: 'Toad' },
      n: { name: 'Yoshi' },
      p: { name: 'Goomba' },
    },
  },
  zelda: {
    id: 'zelda',
    name: 'Legend of Zelda',
    themeColor: '#2e8b57',
    pieces: {
      k: { name: 'Link' },
      q: { name: 'Zelda' },
      r: { name: 'Darunia' },
      b: { name: 'Impa' },
      n: { name: 'Epona' },
      p: { name: 'Korok' },
    },
  },
  kirby: {
    id: 'kirby',
    name: 'Kirby',
    themeColor: '#f472b6',
    pieces: {
      k: { name: 'Kirby' },
      q: { name: 'Meta Knight' },
      r: { name: 'King Dedede' },
      b: { name: 'Adeleine' },
      n: { name: 'Rick' },
      p: { name: 'Waddle Dee' },
    },
  },
  sonic: {
    id: 'sonic',
    name: 'Sonic',
    themeColor: '#2563eb',
    pieces: {
      k: { name: 'Sonic' },
      q: { name: 'Amy' },
      r: { name: 'Knuckles' },
      b: { name: 'Tails' },
      n: { name: 'Shadow' },
      p: { name: 'Chao' },
    },
  },
  pacman: {
    id: 'pacman',
    name: 'Pac-Man',
    themeColor: '#eab308',
    pieces: {
      k: { name: 'Pac-Man' },
      q: { name: 'Ms. Pac-Man' },
      r: { name: 'Blinky' },
      b: { name: 'Pinky' },
      n: { name: 'Inky' },
      p: { name: 'Cherry' },
    },
  },
  minecraft: {
    id: 'minecraft',
    name: 'Minecraft',
    themeColor: '#65a30d',
    pieces: {
      k: { name: 'Steve' },
      q: { name: 'Alex' },
      r: { name: 'Iron Golem' },
      b: { name: 'Villager' },
      n: { name: 'Horse' },
      p: { name: 'Creeper' },
    },
  },
  donkeykong: {
    id: 'donkeykong',
    name: 'Donkey Kong',
    themeColor: '#b45309',
    pieces: {
      k: { name: 'Donkey Kong' },
      q: { name: 'Pauline' },
      r: { name: 'Cranky Kong' },
      b: { name: 'Diddy Kong' },
      n: { name: 'Rambi' },
      p: { name: 'Kritter' },
    },
  },
};
