/** Tipos mínimos que este módulo necesita — subset del store/tenant real del bot. */

export type AppointmentStatus = 'reservada' | 'confirmada' | 'cancelada' | 'cumplida' | 'no_asistio';

export interface AgendaConfig {
  /** ¿La agenda está activa para este negocio? */
  enabled: boolean;
  /** Duración de cada cita en minutos. */
  slotMinutes: number;
  /** Descanso entre citas (minutos). */
  bufferMinutes: number;
  /** Anticipación mínima para reservar (horas). */
  minNoticeHours: number;
  /** Ventana hacia adelante que se ofrece (días). */
  horizonDays: number;
  /**
   * Horario de atención por día de semana (0=domingo … 6=sábado).
   * Cada día es una lista de rangos "HH:MM-HH:MM"; vacío = cerrado.
   */
  hours: Record<number, string[]>;
  /** Fechas bloqueadas puntuales (feriados, vacaciones), "YYYY-MM-DD". */
  blockedDates: string[];
  /** Zona horaria IANA. */
  timezone: string;
}

export interface Appointment {
  id: string;
  tenantId: string;
  /** Teléfono del cliente (ancla, E.164). */
  phone: string;
  name: string | null;
  /** Servicio/motivo (texto libre). */
  service: string | null;
  /** Inicio y fin en ISO (UTC). */
  startAt: string;
  endAt: string;
  status: AppointmentStatus;
  /** Origen: 'bot' (agendó el bot) | 'dashboard' (a mano el dueño). */
  source: 'bot' | 'dashboard';
  /** ID del lead asociado, si vino del funnel. */
  leadId: string | null;
  createdAt: string;
}

/** Tenant mínimo que este módulo necesita: id + su AgendaConfig. */
export interface BookingTenant {
  id: string;
  agenda: AgendaConfig;
}

/** Subset del store persistente que este módulo necesita. */
export interface BookingStore {
  /** Citas activas (no canceladas se filtran aguas arriba). Trae desde -12h para solapes. */
  listAppointments(tenantId: string, fromMs: number, toMs: number): Promise<Appointment[]>;
  /**
   * Reserva con lock anti-doble-reserva: crea la cita SOLO si el hueco sigue
   * libre. Devuelve la cita o null si el hueco fue tomado (carrera). El
   * driver garantiza atomicidad (ej. Firestore create() del doc-slot).
   */
  bookAppointment(appt: Appointment): Promise<Appointment | null>;
}
