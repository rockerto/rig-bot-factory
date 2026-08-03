export type TakeoverState = 'bot' | 'human' | null;

export interface TakeoverSession {
  takeoverState: TakeoverState;
  takeoverAgentId?: string;
  origin?: string;
}

/**
 * Contrato mínimo que este módulo necesita del store de sesiones (provisto por
 * el módulo `session.store` con el que se ensambla el bot). No importa el store
 * concreto — solo necesita poder leer y escribir takeoverState.
 */
export interface TakeoverStore {
  get(sessionId: string): Promise<TakeoverSession | null>;
  setTakeoverState(sessionId: string, state: TakeoverState, agentId?: string): Promise<void>;
}

export interface TakeoverCheckResult {
  allowed: boolean; // true = el bot puede generar respuesta; false = está en takeover humano
  reason: 'bot_active' | 'human_takeover' | 'session_not_found';
  agentId?: string;
}

export type IronMuzzleEvent =
  | { type: 'takeover_blocked'; sessionId: string; agentId?: string; origin?: string }
  | { type: 'takeover_started'; sessionId: string; agentId: string }
  | { type: 'takeover_ended'; sessionId: string };

export type IronMuzzleEventHandler = (event: IronMuzzleEvent) => void | Promise<void>;

/**
 * EL BOZAL DE HIERRO — Zero-Trust Human Takeover
 *
 * Antes de que el LLM genere cualquier respuesta, el servidor verifica
 * atómicamente el estado de la sesión en el store. Si un agente humano
 * tomó control, la IA NO genera respuesta.
 *
 * La lógica es server-side estricta. Nunca confiar en banderas del cliente
 * (query params, headers, o estado enviado desde el widget).
 */
export class IronMuzzle {
  constructor(
    private readonly store: TakeoverStore,
    private readonly onEvent?: IronMuzzleEventHandler,
  ) {}

  async check(sessionId: string): Promise<TakeoverCheckResult> {
    const session = await this.store.get(sessionId);

    if (!session) {
      return { allowed: true, reason: 'session_not_found' };
    }

    if (session.takeoverState === 'human') {
      await this.onEvent?.({
        type: 'takeover_blocked',
        sessionId,
        agentId: session.takeoverAgentId,
        origin: session.origin,
      });
      const result: TakeoverCheckResult = { allowed: false, reason: 'human_takeover' };
      if (session.takeoverAgentId !== undefined) {
        result.agentId = session.takeoverAgentId;
      }
      return result;
    }

    return { allowed: true, reason: 'bot_active' };
  }

  /** Activa el takeover humano (llamado desde el panel cuando un agente toma la sesión). */
  async startTakeover(sessionId: string, agentId: string): Promise<void> {
    await this.store.setTakeoverState(sessionId, 'human', agentId);
    await this.onEvent?.({ type: 'takeover_started', sessionId, agentId });
  }

  /** Devuelve la sesión al bot (el agente cerró su intervención). */
  async endTakeover(sessionId: string): Promise<void> {
    await this.store.setTakeoverState(sessionId, 'bot');
    await this.onEvent?.({ type: 'takeover_ended', sessionId });
  }
}

/** Mensaje default mostrado al usuario cuando la sesión está en takeover humano. Parametrizable por el caller. */
export const DEFAULT_TAKEOVER_WAITING_MESSAGE =
  'Tu consulta ha sido derivada a un especialista. En breve te responderá desde este mismo chat. Por favor mantén esta ventana abierta.';
