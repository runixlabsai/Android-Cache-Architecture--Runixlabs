import { ContextPack } from '../types.ts';

export interface RankedPackResult {
  pack: ContextPack;
  score: number;
  reason: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'your',
  'will', 'are', 'have', 'not', 'but', 'can', 'all', 'use', 'using', 'how',
  'what', 'which', 'verify', 'check', 'analyze', 'evaluate', 'system',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/**
 * Selects pinned packs plus the most relevant enabled Context Vault packs for a given query,
 * staying within the requested token budget so prompts remain fast and cost-efficient.
 */
export function selectRelevantContextPacks(
  packs: ContextPack[],
  prompt: string,
  targetModules: string[],
  options?: { maxPacks?: number; tokenBudget?: number },
): RankedPackResult[] {
  const enabled = packs.filter((p) => p.enabled);
  if (enabled.length === 0) return [];

  const maxPacks = options?.maxPacks ?? 4;
  const tokenBudget = options?.tokenBudget ?? 24000;
  const promptTerms = new Set(tokenize(prompt));
  const moduleTerms = new Set(targetModules.map((m) => m.toLowerCase()));

  const scored: RankedPackResult[] = enabled.map((pack) => {
    if (pack.pinned) {
      return { pack, score: 1000, reason: 'Pinned' };
    }
    let score = 0;
    const reasons: string[] = [];
    const titleLower = pack.title.toLowerCase();
    const contentLower = pack.content.toLowerCase();

    for (const mod of moduleTerms) {
      if (mod && titleLower.includes(mod)) {
        score += 18;
        reasons.push(`matches ${mod}`);
      } else if (mod && contentLower.includes(mod)) {
        score += 10;
        reasons.push(`references ${mod}`);
      }
    }

    let termHits = 0;
    for (const term of promptTerms) {
      if (titleLower.includes(term)) {
        score += 6;
        termHits++;
      } else if (contentLower.includes(term)) {
        score += 2;
        termHits++;
      }
    }
    if (termHits > 0 && reasons.length === 0) {
      reasons.push(`${termHits} keyword match${termHits === 1 ? '' : 'es'}`);
    }

    if (prompt.toLowerCase().includes('sqlite') || prompt.toLowerCase().includes('wal')) {
      if (pack.category === 'sqlite') {
        score += 8;
        reasons.push('SQLite category');
      }
    }
    if (prompt.toLowerCase().includes('runit') || prompt.toLowerCase().includes('sock')) {
      if (pack.category === 'runit') {
        score += 8;
        reasons.push('Runit category');
      }
    }

    return {
      pack,
      score,
      reason: reasons[0] || (score > 0 ? 'Partial match' : 'Fallback context'),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected: RankedPackResult[] = [];
  let usedTokens = 0;
  for (const item of scored) {
    if (item.pack.pinned) {
      selected.push(item);
      usedTokens += item.pack.tokenEstimate || 0;
      continue;
    }
    if (selected.length >= maxPacks) continue;
    const est = item.pack.tokenEstimate || 0;
    if (selected.length > 0 && usedTokens + est > tokenBudget) continue;
    if (item.score > 0 || selected.length === 0) {
      selected.push(item);
      usedTokens += est;
    }
  }

  return selected;
}
