/**
 * Tipos mínimos que el driver necesita. Subconjunto de TenantConfig de
 * rig-funnel (que trae además rigflow/whatsapp/followup/agenda/templates/plan
 * — plomería de otros módulos, fuera de scope aquí).
 */

export const BOT_MODES = ['vender', 'captura', 'informar'] as const;
export type BotMode = (typeof BOT_MODES)[number];

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface TenantConfig {
  /** Nombre público del negocio. */
  businessName: string;
  /** Descripción corta del negocio para el system prompt. */
  businessInfo: string;
  /** Oferta vigente que el bot puede mencionar/aplicar. Null = sin oferta. */
  offer: string | null;
  /** Prompt base de la persona del bot (tono, rol). */
  basePrompt: string;
  /** Qué es "convertir" para este negocio (demo, cotización, visita, compra). */
  conversionGoal: string;
  /**
   * Modo del bot (cuánto empuja):
   * - 'vender': consultivo, maneja objeciones, empuja hacia la conversión.
   * - 'captura': prioriza dejar el dato (nombre + contacto), menos venta.
   * - 'informar': solo responde dudas, NO ofrece captura ni presiona.
   */
  botMode: BotMode;
  /**
   * ¿El negocio agenda horas/citas/visitas? Solo aplica en modo vender.
   * true → el bot ofrece reservar hora. false → venta directa (cierra el
   * pedido/compra sin agendar).
   */
  usesBooking: boolean;
  /**
   * Catálogo de productos y precios del negocio (texto libre). El bot lo usa
   * para responder "¿cuánto cuesta X?" con datos reales — nunca inventa
   * precios. Vacío = el bot deriva las consultas de precio al equipo.
   */
  catalog: string;
}
