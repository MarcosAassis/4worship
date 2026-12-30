import { MinistryType, WorshipEvent } from '../types';
import { typeInfo, isPresentation } from './ministry';
import { apiUrl } from './apiBase';

/** Só SENT significa que um e-mail saiu de verdade. */
export type EmailSendStatus = 'SENT' | 'SIMULATED' | 'DISABLED' | 'FAILED';

export interface ResendSendResult {
  status: EmailSendStatus;
  messageId?: string;
  error?: string;
}

interface SendResponseBody {
  success?: boolean;
  messageId?: string;
  error?: string;
  message?: string;
  code?: string;
  isSimulated?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ResendEmailService {
  private static apiKey: string = '';
  private static fromEmail: string = 'escalas@4worship.com';

  public static setCredentials(key: string, from?: string) {
    this.apiKey = key;
    if (from) this.fromEmail = from;
  }

  public static getCredentials() {
    return {
      apiKey: this.apiKey,
      fromEmail: this.fromEmail,
      isConfigured: Boolean(this.apiKey && this.apiKey.startsWith('re_')),
    };
  }

  /** E-mail não mostra SVG: PNG por endereço absoluto. Com a imagem bloqueada, aparece o texto alternativo. */
  private static brandImageHtml(appBaseUrl: string): string {
    const src = escapeHtml(`${appBaseUrl.replace(/\/$/, '')}/email-logo.png`);
    return `<img src="${src}" width="56" height="56" alt="4worship" style="display: block; margin: 0 auto 12px auto; border: 0; font-size: 11px; font-weight: 700; color: #ffffff;">`;
  }

  /**
   * Generates a modern HTML email template for Leader Substitution Alert
   */
  public static generateSubstitutionAlertHtml(params: {
    leaderName: string;
    musicianName: string;
    instrument: string;
    event: WorshipEvent;
    declineReason?: string;
    appBaseUrl: string;
    ministryType?: MinistryType;
  }): string {
    const { event, appBaseUrl, ministryType = 'music' } = params;
    const music = ministryType === 'music';
    const leaderName = escapeHtml(params.leaderName);
    const musicianName = escapeHtml(params.musicianName);
    const instrument = escapeHtml(params.instrument);
    const declineReason = params.declineReason ? escapeHtml(params.declineReason) : '';
    
    return `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Alerta de Substituição de Escala</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: sans-serif; color: #334155;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="600" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; border: 1px solid #fee2e2; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06);">
          
          <tr>
            <td style="background-color: #dc2626; padding: 24px; text-align: center; color: #ffffff;">
              ${ResendEmailService.brandImageHtml(appBaseUrl)}
              <div style="font-size: 12px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;">⚠️ Alerta de Substituição Imediata</div>
              <h2 style="margin: 6px 0 0 0; font-size: 20px; font-weight: 800; color: #ffffff;">${music ? 'Músico' : 'Membro'} Recusou a Escala</h2>
            </td>
          </tr>

          <tr>
            <td style="padding: 24px;">
              <p style="font-size: 15px; margin: 0 0 16px 0;">Olá, Líder <strong>${leaderName}</strong>,</p>
              
              <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 16px; border-radius: 6px; margin-bottom: 20px;">
                <p style="margin: 0 0 8px 0; font-size: 15px; color: #991b1b; font-weight: 700;">
                  ${musicianName} não poderá participar ${isPresentation(ministryType, event) ? 'na apresentação' : 'no culto'}:
                </p>
                <div style="font-size: 14px; color: #7f1d1d; margin-bottom: 4px;">
                  📌 <strong>Evento:</strong> ${escapeHtml(event.title)} (${escapeHtml(event.date)} às ${escapeHtml(event.time)})
                </div>
                <div style="font-size: 14px; color: #7f1d1d; margin-bottom: 4px;">
                  ${typeInfo(ministryType).emoji} <strong>${music ? 'Instrumento Vago' : 'Função Vaga'}:</strong> ${instrument}
                </div>
                <div style="font-size: 14px; color: #7f1d1d;">
                  📝 <strong>Motivo informado:</strong> "${declineReason || 'Não informado pelo membro'}"
                </div>
              </div>

              <p style="font-size: 14px; line-height: 1.5; color: #475569;">
                Acesse o painel do 4worship agora para escalar outro ${music ? 'músico ' : ''}substituto para a função de <strong>${instrument}</strong>.
              </p>

              <div style="text-align: center; margin: 24px 0 12px 0;">
                <a href="${appBaseUrl}?eventId=${event.id}" target="_blank" style="background-color: #1e1b4b; color: #ffffff; padding: 12px 24px; border-radius: 8px; font-weight: 700; text-decoration: none; display: inline-block;">
                  🛠️ Abrir Escala e Escalar Substituto
                </a>
              </div>
            </td>
          </tr>

          <tr>
            <td style="background-color: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
              4worship Notificações Automáticas &bull; Powered by Resend
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }

  /**
   * Sends email through the backend (Resend key stays on the server).
   */
  public static async sendEmail(params: {
    to: string;
    subject: string;
    html: string;
  }): Promise<ResendSendResult> {
    try {
      const response = await fetch(apiUrl('/api/email/send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = (await response.json().catch(() => ({}))) as SendResponseBody;
      if (data.code === 'email_disabled' || data.error === 'email_disabled') {
        return { status: 'DISABLED', error: 'O envio de e-mail está desativado neste servidor.' };
      }
      if (!response.ok || !data.success) {
        return { status: 'FAILED', error: data.message || data.error || 'Falha ao enviar e-mail.' };
      }
      if (data.isSimulated) {
        return { status: 'SIMULATED', messageId: data.messageId };
      }
      return { status: 'SENT', messageId: data.messageId };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro de rede ao enviar e-mail.';
      return { status: 'FAILED', error: message };
    }
  }
}
