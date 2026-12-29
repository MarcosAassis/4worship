import React, { useContext, useState } from 'react';
import { newId } from '../services/ids';
import { X, UserPlus, Users, Plus, Check } from 'lucide-react';
import { User, InstrumentType, UserRole } from '../types';
import { functionGroups, functionsOf, roleLabels } from '../services/ministry';
import { FunctionOptions, MinistryKind } from './functionOptions';

interface NewMusicianModalProps {
  onClose: () => void;
  onSave: (newMusician: User) => void | Promise<boolean>;
  /** Na nuvem, quem é cadastrado sem conta entra sempre como músico. */
  musicianOnly?: boolean;
  organizationId: string;
}

export const NewMusicianModal: React.FC<NewMusicianModalProps> = ({
  onClose,
  onSave,
  organizationId,
  musicianOnly = false,
}) => {
  const options = useContext(FunctionOptions);
  const type = useContext(MinistryKind);
  const labels = roleLabels(type);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+55 11 9');
  const [role, setRole] = useState<UserRole>('MUSICIAN');
  const [selectedInstruments, setSelectedInstruments] = useState<InstrumentType[]>(() => [functionsOf(type)[0]]);
  
  const toggleInstrument = (inst: InstrumentType) => {
    if (selectedInstruments.includes(inst)) {
      if (selectedInstruments.length > 1) {
        setSelectedInstruments(selectedInstruments.filter(i => i !== inst));
      }
    } else {
      setSelectedInstruments([...selectedInstruments, inst]);
    }
  };

  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      alert('Informe o nome e e-mail do voluntário.');
      return;
    }

    const newUser: User = {
      id: newId('usr'),
      name,
      email,
      phone: phone || undefined,
      role,
      organizationId,
      instruments: selectedInstruments,
      weeklyAvailability: [],
      blockedDates: [],
      createdAt: new Date().toISOString(),
    };

    setSaving(true);
    const ok = await onSave(newUser);
    setSaving(false);
    if (ok !== false) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[92vh] sm:max-h-[88vh] shadow-2xl overflow-hidden my-auto flex flex-col">
        
        {/* Header */}
        <div className="bg-slate-50/90 px-5 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
          <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <span>{type === 'music' ? 'Cadastrar Músico / Voluntário' : 'Cadastrar Voluntário'}</span>
          </h3>
          <button 
            onClick={onClose} 
            className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 shadow-xs transition touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
          
          <div>
            <label className="block font-bold text-slate-700 mb-1">Nome Completo *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Lucas Drummond, Camila Rocha..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">E-mail *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={type === 'music' ? 'musico@igreja.com' : 'pessoa@igreja.com'}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">WhatsApp / Telefone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+55 00 00000-0000"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          {musicianOnly ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">
              Entra como {labels.MUSICIAN.toLowerCase()}. Quando a pessoa criar a conta com este e-mail e usar o código do
              ministério, este cadastro passa a ser dela.
            </p>
          ) : (
          <div>
            <label className="block font-bold text-slate-700 mb-1">Função / Nível de Acesso</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-semibold"
            >
              <option value="MUSICIAN">{type === 'music' ? 'Voluntário / Músico' : labels.MUSICIAN}</option>
              <option value="TEAM_LEADER">{type === 'music' ? 'Líder de Louvor' : labels.TEAM_LEADER}</option>
              <option value="ADMIN">Administrador Geral</option>
            </select>
          </div>
          )}

          {/* Instruments Selection */}
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              {type === 'music' ? 'Instrumentos & Habilidades' : 'Funções'} (selecione um ou mais)
            </label>
            {functionGroups(type).map((group) => {
              const list = group.functions.filter((i) => options.includes(i));
              return list.length > 0 && (
            <fieldset key={group.title} className="mt-2">
            <legend className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{group.title}</legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {list.map(inst => {
                const selected = selectedInstruments.includes(inst);
                return (
                  <button
                    key={inst}
                    type="button"
                    onClick={() => toggleInstrument(inst)}
                    className={`px-2.5 py-1.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between transition touch-manipulation ${
                      selected
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{inst}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0 ml-1" />}
                  </button>
                );
              })}
            </div>
            </fieldset>
              );
            })}
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-xl shadow-xs transition touch-manipulation active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Salvar Voluntário</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
