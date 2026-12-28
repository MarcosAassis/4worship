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
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Só https e só nos domínios esperados: o e-mail não leva link para qualquer site. */
function trustedUrl(value: string | null | undefined, domains: string[]): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const trusted = domains.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
    return url.protocol === 'https:' && trusted && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

export const formatDate = (date: string) => date.split('-').reverse().join('/');

export function inviteSubject(data: Pick<InviteData, 'title' | 'date'>): string {
  return `Nova escala: ${data.title.replace(/\s+/g, ' ').slice(0, 120)} (${formatDate(data.date)})`;
}

export function inviteHtml(data: InviteData): string {
  const e = escapeHtml;
  const songs = data.setlist
    .map((song) => {
      const links = [
        [trustedUrl(song.cifraClubUrl, ['cifraclub.com.br']), 'Cifra Club'],
        [trustedUrl(song.youtubeUrl, ['youtube.com', 'youtu.be']), 'YouTube'],
      ]
        .filter(([url]) => url)
        .map(([url, label]) => ` · <a href="${e(url!)}">${label}</a>`)
        .join('');
      return `<li>${e(song.title)} — ${e(song.artist)} (tom ${e(song.key)})${links}</li>`;
    })
    .join('');
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"></head>
<body style="font-family:sans-serif;color:#334155;max-width:600px;margin:0 auto;padding:16px">
<p style="color:#4338ca;font-weight:700">${e(data.organizationName)}${data.churchName ? ` · ${e(data.churchName)}` : ''}</p>
<p>Olá, <strong>${e(data.memberName)}</strong>! Você foi escalado(a) para:</p>
<h2 style="margin:0 0 8px">${e(data.title)}</h2>
<p>Data: <strong>${e(formatDate(data.date))}</strong> às <strong>${e(data.time.slice(0, 5))}</strong><br>
Local: ${e(data.location || 'a definir')}<br>
Função: <strong>${e(data.instrument)}</strong><br>
Líder: ${e(data.leaderName || 'a definir')}</p>
${songs ? `<h3>Repertório</h3><ol>${songs}</ol>` : ''}
<p style="text-align:center;margin:28px 0"><a href="${e(data.link)}" style="background:#4338ca;color:#fff;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:700">Responder ao convite</a></p>
<p style="font-size:12px;color:#64748b">Não precisa de login. O link é pessoal: não encaminhe este e-mail.</p>
</body></html>`;
}
