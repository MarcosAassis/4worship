// Mensagem da escala para o grupo do WhatsApp.
import type { MinistryType, WorshipEvent } from '../types';
import { typeInfo, usesSongs } from './ministry';
import { rehearsalLabel } from './rehearsal';

export function scaleShareText(type: MinistryType, evt: WorshipEvent): string {
  const presentation = type === 'dance' && evt.purpose === 'presentation';
  const heading =
    type === 'music' ? 'ESCALA DE LOUVOR' : presentation ? 'ESCALA DE APRESENTAÇÃO' : 'ESCALA';
  const team = evt.members
    .map((m) => `• ${m.user.name} - ${m.instrument} [${m.status === 'CONFIRMED' ? '✅ Confirmado' : m.status === 'DECLINED' ? '❌ Recusou' : '⏳ Pendente'}]`)
    .join('\n');
  const songs = usesSongs(type, evt)
    ? `\n\n*🎵 ${type === 'music' ? 'Repertório' : 'Músicas'}:* ${evt.setlist.length} músicas selecionadas.`
    : '';
  const rehearsal = rehearsalLabel(evt);
  return `*${typeInfo(type).emoji} ${heading}: ${evt.title}*\n📅 Data: ${evt.date} às ${evt.time}\n📍 Local: ${evt.location}${rehearsal ? `\n🔁 Ensaio: ${rehearsal}` : ''}${evt.leaderName ? `\n👤 Líder: ${evt.leaderName}` : ''}\n\n*👥 Equipe Escalada:*\n${team}${songs}`;
}
