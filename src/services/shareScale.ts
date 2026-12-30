import { MinistryType, WorshipEvent } from '../types';
import { scaleShareText } from './shareText';

/** Copia a mensagem da escala e abre o WhatsApp. */
export function shareScale(type: MinistryType, event: WorshipEvent): boolean {
  const text = scaleShareText(type, event);
  const copied = Boolean(navigator.clipboard);
  if (copied) navigator.clipboard.writeText(text);
  // Celular abre o aplicativo; computador, o WhatsApp Web.
  const host = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'api' : 'web';
  window.open(`https://${host}.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  return copied;
}
