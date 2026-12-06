import { loadSleeperLeague } from '../src/lib/leagueSync.ts';
const l = await loadSleeperLeague('1311999035766222848');
const raw = (await (await fetch('https://api.sleeper.app/v1/players/nfl')).json()) as Record<string, { full_name?: string }>;
const nm = (id: string) => raw[id]?.full_name ?? id;
for (const t of l.teams) {
  const mine = l.picks.filter((p) => p.teamId === t.id).sort((a, b) => a.pickNo - b.pickNo);
  console.log(`TEAM ${t.id} slot ${t.draftSlot} ${t.name}: ${mine.map((p) => `${p.pickNo}:${nm(p.playerId)}${p.boardTeamId ? `(board ${p.boardTeamId})` : ''}`).join(', ')}`);
}
