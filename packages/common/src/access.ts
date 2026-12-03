// packages/common/src/access.ts
//
// Access levels for a mention. See AccessLevel in types.ts.
import type { AccessLevel } from './types.js';

export const ACCESS_LEVELS: readonly AccessLevel[] = ['copy', 'edit'];

/** Reads an access level from user input or a stored setting. */
export function parseAccess(value: unknown): AccessLevel | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  return normalized === 'copy' || normalized === 'edit' ? normalized : undefined;
}
