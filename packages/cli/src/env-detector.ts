// packages/cli/src/env-detector.ts
//
// Per docs/architecture.md (adaptive notification): tells the notifier
// whether it is running under a CLI terminal or an IDE-hosted environment,
// so the right notification channel is used.
import type { ClientType } from '@mentix/common';

export interface EnvironmentInfo {
  clientType: ClientType;
  activeTerminal?: string;
  isGuiFocused: boolean;
}

export function detectEnvironment(): EnvironmentInfo {
  const isVSCode =
    Boolean(process.env.VSCODE_PID) || Boolean(process.env.TERM_PROGRAM?.includes('vscode'));

  if (isVSCode) {
    return { clientType: 'vscode_extension', isGuiFocused: true };
  }

  const termProgram = process.env.TERM_PROGRAM ?? 'unknown_terminal';
  return {
    clientType: 'cli_daemon',
    activeTerminal: termProgram,
    isGuiFocused: false,
  };
}
