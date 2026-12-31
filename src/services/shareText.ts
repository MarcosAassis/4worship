// Mensagem da escala para o grupo do WhatsApp.
import type { MinistryType, WorshipEvent } from '../types';
import { typeInfo, usesSongs } from './ministry';
import { rehearsalLabel } from './rehearsal';
import { byPerson, personStatus } from './roster';

export function scaleShareText(type: MinistryType, evt: WorshipEvent): string {
  const presentation = type === 'dance' && evt.purpose === 'presentation';
  const heading =
    type === 'music' ? 'ESCALA DE LOUVOR' : presentation ? 'ESCALA DE APRESENTAÇÃO' : 'ESCALA';
  const team = byPerson(evt.members)
    .map((lines) => {
      const status = personStatus(lines);
      const label = status === 'CONFIRMED' ? '✅ Confirmado' : status === 'DECLINED' ? '❌ Recusou' : '⏳ Pendente';
      return `• ${lines[0].user.name} - ${lines.map((m) => m.instrument).join(', ')} [${label}]`;
    })
    .join('\n');
  const songs = usesSongs(type, evt)
    ? `\n\n*🎵 ${type === 'music' ? 'Repertório' : 'Músicas'}:* ${evt.setlist.length} músicas selecionadas.`
    : '';
  const rehearsal = rehearsalLabel(evt);
  return `*${typeInfo(type).emoji} ${heading}: ${evt.title}*\n📅 Data: ${evt.date} às ${evt.time}\n📍 Local: ${evt.location}${rehearsal ? `\n🔁 Ensaio: ${rehearsal}` : ''}${evt.leaderName ? `\n👤 Ministro do dia: ${evt.leaderName}` : ''}\n\n*👥 Equipe Escalada:*\n${team}${songs}`;
}
