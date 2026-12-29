import { createContext } from 'react';
import type { InstrumentType } from '../types';
import { INSTRUMENTS } from '../services/autoSchedule';

/** Funções que podem ser escolhidas: o banco sem a migração 001100 aceita só as antigas. */
export const FunctionOptions = createContext<InstrumentType[]>(INSTRUMENTS);
