/**
 * Reserva de citas: valida hueco libre → intenta el lock atómico del store.
 * Doble capa anti-doble-reserva: (1) el hueco se ofreció libre, (2) el
 * store.bookAppointment usa un lock por instante.
 */
import { randomUUID } from 'node:crypto';
import type { Appointment, BookingStore, BookingTenant } from './types';
import { availableSlots, isSlotFree } from './availability';

export interface BookResult {
  ok: boolean;
  appointment?: Appointment;
  reason?: 'agenda_off' | 'slot_taken' | 'invalid_slot';
}

export async function bookSlot(
  store: BookingStore,
  tenant: BookingTenant,
  input: { phone: string; name: string | null; service: string | null; startAtIso: string; leadId: string | null; source: 'bot' | 'dashboard' },
  now: number,
): Promise<BookResult> {
  const cfg = tenant.agenda;
  if (!cfg.enabled) return { ok: false, reason: 'agenda_off' };

  const from = now - 12 * 3600_000; // -12h: citas que empiezan antes pero solapan
  const to = now + (cfg.horizonDays + 1) * 86400_000;
  const existing = await store.listAppointments(tenant.id, from, to);

  const startMs = new Date(input.startAtIso).getTime();
  const endMs = startMs + cfg.slotMinutes * 60_000;

  // Solape POR RANGO (no solo por instante): dos citas de distinta duración
  // que se pisan no pueden coexistir. Aplica a TODA fuente.
  const overlaps = existing.some((a) => {
    if (a.status === 'cancelada') return false;
    return startMs < new Date(a.endAt).getTime() && endMs > new Date(a.startAt).getTime();
  });
  if (overlaps) return { ok: false, reason: 'slot_taken' };

  // El bot solo puede reservar huecos que el motor ofrece; el dashboard puede
  // forzar un instante fuera de grilla (siempre que no solape, ya validado).
  if (input.source === 'bot' && !isSlotFree(cfg, existing, input.startAtIso, now)) {
    return { ok: false, reason: 'invalid_slot' };
  }

  const appt: Appointment = {
    id: `appt_${randomUUID().slice(0, 12)}`,
    tenantId: tenant.id,
    phone: input.phone.startsWith('+') ? input.phone : `+${input.phone.replace(/[^\d]/g, '')}`,
    name: input.name,
    service: input.service,
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    status: 'reservada',
    source: input.source,
    leadId: input.leadId,
    createdAt: new Date(now).toISOString(),
  };
  const booked = await store.bookAppointment(appt);
  if (!booked) return { ok: false, reason: 'slot_taken' };
  return { ok: true, appointment: booked };
}

/** Próximos N huecos ofrecibles (para el bot y el widget). */
export async function nextSlots(store: BookingStore, tenant: BookingTenant, now: number, limit = 6) {
  if (!tenant.agenda.enabled) return [];
  const from = now - 12 * 3600_000;
  const to = now + (tenant.agenda.horizonDays + 1) * 86400_000;
  const existing = await store.listAppointments(tenant.id, from, to);
  return availableSlots(tenant.agenda, existing, now).slice(0, limit);
}
