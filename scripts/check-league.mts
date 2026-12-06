import { loadSleeperLeague } from '../src/lib/leagueSync.ts';
import { loadEspnAny } from '../src/lib/platforms.ts';
const l = await loadSleeperLeague('1311999035766222848');
console.log('sleeper teams', l.teams.length, 'picks', l.picks.length);
const e = await loadEspnAny('nfl', 'https://fantasy.espn.com/football/league?leagueId=42654852', '2026');
console.log('espn', e.name, e.teams.length, 'teams; first team', e.teams[0].name, e.teams[0].players.slice(0, 4).map((p) => p.name).join(', '), 'picks', e.picks.length, e.picks[0]?.player.name);
