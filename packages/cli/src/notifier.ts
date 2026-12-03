// packages/cli/src/notifier.ts
//
// Fires both a system-native desktop toast and a terminal bell/OSC9 signal,
// per docs/architecture.md. Both fire regardless of detected
// environment for MVP simplicity — splitting by detectEnvironment() is a
// cheap follow-up once real usage shows which channel people actually act on.
import notifier from 'node-notifier';

export interface NotifyOptions {
  title: string;
  message: string;
  /** Deep link, e.g. mentix://attach?token=xxx — not yet wired to a URI handler. */
  openUrl?: string;
}

export function notify(options: NotifyOptions): void {
  try {
    notifier.notify({
      title: options.title,
      message: options.message,
      wait: false,
    });
  } catch (err) {
    console.error('[mentix] desktop notification failed, falling back to console:', err);
  }

  triggerTerminalBell(options.title, options.message);
}

export function triggerTerminalBell(title: string, message: string): void {
  if (!process.stdout.isTTY) {
    return;
  }
  // ASCII bell (0x07)
  process.stdout.write('\x07');
  // OSC 9 — supported by iTerm2, Kitty, WezTerm, Windows Terminal
  // Strip BEL and ESC so message content cannot terminate or inject escape sequences.
  // (String replaceAll instead of a regex, to satisfy ESLint's no-control-regex.)
  const text = `${title}: ${message}`.replaceAll('\x07', '').replaceAll('\x1b', '');
  process.stdout.write(`\x1b]9;${text}\x07`);
}
