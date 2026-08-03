import type { LeadContext } from './types';
import type { ScoreResult } from './score';

/**
 * Weights and rules the deterministic heuristic uses. White-label: every
 * tenant can tune these via the assembler's slots instead of forking the
 * heuristic. Values below are the defaults extracted from the origin repo.
 */
export interface HeuristicWeights {
  /** Score every lead starts at before any signal is applied. */
  readonly base: number;
  readonly emailProvided: number;
  readonly recentInteraction: number;
  /** Window (ms) under which `last_interaction_ts` counts as "recent". */
  readonly recentInteractionWindowMs: number;
  readonly advancedStage: number;
  /** Stage values that count as "advanced" for `advancedStage`. */
  readonly advancedStages: readonly string[];
  readonly multiChannelEngaged: number;
  /** Minimum `channels_history.length` to count as multi-channel. */
  readonly multiChannelMinEntries: number;
}

export const DEFAULT_HEURISTIC_WEIGHTS: HeuristicWeights = {
  base: 30,
  emailProvided: 10,
  recentInteraction: 20,
  recentInteractionWindowMs: 5 * 60_000,
  advancedStage: 25,
  advancedStages: ['agendado', 'cotizado'],
  multiChannelEngaged: 10,
  multiChannelMinEntries: 2,
};

/**
 * Deterministic heuristic score. Pure, no I/O. Used as the fallback when the
 * LLM path is unavailable (missing API key, network error, malformed output).
 */
export function heuristicScore(
  lead: LeadContext,
  weights: HeuristicWeights = DEFAULT_HEURISTIC_WEIGHTS,
): ScoreResult {
  let score = weights.base;
  const reasons: string[] = [];

  if (lead.email) {
    score += weights.emailProvided;
    reasons.push('email_provided');
  }
  if (
    lead.last_interaction_ts &&
    Date.now() - lead.last_interaction_ts < weights.recentInteractionWindowMs
  ) {
    score += weights.recentInteraction;
    reasons.push('hot_recent_interaction');
  }
  if (weights.advancedStages.includes(lead.stage)) {
    score += weights.advancedStage;
    reasons.push('advanced_stage');
  }
  if (lead.channels_history.length >= weights.multiChannelMinEntries) {
    score += weights.multiChannelEngaged;
    reasons.push('multi_channel_engaged');
  }

  return {
    score: Math.min(100, score),
    reasons,
    computed_at: Date.now(),
    model_version: 'heuristic',
  };
}
