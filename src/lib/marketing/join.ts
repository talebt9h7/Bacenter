import type { WaConfig } from '@/lib/whatsapp/config';
import { JOIN_TEXT } from '@/lib/whatsapp/rules';

/** Opens a chat with the shop with the joining words already written; sending them is the person's permission. */
export function joinLink(config: Pick<WaConfig, 'displayPhone'>) {
  const phone = config.displayPhone.replace(/\D/g, '');
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(JOIN_TEXT)}` : '';
}
