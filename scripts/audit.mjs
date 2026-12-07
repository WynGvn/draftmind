// Audit: compare our projections with what players have actually done, every sport.
const S = 'https://wyngvn.github.io/draftmind/data/';
const g = async (n) => (await fetch(S + n)).json();
const ppr = (l) => !l ? 0 : (l.pass_yd||0)*0.04+(l.pass_td||0)*4-(l.pass_int||0)*2+(l.rush_yd||0)*0.1+(l.rush_td||0)*6+(l.rec||0)+(l.rec_yd||0)*0.1+(l.rec_td||0)*6-(l.fum_lost||0)*2;
const [players, model, stats] = await Promise.all([g('players.json'), g('model.json'), g('stats.json')]);
const rows = [];
for (const [id, line] of Object.entries(stats.lines)) {
  const p = players[id]; const m = model.players[id];
  if (!p || !line.gp || line.gp < 4 || !['QB','RB','WR','TE'].includes(p.pos)) continue;
  const season = ppr(line) / line.gp;
  if (season < 8) continue;
  const per = m && Object.keys(m.perGame).length ? ppr(m.perGame) : m ? ppr(m.healthyWeek) : 0;
  rows.push({ name: p.name, pos: p.pos, team: p.team, inj: p.injury || '', gp: line.gp, season: +season.toFixed(1), proj: +per.toFixed(1), ratio: +(per / season).toFixed(2), depth: p.depth, notes: (m?.notes||[]).slice(0,3).join(' | ') });
}
rows.sort((a, b) => a.ratio - b.ratio);
console.log('NFL players scoring 8+ PPR/game, lowest projection vs season average:');
for (const r of rows.slice(0, 40)) console.log(JSON.stringify(r));
console.log('NFL count', rows.length, 'median ratio', rows[Math.floor(rows.length/2)].ratio, 'below 0.7:', rows.filter(r=>r.ratio<0.7).length);
console.log('highest ratios:'); for (const r of rows.slice(-8)) console.log(JSON.stringify(r));
for (const s of ['cfb','nba','wnba','nhl','mlb','epl','laliga','seriea','bundesliga','ligue1','mls']) {
  const d = await g('sports/' + s + '.json');
  const ps = d.players;
  const odd = ps.filter(p => p.gp >= 5 && p.fppg > 0 && p.projPerGame / p.fppg < 0.6 && p.availability > 0.5).slice(0, 6);
  const top = ps.slice(0, 12).map(p => `${p.name}(${p.pos} ${p.team} gp${p.gp} fppg${p.fppg} proj${p.projPerGame} ros${p.ros})`);
  const nophoto = ps.filter(p => !p.photo).length;
  const playing = ps.filter(p => p.week.games > 0).length;
  console.log(`\n== ${s} ${d.season} ${d.phase} players ${ps.length} nophoto ${nophoto} playingThisWeek ${playing} news ${d.news.length}`);
  console.log('  top:', top.join('; '));
  console.log('  low proj vs season:', odd.map(p => `${p.name} fppg${p.fppg} proj${p.projPerGame} gp${p.gp} team ${p.team} note:${p.note}`).join(' || '));
  const zeroTop = ps.slice(0, 150).filter(p => p.gp === 0).map(p => p.name);
  if (zeroTop.length) console.log('  top-150 with 0 games:', zeroTop.join(', '));
  const posCount = {}; for (const p of ps.slice(0, 200)) posCount[p.pos] = (posCount[p.pos]||0)+1; console.log('  top200 positions', JSON.stringify(posCount));
}
