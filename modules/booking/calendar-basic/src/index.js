// booking/calendar-basic — agenda sobre Google Calendar (events.list, NO freeBusy).
// Import-safe: el cliente Google se construye de forma lazy dentro de cada función,
// nunca en require-time. require() de este archivo nunca lanza aunque falten env vars.
'use strict';

const { google } = require('googleapis');

const DEFAULT_TIMEZONE = 'America/Santiago';
const DEFAULT_SLOT_MINUTES = 30;
const DEFAULT_WORKING_HOURS = { start: '09:00', end: '18:00' };
const WEEKDAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// Overlap >= 24h se trata como banner multi-día (algunos eventos "all-day" largos
// llegan con dateTime en vez de date) y no debe bloquear slots normales.
const MULTI_DAY_THRESHOLD_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Utilidades de zona horaria (sin dependencias externas — solo Intl nativo).
// ---------------------------------------------------------------------------

// Offset (ms) de timeZone en el instante dado: wall-clock-en-timeZone, leído
// como si fuera UTC, menos el instante real. Vía Intl.formatToParts — no
// depende de la TZ del proceso (a diferencia de reparsear con `new Date(string)`).
function getTzOffsetMs(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(instant).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  const wallAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour === 24 ? 0 : +parts.hour, +parts.minute, +parts.second);
  return wallAsUtc - instant.getTime();
}

// Dado un wall-clock (year,month,day,hour,minute) en timeZone, devuelve el
// instante UTC correspondiente. Usa el offset del instante candidato como
// aproximación (correcto salvo el segundo exacto de un cambio de DST).
function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset = getTzOffsetMs(new Date(guess), timeZone);
  return new Date(guess - offset);
}

function getDayIdentifier(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function getWeekdayKey(date, timeZone) {
  const short = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return WEEKDAY_KEYS[map[short]];
}

function parseDateIdentifier(id) {
  const [year, month, day] = id.split('-').map(Number);
  return { year, month, day };
}

// ---------------------------------------------------------------------------
// parseDateTime — parser español determinista (fecha + hora en lenguaje natural).
// No valida contra horario laboral ni límites de negocio: eso es responsabilidad
// de getAvailableSlots / el caller. Solo extrae señales de la frase.
// ---------------------------------------------------------------------------

const MONTH_MAP = {
  ene: 0, enero: 0, feb: 1, febrero: 1, mar: 2, marzo: 2,
  abr: 3, abril: 3, may: 4, mayo: 4, jun: 5, junio: 5,
  jul: 6, julio: 6, ago: 7, agosto: 7, sep: 8, septiembre: 8, set: 8,
  oct: 9, octubre: 9, nov: 10, noviembre: 10, dic: 11, diciembre: 11,
};

const DAY_KEYWORDS = [
  { keyword: 'domingo', index: 0 },
  { keyword: 'lunes', index: 1 },
  { keyword: 'martes', index: 2 },
  { keyword: 'miercoles', index: 3 },
  { keyword: 'miércoles', index: 3 },
  { keyword: 'jueves', index: 4 },
  { keyword: 'viernes', index: 5 },
  { keyword: 'sabado', index: 6 },
  { keyword: 'sábado', index: 6 },
];

const SPECIFIC_DATE_REGEX = /(?:(\b(?:lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo)\b),?\s+)?(\d{1,2})(?:\s+de)?\s+(\b(?:ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:tiembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\b)/i;
const EXPLICIT_TIME_REGEX = /(?:a las|como a las|tipo|aprox\.?)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|h)?/i;
const ISOLATED_TIME_REGEX = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|h)\b/i;
const TARDE_REGEX = /\b(tarde|de tarde|en la tarde)\b/i;
const MANANA_FRANJA_REGEX = /\b(mañana|de mañana|en la mañana)\b/i;
const PROXIMA_SEMANA_REGEX = /pr[oó]xima semana/i;
const PROXIMO_REGEX = /pr[oó]ximo/i;

function roundToSlot(minute, slotMinutes) {
  return Math.floor(minute / slotMinutes) * slotMinutes;
}

/**
 * @param {string} text - mensaje del usuario en español.
 * @param {{timezone?: string, now?: Date, slotMinutes?: number}} [opts]
 * @returns {{date: Date|null, dateIdentifier: string|null, hour: number|null,
 *   minute: number, timeOfDay: 'morning'|'afternoon'|null, isNextWeekSearch: boolean}}
 */
function parseDateTime(text, opts = {}) {
  const timezone = opts.timezone || DEFAULT_TIMEZONE;
  const slotMinutes = opts.slotMinutes || DEFAULT_SLOT_MINUTES;
  const now = opts.now instanceof Date ? opts.now : new Date();
  const lower = String(text || '').toLowerCase();

  let targetDate = null; // Date apuntando a medianoche local del día objetivo
  let isNextWeekSearch = false;
  let dateResolved = false;

  const specificMatch = lower.match(SPECIFIC_DATE_REGEX);
  if (specificMatch) {
    const day = parseInt(specificMatch[2], 10);
    const monthKey = specificMatch[3].toLowerCase().slice(0, 3);
    const month = MONTH_MAP[monthKey];
    if (month !== undefined && day >= 1 && day <= 31) {
      const nowIdentifier = getDayIdentifier(now, timezone);
      const { year: nowYear, month: nowMonth } = parseDateIdentifier(nowIdentifier);
      let year = nowYear;
      if (month + 1 < nowMonth || (month + 1 === nowMonth && day < parseDateIdentifier(nowIdentifier).day)) {
        year += 1;
      }
      const candidate = zonedTimeToUtc(year, month + 1, day, 0, 0, timezone);
      // Verifica que el día exista en ese mes (ej. 31 de abril no existe)
      if (getDayIdentifier(candidate, timezone) === `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`) {
        targetDate = candidate;
        dateResolved = true;
      }
    }
  }

  const nowWeekdayIndex = WEEKDAY_KEYS.indexOf(getWeekdayKey(now, timezone));
  const nowIdentifierParts = parseDateIdentifier(getDayIdentifier(now, timezone));
  const todayMidnightUtc = zonedTimeToUtc(nowIdentifierParts.year, nowIdentifierParts.month, nowIdentifierParts.day, 0, 0, timezone);

  const isProximoWord = PROXIMO_REGEX.test(lower);
  const isNextWeekWord = PROXIMA_SEMANA_REGEX.test(lower);

  if (!dateResolved) {
    const dayHit = DAY_KEYWORDS.find((d) => lower.includes(d.keyword));
    if (dayHit) {
      let daysToAdd = dayHit.index - nowWeekdayIndex;
      if (isProximoWord) {
        if (daysToAdd < 0) daysToAdd += 7;
        if (daysToAdd < 7) daysToAdd += 7;
      } else {
        if (daysToAdd < 0) daysToAdd += 7;
        if (isNextWeekWord && daysToAdd < 7) daysToAdd += 7;
      }
      targetDate = new Date(todayMidnightUtc.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
      dateResolved = true;
    } else if (lower.includes('hoy')) {
      targetDate = todayMidnightUtc;
      dateResolved = true;
    } else if (lower.includes('mañana') && !lower.includes('pasado mañana')) {
      const isTomorrowAsDay = /\bmañana\b(?![\wáéíóú])/i.test(lower) && !/\b(en|por)\s+la\s+mañana\b/i.test(lower);
      if (isTomorrowAsDay) {
        targetDate = new Date(todayMidnightUtc.getTime() + 24 * 60 * 60 * 1000);
        dateResolved = true;
      }
    } else if (isNextWeekWord) {
      let daysUntilNextMonday = (1 - nowWeekdayIndex + 7) % 7;
      if (daysUntilNextMonday === 0) daysUntilNextMonday = 7;
      targetDate = new Date(todayMidnightUtc.getTime() + daysUntilNextMonday * 24 * 60 * 60 * 1000);
      isNextWeekSearch = true;
      dateResolved = true;
    }
  }

  let timeOfDay = null;
  if (TARDE_REGEX.test(lower)) timeOfDay = 'afternoon';
  else if (MANANA_FRANJA_REGEX.test(lower)) timeOfDay = 'morning';

  let hourPart = null;
  let minutePart = null;
  let periodPart = null;

  const explicitMatch = lower.match(EXPLICIT_TIME_REGEX);
  if (explicitMatch) {
    hourPart = explicitMatch[1];
    minutePart = explicitMatch[2];
    periodPart = explicitMatch[3];
  } else {
    const isolatedMatch = lower.match(ISOLATED_TIME_REGEX);
    if (isolatedMatch) {
      hourPart = isolatedMatch[1];
      minutePart = isolatedMatch[2];
      periodPart = isolatedMatch[3];
    }
  }

  let hour = null;
  let minute = 0;
  if (hourPart !== null) {
    hour = parseInt(hourPart, 10);
    minute = minutePart ? parseInt(minutePart, 10) : 0;
    const period = periodPart ? periodPart.toLowerCase().replace(/\./g, '').trim() : '';
    if (period.includes('pm') && hour >= 1 && hour <= 11) hour += 12;
    if (period.includes('am') && hour === 12) hour = 0;
    minute = roundToSlot(minute, slotMinutes);
    timeOfDay = null;
  }

  return {
    date: targetDate,
    dateIdentifier: targetDate && !isNextWeekSearch ? getDayIdentifier(targetDate, timezone) : null,
    hour,
    minute,
    timeOfDay,
    isNextWeekSearch,
  };
}

// ---------------------------------------------------------------------------
// Cliente Google Calendar — lazy, OAuth2 vía env compartida o tokens por cliente.
// ---------------------------------------------------------------------------

function getCalendarClient(config = {}) {
  const auth = config.auth || {};
  const clientId = auth.clientId || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = auth.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = auth.redirectUri || process.env.GOOGLE_REDIRECT_URI;
  const refreshToken = auth.refreshToken || process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret) {
    throw new Error('booking/calendar-basic: falta GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET (env o config.auth)');
  }
  if (!auth.tokens && !refreshToken) {
    throw new Error('booking/calendar-basic: falta refresh token (GOOGLE_REFRESH_TOKEN o config.auth.tokens/refreshToken)');
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  oauth2Client.setCredentials(auth.tokens || { refresh_token: refreshToken });
  return google.calendar({ version: 'v3', auth: oauth2Client });
}

// ---------------------------------------------------------------------------
// Horario laboral / generación de slots del día.
// ---------------------------------------------------------------------------

function generateDaySlots(start, end, slotMinutes) {
  const [startH, startM] = start.split(':').map(Number);
  const [endH, endM] = end.split(':').map(Number);
  const slots = [];
  let h = startH;
  let m = startM;
  while (h < endH || (h === endH && m <= endM)) {
    slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    m += slotMinutes;
    if (m >= 60) {
      h += Math.floor(m / 60);
      m %= 60;
    }
  }
  return slots;
}

function getDaySchedule(config, dateUtcMidnight, timezone) {
  const weekdayKey = getWeekdayKey(dateUtcMidnight, timezone);
  const configured = config.workingHours ? config.workingHours[weekdayKey] : null;
  const dayConfig = configured || { enabled: true, ...DEFAULT_WORKING_HOURS };
  if (dayConfig.enabled === false) return null;

  const dateIdentifier = getDayIdentifier(dateUtcMidnight, timezone);
  if (Array.isArray(config.blockedDates) && config.blockedDates.includes(dateIdentifier)) return null;

  const slotMinutes = config.slotMinutes || DEFAULT_SLOT_MINUTES;
  return { start: dayConfig.start || DEFAULT_WORKING_HOURS.start, end: dayConfig.end || DEFAULT_WORKING_HOURS.end, slotMinutes };
}

// Filtra eventos cancelados, all-day (sin dateTime) y banners multi-día
// (>=24h — mismo criterio en disponibilidad y en el chequeo anti-conflicto,
// para que un slot ofrecido como libre no se rechace luego como ocupado).
function toBusyIntervals(items) {
  return (items || [])
    .filter((e) => e.status !== 'cancelled')
    .filter((e) => e.start?.dateTime && e.end?.dateTime)
    .map((e) => ({ start: new Date(e.start.dateTime).getTime(), end: new Date(e.end.dateTime).getTime() }))
    .filter((interval) => interval.end - interval.start < MULTI_DAY_THRESHOLD_MS);
}

// GOTCHA ecosistema RIG: usar calendar.events.list (con timeMin/timeMax +
// singleEvents), NUNCA calendar.freebusy.query — el scope calendar.events no
// cubre freebusy y el free/busy no expone eventos cancelados de forma confiable.
async function fetchBusyIntervals(calendar, calendarId, timeMinISO, timeMaxISO) {
  const res = await calendar.events.list({
    calendarId,
    timeMin: timeMinISO,
    timeMax: timeMaxISO,
    singleEvents: true,
    orderBy: 'startTime',
  });
  return toBusyIntervals(res?.data?.items);
}

/**
 * @param {{date: string|Date, config: object}} params
 * @returns {Promise<Array<{startISO: string, endISO: string, label: string}>>}
 */
async function getAvailableSlots({ date, config = {} }) {
  const timezone = config.timezone || DEFAULT_TIMEZONE;
  const calendarId = config.calendarId || 'primary';
  const concurrentSlots = Math.max(1, Math.min(5, parseInt(config.concurrentSlots, 10) || 1));
  const now = config.now instanceof Date ? config.now : new Date();

  const dateIdentifier = date instanceof Date ? getDayIdentifier(date, timezone) : String(date);
  const { year, month, day } = parseDateIdentifier(dateIdentifier);
  const dayUtcMidnight = zonedTimeToUtc(year, month, day, 0, 0, timezone);

  const schedule = getDaySchedule(config, dayUtcMidnight, timezone);
  if (!schedule) return [];

  const timeMin = zonedTimeToUtc(year, month, day, 0, 0, timezone).toISOString();
  const timeMax = zonedTimeToUtc(year, month, day, 23, 59, timezone).toISOString();

  const calendar = getCalendarClient(config);
  const busy = await fetchBusyIntervals(calendar, calendarId, timeMin, timeMax);

  const times = generateDaySlots(schedule.start, schedule.end, schedule.slotMinutes);
  const output = [];
  for (const timeStr of times) {
    const [h, m] = timeStr.split(':').map(Number);
    const startUtc = zonedTimeToUtc(year, month, day, h, m, timezone);
    if (startUtc < now) continue;
    const endUtc = new Date(startUtc.getTime() + schedule.slotMinutes * 60 * 1000);

    const overlapCount = busy.reduce((acc, b) => acc + (startUtc.getTime() < b.end && endUtc.getTime() > b.start ? 1 : 0), 0);
    if (overlapCount >= concurrentSlots) continue;

    const label = new Intl.DateTimeFormat('es-CL', {
      weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone,
    }).format(startUtc);

    output.push({ startISO: startUtc.toISOString(), endISO: endUtc.toISOString(), label });
  }
  return output;
}

function generateAppointmentId(prefix) {
  const hex = Math.random().toString(16).slice(2, 6).toUpperCase();
  const nums = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${hex}-${nums}`;
}

/**
 * @param {{slot: {startISO: string, endISO?: string}, lead: {name: string, email: string, phone?: string, rut?: string}, config: object}} params
 */
async function createAppointment({ slot, lead, config = {} }) {
  if (!slot?.startISO || !lead?.name || !lead?.email) {
    return { success: false, message: 'Datos incompletos: se requiere slot.startISO, lead.name y lead.email.' };
  }

  const timezone = config.timezone || DEFAULT_TIMEZONE;
  const calendarId = config.calendarId || 'primary';
  const slotMinutes = config.slotMinutes || DEFAULT_SLOT_MINUTES;
  const concurrentSlots = Math.max(1, Math.min(5, parseInt(config.concurrentSlots, 10) || 1));
  const startISO = slot.startISO;
  const endISO = slot.endISO || new Date(new Date(startISO).getTime() + slotMinutes * 60 * 1000).toISOString();

  let calendar;
  try {
    calendar = getCalendarClient(config);
  } catch (err) {
    return { success: false, message: err.message };
  }

  try {
    // Chequeo anti race-condition justo antes de insertar (mismo criterio de
    // overlap que getAvailableSlots, con events.list — no freeBusy).
    const conflictCheck = await calendar.events.list({
      calendarId,
      timeMin: startISO,
      timeMax: endISO,
      singleEvents: true,
      maxResults: 10,
    });
    const startMs = new Date(startISO).getTime();
    const endMs = new Date(endISO).getTime();
    const conflicting = toBusyIntervals(conflictCheck.data.items)
      .filter((busy) => busy.start < endMs && busy.end > startMs);

    if (conflicting.length >= concurrentSlots) {
      return { success: false, conflict: true, conflictSlot: { startISO, endISO }, message: 'El horario se ocupó justo antes de confirmar.' };
    }

    const appointmentId = generateAppointmentId(config.appointmentIdPrefix || 'BK');
    const brandName = config.brandName || 'Cita';
    const extraLines = Array.isArray(config.additionalData)
      ? config.additionalData.map((f) => `${f.label}: ${f.value}`).join('\n')
      : '';

    const eventResource = {
      summary: `${brandName} - ${lead.name}`,
      description: [
        `[${appointmentId}]`,
        '',
        `Nombre: ${lead.name}`,
        `Email: ${lead.email}`,
        lead.phone ? `Telefono: ${lead.phone}` : null,
        lead.rut ? `RUT: ${lead.rut}` : null,
        extraLines || null,
      ].filter(Boolean).join('\n'),
      start: { dateTime: startISO, timeZone: timezone },
      end: { dateTime: endISO, timeZone: timezone },
      attendees: [{ email: lead.email }],
      reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 24 * 60 }, { method: 'popup', minutes: 60 }] },
    };

    const insertRes = await calendar.events.insert({ calendarId, resource: eventResource, sendNotifications: config.sendNotifications !== false });

    return { success: true, appointmentId, eventId: insertRes.data?.id || null, htmlLink: insertRes.data?.htmlLink || null };
  } catch (err) {
    if (err.message && err.message.includes('Insufficient Permission')) {
      return { success: false, message: 'Problema de permisos con Google Calendar.' };
    }
    return { success: false, message: 'Problema técnico con Google Calendar.' };
  }
}

/**
 * @param {{eventId: string, config: object}} params
 */
async function cancelAppointment({ eventId, config = {} }) {
  if (!eventId) return { success: false, message: 'Falta eventId.' };

  let calendar;
  try {
    calendar = getCalendarClient(config);
  } catch (err) {
    return { success: false, message: err.message };
  }

  try {
    await calendar.events.delete({
      calendarId: config.calendarId || 'primary',
      eventId,
      sendNotifications: config.sendNotifications !== false,
    });
    return { success: true };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

module.exports = {
  parseDateTime,
  getAvailableSlots,
  createAppointment,
  cancelAppointment,
};
