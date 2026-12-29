import React, { useState } from 'react';
import { initials } from '../services/songMedia';

/** Foto da pessoa; sem foto (ou se o link falhar), as iniciais. `className` dá tamanho, forma e cores. */
export const Avatar: React.FC<{ user: { name: string; photoUrl?: string }; className: string }> = ({ user, className }) => {
  const [failed, setFailed] = useState('');
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center overflow-hidden font-bold ${className}`}>
      {user.photoUrl && user.photoUrl !== failed ? (
        <img src={user.photoUrl} alt="" onError={() => setFailed(user.photoUrl!)} className="h-full w-full object-cover" />
      ) : (
        initials(user.name)
      )}
    </span>
  );
};
