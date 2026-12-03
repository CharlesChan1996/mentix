// packages/cli/src/settings.ts
//
// User settings, changed with `mentix config set`.
import { parseAccess, type AccessLevel } from '@mentix/common';
import { config } from './config-store.js';

/** The access new mentions get unless changed at approval. Defaults to copy. */
export function getDefaultAccess(): AccessLevel {
  return parseAccess(config.get('settings.access')) ?? 'copy';
}

export function setDefaultAccess(access: AccessLevel): void {
  config.set('settings.access', access);
}
