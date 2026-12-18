// Built-in recipe library. Bump LIBRARY_VERSION when recipes are added or changed so devices pick them up.
import { MEALS_A } from './meals-a.js';
import { MEALS_B } from './meals-b.js';
import { SIDES } from './sides.js';
import { DRESSINGS } from './dressings.js';

export const LIBRARY_VERSION = 2;
export const LIBRARY = [...MEALS_A, ...MEALS_B, ...SIDES, ...DRESSINGS];
