// Violão e guitarra: Material Design Icons (Pictogrammers, licença Apache 2.0). Baixo: desenho próprio.
import React from 'react';

const icon = (path: string) => ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d={path} />
  </svg>
);

export const AcousticGuitar = icon('M19.59 3H22v2h-1.59l-4.24 4.24c-.37-.56-.85-1.04-1.41-1.41zM12 8a4 4 0 0 1 4 4a3.99 3.99 0 0 1-3 3.87V16a5 5 0 0 1-5 5a5 5 0 0 1-5-5a5 5 0 0 1 5-5h.13c.45-1.76 2.04-3 3.87-3m0 2.5a1.5 1.5 0 0 0-1.5 1.5a1.5 1.5 0 0 0 1.5 1.5a1.5 1.5 0 0 0 1.5-1.5a1.5 1.5 0 0 0-1.5-1.5m-5.06 3.74l-.71.7l2.83 2.83l.71-.71z');
export const ElectricGuitar = icon('M19.59 3H22v2h-1.59l-5.29 5.29l-1.41-1.39zM12 9c.26 0 .5.1.71.3l2 2c.18.2.29.43.29.7l-.1.4l-4 8c-.19.35-.54.53-.9.53c-.35 0-.71-.18-.89-.53l-1.86-3.7l-3.7-1.8c-.37-.2-.55-.55-.55-.9s.18-.7.55-.9l8-4c.14-.1.29-.1.45-.1m-2.65 2.82l-.7.68l2.85 2.85l.68-.7zm-1.41 1.41l-.71.71l2.83 2.83l.71-.71z');
/** Mão do braço com as quatro tarraxas. */
export const BassGuitar = icon(
  'M10 23v-4L9 17l4-13c.7-2.3 2.6-3.4 4.4-2.7 2 .8 2.3 3.2.6 4.9L16 8c.8 3 2 5.6 2 7-2.6.8-4 2.500-4 5v3z' +
    'M9.600 3.400a1.700 1.700 0 1 1-3.400 0 1.700 1.700 0 1 1 3.400 0M8.200 7.800a1.700 1.700 0 1 1-3.400 0 1.700 1.700 0 1 1 3.400 0' +
    'M6.800 12.200a1.700 1.700 0 1 1-3.400 0 1.700 1.700 0 1 1 3.400 0M5.400 16.600a1.700 1.700 0 1 1-3.400 0 1.700 1.700 0 1 1 3.400 0' +
    'M9 3h3v.9H9zM7.600 7.400h3.200v.9H7.600zM6.200 11.800h3.200v.9H6.200zM4.800 16.200H9v.9H4.800z',
);
