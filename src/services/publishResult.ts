import type { EmailNotificationLog } from '../types';

export function describePublishResult(statuses: EmailNotificationLog['status'][]): string {
  const total = statuses.length;
  const count = (wanted: EmailNotificationLog['status']) => statuses.filter((s) => s === wanted).length;
  const sent = count('SENT');

  if (total === 0) return 'Escala publicada. Ninguém escalado para receber convite.';
  if (sent === total) return `Escala publicada. Convites enviados: ${sent}.`;
  if (count('DISABLED') === total) {
    return 'Escala publicada. O envio de e-mail está desativado: nenhum convite foi enviado.';
  }
  if (count('SIMULATED') === total) {
    return 'Escala publicada. Modo teste: nenhum convite foi enviado.';
  }
  if (sent === 0) return 'Escala publicada, mas nenhum convite foi enviado.';
  return `Escala publicada. Só ${sent} de ${total} convites foram enviados.`;
}
