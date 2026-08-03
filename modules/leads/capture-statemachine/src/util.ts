/** El canal entrega el teléfono como dígitos ("569xxxxxxxx") → E.164 con '+'. */
export function toE164(phoneDigits: string): string {
  const digits = phoneDigits.replace(/[^\d]/g, '');
  return `+${digits}`;
}
