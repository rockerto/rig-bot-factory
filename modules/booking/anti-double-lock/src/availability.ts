/**
 * Motor de disponibilidad — el corazón de la agenda. Genera los huecos
 * libres a partir de: horario de atención del negocio − citas ya tomadas −
 * anticipación mínima − fechas bloqueadas. Puro y determinista (testeable
 * sin DB ni reloj: recibe `now`).
 *
 * Todo el cálculo horario es en la zona del negocio (config.timezone).
 */
import type { AgendaConfig, Appointment } from './types';

export interface Slot {
  /** Inicio y fin del hueco (ISO UTC). */
  startAt: string;
  endAt: string;
  /** Etiqueta legible en la zona del negocio, ej "jue 10 jul · 15:30". */
  label: string;
}

/** minutos desde medianoche de "HH:MM". */
function hm(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** "YYYY-MM-DD" del instante en la zona dada. */
function dateStr(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}
/** día de semana 0-6 (0=domingo) en la zona dada. */
function weekday(ms: number, tz: string): number {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(ms);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
}

/**
 * Convierte "YYYY-MM-DD" + minutos-del-día en la zona `tz` a epoch ms UTC.
 * Resuelve el offset real de esa zona en esa fecha (DST-safe) por iteración.
 */
function zonedToUtc(dateISO: string, minutesOfDay: number, tz: string): number {
  const [y, mo, d] = dateISO.split('-').map(Number);
  const hh = Math.floor(minutesOfDay / 60);
  const mm = minutesOfDay % 60;
  // Primer intento asumiendo UTC, luego corrige por el offset observado.
  let guess = Date.UTC(y, mo - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(guess);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') === 24 ? 0 : get('hour'), get('minute'));
    const diff = Date.UTC(y, mo - 1, d, hh, mm) - asUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function fmtLabel(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('es-CL', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(ms)
    .replace(',', ' ·');
}

/**
 * Huecos disponibles desde `now`, respetando duración, buffer, anticipación,
 * horizonte, días cerrados/bloqueados y citas activas (no canceladas).
 */
export function availableSlots(config: AgendaConfig, appointments: Appointment[], now: number): Slot[] {
  if (!config.enabled) return [];
  const tz = config.timezone;
  const step = config.slotMinutes + config.bufferMinutes;
  const minStart = now + config.minNoticeHours * 3600_000;
  const busy = appointments
    .filter((a) => a.status !== 'cancelada')
    .map((a) => ({ s: new Date(a.startAt).getTime(), e: new Date(a.endAt).getTime() }));

  const slots: Slot[] = [];
  for (let dayOffset = 0; dayOffset <= config.horizonDays; dayOffset++) {
    const dayMs = now + dayOffset * 86400_000;
    const date = dateStr(dayMs, tz);
    if (config.blockedDates.includes(date)) continue;
    const ranges = config.hours[weekday(dayMs, tz)] ?? [];
    for (const range of ranges) {
      const [from, to] = range.split('-').map(hm);
      for (let m = from; m + config.slotMinutes <= to; m += step) {
        const startUtc = zonedToUtc(date, m, tz);
        const endUtc = startUtc + config.slotMinutes * 60_000;
        if (startUtc < minStart) continue;
        const overlaps = busy.some((b) => startUtc < b.e && endUtc > b.s);
        if (overlaps) continue;
        slots.push({ startAt: new Date(startUtc).toISOString(), endAt: new Date(endUtc).toISOString(), label: fmtLabel(startUtc, tz) });
      }
    }
  }
  return slots.sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
}

/** ¿El hueco pedido sigue libre? (validación antes de confirmar la reserva). */
export function isSlotFree(config: AgendaConfig, appointments: Appointment[], startAtIso: string, now: number): boolean {
  const start = new Date(startAtIso).getTime();
  return availableSlots(config, appointments, now).some((s) => new Date(s.startAt).getTime() === start);
}

export const DEFAULT_AGENDA: AgendaConfig = {
  enabled: false,
  slotMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 2,
  horizonDays: 14,
  hours: { 1: ['09:00-18:00'], 2: ['09:00-18:00'], 3: ['09:00-18:00'], 4: ['09:00-18:00'], 5: ['09:00-18:00'], 6: [], 0: [] },
  blockedDates: [],
  timezone: 'America/Santiago',
};
