import { loadSleeperLeague } from '../src/lib/leagueSync.ts';
const l = await loadSleeperLeague('1311999035766222848');
const raw = await (await fetch('https://api.sleeper.app/v1/players/nfl')).json() as Record<string, { full_name?: string; first_name?: string; last_name?: string }>;
const nm = (id: string) => raw[id]?.full_name ?? `${raw[id]?.first_name ?? ''} ${raw[id]?.last_name ?? id}`;
console.log('league', l.name, 'picks', l.picks.length, 'draftDate', l.draftDate && new Date(l.draftDate).toISOString());
for (const t of l.teams) {
  const mine = l.picks.filter((p) => p.teamId === t.id).sort((a, b) => a.pickNo - b.pickNo);
  console.log(`TEAM ${t.id} ${t.name} owners=${JSON.stringify(t.ownerIds)} picks=${mine.length}: ${mine.slice(0, 5).map((p) => nm(p.playerId)).join(', ')}`);
}
