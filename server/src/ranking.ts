import fs from 'fs';
import path from 'path';
import { RankingEntry } from '../../shared/src/types';

const DATA_DIR = path.join(__dirname, '..', 'data');
const RANKING_FILE = path.join(DATA_DIR, 'rankings.json');

function ensureFile(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(RANKING_FILE)) {
    fs.writeFileSync(RANKING_FILE, '[]', 'utf-8');
  }
}

export function readRankingTop(): RankingEntry[] {
  try {
    ensureFile();
    const raw = fs.readFileSync(RANKING_FILE, 'utf-8');
    const data = JSON.parse(raw) as RankingEntry[];
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error('Failed to read ranking file:', err);
    return [];
  }
}

export function recordCyclesForPlayers(runs: Array<{ nickname: string; cycles: number }>): RankingEntry[] {
  ensureFile();
  const now = Date.now();
  const current = readRankingTop();
  const merged: Record<string, RankingEntry> = Object.create(null);

  for (const entry of current) {
    merged[entry.nickname] = entry;
  }

  for (const run of runs) {
    const name = run.nickname.trim();
    if (!name) continue;
    const best = merged[name];
    if (run.cycles > 0 && (!best || run.cycles > best.cycles)) {
      merged[name] = { nickname: name, cycles: Math.max(0, run.cycles), achievedAt: now };
    }
  }

  const next = Object.values(merged)
    .sort((a, b) => b.cycles - a.cycles || a.achievedAt - b.achievedAt)
    .slice(0, 5);

  try {
    fs.writeFileSync(RANKING_FILE, JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to write ranking file:', err);
  }

  return next;
}
