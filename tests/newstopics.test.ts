import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isAboutTeam, isBetting, TEAMS, teamsOf, topicsOf } from '../src/lib/newsTopics.ts';

const item = (title: string, summary = '') => ({ title, summary });

test('sorts a start/sit piece into fantasy', () => {
  assert.ok(topicsOf(item('Week 14 start/sit: three waiver adds worth a flex spot')).includes('fantasy'));
});

test('sorts an availability report into players', () => {
  assert.ok(topicsOf(item("Commanders will not elevate Brandon Aiyuk for Sunday's game")).includes('player'));
});

test('sorts a roster move into franchise', () => {
  const t = topicsOf(item('Jaguars sign veteran running back to the practice squad'));
  assert.ok(t.includes('franchise'));
});

test('betting is its own category, so it can be avoided on purpose', () => {
  const t = topicsOf(item('NFL Week 14 anytime TD best bets: Anthony Richardson and Josh Allen find pay dirt'));
  assert.ok(t.includes('betting'));
  assert.ok(isBetting(item('Week 14 NFL odds, picks, predictions')));
  assert.ok(!isBetting(item('Bijan Robinson runs for three touchdowns')));
});

test('a headline can be in two places at once', () => {
  // A trade is what the club did and what it means for a lineup. Filing it under one
  // would hide it from whoever looked in the other.
  const t = topicsOf(item('Fantasy fallout: Cowboys trade receiver ahead of the deadline'));
  assert.ok(t.includes('franchise'));
  assert.ok(t.includes('fantasy'));
});

test('a headline about nothing in particular lands nowhere rather than everywhere', () => {
  // Allowed: it still shows in the unfiltered list, which is what people see first.
  assert.deepEqual(topicsOf(item('A quiet Tuesday around the league')), []);
});

test('naming a rostered player makes it player news whatever words it uses', () => {
  // No list of injury words will ever catch "has indeed disappeared". The feed already
  // knows which players the story names, so use that instead of a longer regex.
  const story = { title: 'Aaron Rodgers has indeed disappeared, for now', summary: '', playerIds: ['p1'] };
  assert.deepEqual(topicsOf(story), ['player']);
});

test('a player mention adds to the categories rather than replacing them', () => {
  const story = { title: 'Fantasy waiver targets for Week 15', summary: '', playerIds: ['p1'] };
  const t = topicsOf(story);
  assert.ok(t.includes('fantasy'));
  assert.ok(t.includes('player'));
});

test('categories keep their running order however they were found', () => {
  const story = { title: 'Cowboys trade receiver; fantasy fallout', summary: '', playerIds: ['p1'] };
  assert.deepEqual(topicsOf(story), ['fantasy', 'player', 'franchise']);
});

test('finds the club by nickname', () => {
  assert.deepEqual(teamsOf(item('Chiefs hold off the Raiders in Kansas City')), ['KC', 'LV']);
});

test('tells the two New York clubs apart', () => {
  assert.deepEqual(teamsOf(item('Jets name a starting quarterback')), ['NYJ']);
  assert.deepEqual(teamsOf(item('Giants name a starting quarterback')), ['NYG']);
});

test('matches a nickname that begins with a digit', () => {
  // \b before "49ers" does not anchor the way it looks like it does.
  assert.deepEqual(teamsOf(item('49ers open as favourites')), ['SF']);
  assert.deepEqual(teamsOf(item('The San Francisco 49ers, again')), ['SF']);
});

test('does not match a nickname buried inside another word', () => {
  assert.deepEqual(teamsOf(item('Billsworth signs a deal')), []);
});

test('every club has a distinct abbreviation and nickname', () => {
  assert.equal(TEAMS.length, 32);
  assert.equal(new Set(TEAMS.map((t) => t.abbr)).size, 32);
  assert.equal(new Set(TEAMS.map((t) => t.nickname)).size, 32);
});

const roster: Record<string, { team: string | null; name: string }> = {
  mahomes: { team: 'KC', name: 'Patrick Mahomes' },
  higgins: { team: 'CIN', name: 'Tee Higgins' },
  delane: { team: 'KC', name: 'Mansoor Delane' },
};
const look = (id: string) => roster[id] ?? null;

test('a player in the headline makes it his club news', () => {
  const story = { title: 'Patrick Mahomes ruled out for Sunday', playerIds: ['mahomes'] };
  assert.ok(isAboutTeam(story, 'KC', look), 'his club is the story whether or not it is named');
  assert.ok(!isAboutTeam(story, 'DEN', look));
});

test('another club player in the headline is not your news', () => {
  // Real miss: this turned up under Chiefs.
  const story = { title: 'Tee Higgins good to go for Week 14', playerIds: ['higgins'] };
  assert.ok(!isAboutTeam(story, 'KC', look));
  assert.ok(isAboutTeam(story, 'CIN', look));
});

test('a club mentioned only in the body is not what the story is about', () => {
  // Real miss: a league-wide ranking whose summary named a Kansas City cornerback.
  const story = {
    title: 'NFL rookie rankings: Highest-graded players after Week 13',
    summary: 'Kansas City Chiefs cornerback Mansoor Delane leads the rankings.',
    playerIds: ['delane'],
  };
  assert.ok(!isAboutTeam(story, 'KC', look), 'a passing mention is not team news');
});

test('without a roster lookup it falls back to the club name alone', () => {
  assert.ok(isAboutTeam({ title: 'Broncos win', playerIds: ['p1'] }, 'DEN'));
  assert.ok(!isAboutTeam({ title: 'Mahomes ruled out', playerIds: ['p1'] }, 'KC'));
});

test('a word in the summary does not override a clear headline', () => {
  // Real miss: the summary quoted a head coach, which filed an injury report under
  // franchise news.
  const story = {
    title: 'Raiders list Brock Bowers as questionable, expect him to play',
    summary: 'Raiders head coach Klint Kubiak said earlier this week that he expects him to play.',
  };
  const t = topicsOf(story);
  assert.ok(t.includes('player'));
  assert.ok(!t.includes('franchise'), 'a coach being quoted is not a coaching move');
});

test('fantasy advice is not a coach being sacked', () => {
  // Real miss: "Fire up Dylan Sampson" matched a bare "fire".
  const story = {
    title: "Quinshon Judkins won't play vs. Falcons",
    summary: "FF Today's Take: Fire up Dylan Sampson, fantasy managers.",
  };
  assert.ok(!topicsOf(story).includes('franchise'));
});

test('a real sacking still reads as franchise news', () => {
  assert.ok(topicsOf(item('Titans fired head coach after another loss')).includes('franchise'));
  assert.ok(topicsOf(item('Jets hiring a new offensive coordinator')).includes('franchise'));
});

test('the summary still rescues a headline that says nothing on its own', () => {
  const story = { title: 'Sunday notes', summary: 'The Bears waived their veteran kicker this morning.' };
  assert.ok(topicsOf(story).includes('franchise'));
});
