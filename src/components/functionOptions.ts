import { createContext } from 'react';
import type { InstrumentType, MinistryType } from '../types';
import { functionsOf } from '../services/ministry';

/** Funções que podem ser escolhidas: o banco sem a migração 001100 aceita só as antigas. */
export const FunctionOptions = createContext<InstrumentType[]>(functionsOf('music'));

/** Tipo do ministério aberto. */
export const MinistryKind = createContext<MinistryType>('music');
