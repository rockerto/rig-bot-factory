/**
 * Minimal lead-context shape this module needs to score a lead. Trimmed
 * projection of the wider "Lead" domain type — only the fields the scorer
 * (LLM prompt + heuristic fallback) actually reads.
 */

export type ChannelKind = 'whatsapp' | 'email' | 'sms' | 'voice' | 'push' | 'web';

/** Whether a message originated from us (outbound) or from the lead (inbound). */
export type Direction = 'inbound' | 'outbound';

export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'no_window';

export type CallStatus =
  | 'queued'
  | 'ringing'
  | 'in_progress'
  | 'completed'
  | 'no_answer'
  | 'busy'
  | 'failed'
  | 'canceled';

/** One past touchpoint with the lead. */
export interface ChannelHistoryEntry {
  readonly channel: ChannelKind;
  readonly direction: Direction;
  /** Epoch millis. */
  readonly ts: number;
  readonly status?: MessageStatus | CallStatus;
}

export interface LeadPreferences {
  /** IANA timezone, e.g. "America/Santiago". */
  readonly timezone: string;
  readonly opted_out_channels: readonly ChannelKind[];
}

/** Minimal projection of a lead used by the scorer. */
export interface LeadContext {
  readonly id: string;
  readonly tenant_id: string;
  readonly email?: string;
  /** Lead score 0-100. Higher = hotter. */
  readonly score: number;
  /** Funnel stage identifier (free-form string defined by the tenant config). */
  readonly stage: string;
  /** Epoch millis of the most recent interaction in any direction. */
  readonly last_interaction_ts?: number;
  /** Recent channel history, newest first. */
  readonly channels_history: readonly ChannelHistoryEntry[];
  readonly prefs: LeadPreferences;
}
