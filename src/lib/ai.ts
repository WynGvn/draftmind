import Constants from 'expo-constants';
import { formatLabel } from './scoring';
import type { LeagueSettings, RankedPlayer } from './types';

export interface AiAdvice {
  pickId: string;
  headline: string;
  reasoning: string;
}

/** Address of the Fantasy Scout AI server (server/index.mjs). Empty means AI advice is off. */
export function aiServerUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_AI_SERVER_URL;
  const fromConfig = (Constants.expoConfig?.extra as { aiServerUrl?: string } | undefined)?.aiServerUrl;
  return (fromEnv || fromConfig || '').replace(/\/$/, '');
}

const brief = (p: RankedPlayer) => ({
  id: p.id, name: p.name, pos: p.pos, team: p.team, proj: p.proj, vor: p.vor, injury: p.injury,
});

export async function getDraftAdvice(args: {
  settings: LeagueSettings;
  round: number;
  totalRounds: number;
  pickInRound: number;
  picksUntilNextTurn: number;
  roster: RankedPlayer[];
  candidates: RankedPlayer[];
}): Promise<AiAdvice> {
  const base = aiServerUrl();
  if (!base) throw new Error('AI advice is not set up yet. Add your AI server address (see README).');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${base}/draft-advice`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        format: formatLabel(args.settings),
        slots: Object.entries(args.settings.slots).map(([k, v]) => `${v} ${k}`).join(', '),
        round: args.round,
        totalRounds: args.totalRounds,
        pickInRound: args.pickInRound,
        picksUntilNextTurn: args.picksUntilNextTurn,
        roster: args.roster.map(brief),
        candidates: args.candidates.slice(0, 15).map(brief),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<AiAdvice> & { error?: string };
    if (!res.ok || !body.pickId) throw new Error(body.error ?? `AI server error (${res.status})`);
    return { pickId: body.pickId, headline: body.headline ?? '', reasoning: body.reasoning ?? '' };
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('AI took too long. Try again.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
