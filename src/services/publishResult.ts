/** `devices`: aparelhos que receberam a notificação. Publicar não envia e-mail. */
export function describePublishResult(devices: number): string {
  if (devices === 1) return 'Escala publicada. 1 aparelho recebeu a notificação.';
  if (devices > 1) return `Escala publicada. ${devices} aparelhos receberam a notificação.`;
  return 'Escala publicada. Nenhuma notificação saiu. Avise a equipe pelo WhatsApp.';
}
