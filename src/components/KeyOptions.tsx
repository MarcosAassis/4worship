import React from 'react';
import { MAJOR_KEYS, MINOR_KEYS } from '../services/musicKeys';

interface KeyOptionsProps {
  /** Tom já salvo; entra na lista se usar outro nome (ex.: C#), para não ser trocado sem querer. */
  current?: string;
  prefix?: string;
}

export const KeyOptions: React.FC<KeyOptionsProps> = ({ current, prefix = '' }) => (
  <>
    {current && !MAJOR_KEYS.includes(current) && !MINOR_KEYS.includes(current) && (
      <option value={current}>{prefix}{current}</option>
    )}
    <optgroup label="Maiores">
      {MAJOR_KEYS.map((key) => (
        <option key={key} value={key}>{prefix}{key}</option>
      ))}
    </optgroup>
    <optgroup label="Menores">
      {MINOR_KEYS.map((key) => (
        <option key={key} value={key}>{prefix}{key}</option>
      ))}
    </optgroup>
  </>
);
