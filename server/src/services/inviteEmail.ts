// E-mail de convite montado no servidor, só com dados lidos do banco.
// Textos livres (observações) ficam de fora: aparecem na página do link.

export interface InviteData {
  memberName: string;
  instrument: string;
  organizationName: string;
  churchName?: string | null;
  title: string;
  date: string;
  time: string;
  location: string;
  leaderName: string;
  setlist: { title: string; artist: string; key: string; cifraClubUrl?: string | null; youtubeUrl?: string | null }[];
  link: string;
  /** Na apresentação de dança o app diz "Músicas". */
  songsTitle?: string;
  /** Só com a migração 001600. */
  rehearsal?: { date: string; time?: string | null; location?: string | null };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Terminações que os programas de e-mail costumam transformar em link.
const TLDS = 'com|net|org|br|io|ly|me|app|dev|link|info|biz|xyz|top|site|online|shop|click|live|co|us|pt|tk|ru|cn|gg|to|cc|ai';
const LINKS = new RegExp(
  [
    String.raw`\b(?:https?|ftp|mailto|tel|sms|data|javascript):\S*`,
    String.raw`\bwww\.\S+`,
    String.raw`(?:[\p{L}\p{N}._%+-]+@)?(?:[\p{L}\p{N}-]+\.)+(?:${TLDS})(?![\p{L}\p{N}-])(?:[/?#:]\S*)?`,
    String.raw`\b\d{1,3}(?:\.\d{1,3}){3}\b\S*`,
  ].join('|'),
  'giu',
);

/**
 * Campo digitado por alguém que vai no e-mail: sem endereço que vire link, para o
 * convite não servir de isca. O que sobrar com ponto colado ganha um espaço.
 */
export function plainText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\u3002/g, '.')
    .replace(/\s+/g, ' ')
    .replace(LINKS, '[link removido]')
    .replace(/\.(?=\p{L})/gu, '. ')
    .trim()
    .slice(0, 200);
}

/** Só https e só nos domínios esperados: o e-mail não leva link para qualquer site. */
function trustedUrl(value: string | null | undefined, domains: string[]): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const trusted = domains.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
    // O YouTube tem um endereço que redireciona para qualquer site.
    const redirect = /^\/(redirect|attribution_link)/i.test(url.pathname);
    return url.protocol === 'https:' && trusted && !redirect && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

export const formatDate = (date: string) => date.split('-').reverse().join('/');

export function inviteSubject(data: Pick<InviteData, 'title' | 'date'>): string {
  return `Nova escala: ${plainText(data.title).slice(0, 120)} (${formatDate(data.date)})`;
}

export function inviteHtml(data: InviteData): string {
  const e = (value: string) => escapeHtml(plainText(value));
  const songs = data.setlist
    .map((song) => {
      const links = [
        [trustedUrl(song.cifraClubUrl, ['cifraclub.com.br']), 'Cifra Club'],
        [trustedUrl(song.youtubeUrl, ['youtube.com', 'youtu.be']), 'YouTube'],
      ]
        .filter(([url]) => url)
        .map(([url, label]) => ` · <a href="${escapeHtml(url!)}">${label}</a>`)
        .join('');
      return `<li>${e(song.title)} — ${e(song.artist)} (tom ${e(song.key)})${links}</li>`;
    })
    .join('');
  const rehearsal = data.rehearsal
    ? `<br>Ensaio: <strong>${e(formatDate(data.rehearsal.date))}${data.rehearsal.time ? ` às ${e(data.rehearsal.time.slice(0, 5))}` : ''}</strong>${data.rehearsal.location ? ` · ${e(data.rehearsal.location)}` : ''}`
    : '';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"></head>
<body style="font-family:sans-serif;color:#334155;max-width:600px;margin:0 auto;padding:16px">
<p style="color:#4338ca;font-weight:700">${e(data.organizationName)}${data.churchName ? ` · ${e(data.churchName)}` : ''}</p>
<p>Olá, <strong>${e(data.memberName)}</strong>! Você foi escalado(a) para:</p>
<h2 style="margin:0 0 8px">${e(data.title)}</h2>
<p>Data: <strong>${e(formatDate(data.date))}</strong> às <strong>${e(data.time.slice(0, 5))}</strong><br>
Local: ${e(data.location || 'a definir')}<br>
Função: <strong>${e(data.instrument)}</strong><br>
Ministro do dia: ${e(data.leaderName || 'a definir')}${rehearsal}</p>
${songs ? `<h3>${data.songsTitle ?? 'Repertório'}</h3><ol>${songs}</ol>` : ''}
<p style="text-align:center;margin:28px 0"><a href="${escapeHtml(data.link)}" style="background:#4338ca;color:#fff;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:700">Responder ao convite</a></p>
<p style="font-size:12px;color:#64748b">Não precisa de login. O link é pessoal: não encaminhe este e-mail.</p>
</body></html>`;
}
