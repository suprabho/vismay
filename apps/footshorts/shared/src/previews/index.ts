/**
 * Page previews, the client-safe half: the stored shape, the names and colour
 * helpers the renderers share. The server half (reads, the model, writes) is
 * `@footshorts/shared/previews/server`.
 */
export * from './types';
export { clubCode, competitionCode, competitionName, ordinal, seasonLabel, shortName } from './names';
export { contrast, mix, resultColours } from './palette';
export * from './layout';
