/**
 * Sorting headlines into the things a reader is actually looking for.
 *
 * A single list of everything is fine at twenty items and useless at a hundred and
 * twenty. The categories below are the ones people arrive wanting: what helps my
 * lineup, what happened to a player, what the club did, and — kept separate on purpose
 * — anything about betting, so it can be read or avoided deliberately rather than
 * scrolled past.
 *
 * Matching is on words, not sentiment, and an item can land in more than one place: a
 * trade is franchise news and fantasy news at once, and pretending otherwise would hide
 * it from whoever looked in the other tab.
 */

export type Topic = 'fantasy' | 'player' | 'franchise' | 'betting' | 'game';

export const TOPIC_LABELS: Record<Topic, string> = {
  fantasy: 'Fantasy',
  player: 'Players',
  franchise: 'Franchise',
  betting: 'Betting',
  game: 'Games',
};

/** Order the tabs are offered in: most useful to a fantasy manager first. */
export const TOPIC_ORDER: Topic[] = ['fantasy', 'player', 'franchise', 'game', 'betting'];

const PATTERNS: Record<Topic, RegExp> = {
  // Anything written to help someone set a lineup.
  fantasy:
    /\b(fantasy|start[\s/-]?sit|waiver|pickups?|add\/drop|sleepers?|busts?|rankings?|lineup|flex|streamers?|must[- ]start|sit em|start em|rest of season|ROS|dynasty|keeper)\b/i,
  // Something that happened to a person: fitness, availability, form.
  // "will not elevate" is a roster move on paper and an availability report in practice,
  // which is why the elevation words appear here as well as under franchise: a reader
  // asking whether a man is playing should find it in the tab where he looked.
  player:
    /\b(injur\w*|hurt|questionable|doubtful|out for|ruled out|IR\b|placed on|designated to return|concussion|hamstring|ankle|knee|shoulder|groin|calf|back|illness|return(s|ed|ing)?|active|inactive|limited|DNP|practic\w*|surgery|MRI|week[- ]to[- ]week|day[- ]to[- ]day|suspend\w*|appeal|elevat\w*|will (not )?play|won't play|game[- ]time decision|expected to (play|miss)|miss(es|ed)?)\b/i,
  // Something the club did.
  franchise:
    /\b(trade[sd]?|traded|sign(s|ed|ing)?|releas(e|ed|ing)|waiv(e|ed|ers)|cut\b|claim(s|ed)?|hir(ed|ing|es)|fir(ed|ing|es)|coach|coordinator|contract|extension|restructur\w*|front office|general manager|GM\b|owner|draft|roster move|elevat\w*|practice squad|activat\w*|retir\w*)\b/i,
  // Kept its own category so it can be read or avoided on purpose.
  betting:
    /\b(bets?|betting|bettor|odds|parlay|sportsbook|moneyline|spread|over\/under|prop bets?|player props?|DFS|DraftKings|FanDuel|against the spread|ATS\b|picks? and predictions?|best bets?)\b/i,
  // What happened on the field.
  game:
    /\b(recap|highlights?|final score|beat|defeat(s|ed)?|win(s|ning)?|los(s|es|t)|upset|comeback|overtime|preview|matchup|takeaways|what we learned|snap counts?)\b/i,
};

/**
 * Every category a headline belongs to. Empty when none of them fit.
 *
 * A story that names a player on a fantasy roster is player news whatever words it
 * uses: "Aaron Rodgers has indeed disappeared" is about a player, and no list of
 * injury words will ever catch it. The feed already resolves those names, so the
 * cheapest reliable signal is the one that is already there rather than a longer
 * regular expression chasing an unbounded set of sentences.
 *
 * Some headlines match nothing, and that is allowed. They stay in the unfiltered list,
 * which is the default, so nothing is ever hidden by failing to be classified — the
 * categories narrow the feed, they do not gate it.
 */
export function topicsOf(item: { title: string; summary?: string; playerIds?: string[] }): Topic[] {
  // The headline is what the story is about; the summary is where words turn up by
  // accident. Two real examples from the live feed: an injury report whose summary
  // quoted a head coach was filed as franchise news, and "Fire up Dylan Sampson" — a
  // line of fantasy advice — read as a coach being fired. So the summary is consulted
  // only when the headline says nothing, where it rescues an elliptical title rather
  // than contradicting a clear one.
  const byTitle = TOPIC_ORDER.filter((t) => PATTERNS[t].test(item.title));
  const found = byTitle.length
    ? byTitle
    : TOPIC_ORDER.filter((t) => PATTERNS[t].test(`${item.title} ${item.summary ?? ''}`));
  if ((item.playerIds?.length ?? 0) > 0 && !found.includes('player')) {
    return TOPIC_ORDER.filter((t) => t === 'player' || found.includes(t));
  }
  return found;
}

/** True when the headline is about betting, whatever else it is also about. */
export function isBetting(item: { title: string; summary?: string }): boolean {
  return PATTERNS.betting.test(`${item.title} ${item.summary ?? ''}`);
}

/**
 * The thirty-two clubs, by the name a headline actually calls them.
 *
 * Matching is on the nickname rather than the city, because two clubs share New York
 * and two share Los Angeles, and a headline that says "Jets" has told you which one it
 * means. The abbreviations are Sleeper's, so a favourite team lines up with the roster
 * data without translation.
 */
export const TEAMS: { abbr: string; city: string; nickname: string }[] = [
  { abbr: 'ARI', city: 'Arizona', nickname: 'Cardinals' },
  { abbr: 'ATL', city: 'Atlanta', nickname: 'Falcons' },
  { abbr: 'BAL', city: 'Baltimore', nickname: 'Ravens' },
  { abbr: 'BUF', city: 'Buffalo', nickname: 'Bills' },
  { abbr: 'CAR', city: 'Carolina', nickname: 'Panthers' },
  { abbr: 'CHI', city: 'Chicago', nickname: 'Bears' },
  { abbr: 'CIN', city: 'Cincinnati', nickname: 'Bengals' },
  { abbr: 'CLE', city: 'Cleveland', nickname: 'Browns' },
  { abbr: 'DAL', city: 'Dallas', nickname: 'Cowboys' },
  { abbr: 'DEN', city: 'Denver', nickname: 'Broncos' },
  { abbr: 'DET', city: 'Detroit', nickname: 'Lions' },
  { abbr: 'GB', city: 'Green Bay', nickname: 'Packers' },
  { abbr: 'HOU', city: 'Houston', nickname: 'Texans' },
  { abbr: 'IND', city: 'Indianapolis', nickname: 'Colts' },
  { abbr: 'JAX', city: 'Jacksonville', nickname: 'Jaguars' },
  { abbr: 'KC', city: 'Kansas City', nickname: 'Chiefs' },
  { abbr: 'LV', city: 'Las Vegas', nickname: 'Raiders' },
  { abbr: 'LAC', city: 'Los Angeles', nickname: 'Chargers' },
  { abbr: 'LAR', city: 'Los Angeles', nickname: 'Rams' },
  { abbr: 'MIA', city: 'Miami', nickname: 'Dolphins' },
  { abbr: 'MIN', city: 'Minnesota', nickname: 'Vikings' },
  { abbr: 'NE', city: 'New England', nickname: 'Patriots' },
  { abbr: 'NO', city: 'New Orleans', nickname: 'Saints' },
  { abbr: 'NYG', city: 'New York', nickname: 'Giants' },
  { abbr: 'NYJ', city: 'New York', nickname: 'Jets' },
  { abbr: 'PHI', city: 'Philadelphia', nickname: 'Eagles' },
  { abbr: 'PIT', city: 'Pittsburgh', nickname: 'Steelers' },
  { abbr: 'SEA', city: 'Seattle', nickname: 'Seahawks' },
  { abbr: 'SF', city: 'San Francisco', nickname: '49ers' },
  { abbr: 'TB', city: 'Tampa Bay', nickname: 'Buccaneers' },
  { abbr: 'TEN', city: 'Tennessee', nickname: 'Titans' },
  { abbr: 'WAS', city: 'Washington', nickname: 'Commanders' },
];

export const TEAM_NAME: Record<string, string> = Object.fromEntries(
  TEAMS.map((t) => [t.abbr, `${t.city} ${t.nickname}`]),
);

// "49ers" starts with a digit, so a \b in front of it does not do what it looks like.
const NICKNAME = new Map(TEAMS.map((t) => [t.abbr, new RegExp(`(^|[^A-Za-z0-9])${t.nickname}($|[^A-Za-z0-9])`, 'i')]));

/** Which clubs a headline is about, by nickname. */
export function teamsOf(item: { title: string; summary?: string }): string[] {
  const text = `${item.title} ${item.summary ?? ''}`;
  const out: string[] = [];
  for (const [abbr, re] of NICKNAME) if (re.test(text)) out.push(abbr);
  return out;
}

/**
 * Whether a headline belongs to one club.
 *
 * A player on the roster counts as much as the club's name: "Mahomes ruled out" is
 * Kansas City news whether or not the word Chiefs appears, and a reader following a
 * team cares more about that than about a sentence that happens to name them.
 */
export function isAboutTeam(
  item: { title: string; summary?: string; playerIds?: string[] },
  team: string,
  teamOfPlayer?: (id: string) => string | null,
): boolean {
  if (teamsOf(item).includes(team)) return true;
  if (!teamOfPlayer) return false;
  return (item.playerIds ?? []).some((id) => teamOfPlayer(id) === team);
}
