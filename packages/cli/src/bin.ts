#!/usr/bin/env node
// packages/cli/src/bin.ts
import { readFileSync } from 'node:fs';
import { Command } from 'commander';
import { parseAccess } from '@mentix/common';
import { loginWithGitHub, loginDevMode, getStoredCredentials } from './github-auth.js';
import { startDaemon } from './daemon.js';
import { attachToSession } from './attach-client.js';
import { getDefaultAccess, setDefaultAccess } from './settings.js';

const packageJsonUrl = new URL('../package.json', import.meta.url);
const { version } = JSON.parse(readFileSync(packageJsonUrl, 'utf8')) as { version: string };

const DAEMON_PORT = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
const DAEMON_URL = `http://127.0.0.1:${DAEMON_PORT}`;

interface PreviewMessage {
  role: string;
  content: string;
}

interface PendingMention {
  mention_id: string;
  contact_hint: string;
  session_id: string;
  access?: string;
  history_source?: string;
  preview: PreviewMessage[];
}

interface MentionResult {
  error?: string;
  cancelled?: boolean;
  requires_preview_approval?: boolean;
  mention_id?: string;
  session_id?: string;
  invite_link?: string;
  access?: string;
  note?: string;
  history_source?: string;
  preview?: PreviewMessage[];
}

/** Calls the local daemon. Exits with a clear message if it isn't running. */
async function callDaemon<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${DAEMON_URL}${path}`, init);
  } catch {
    console.error('Could not reach the daemon. Start it with `mentix daemon start`.');
    return process.exit(1);
  }
  return (await res.json()) as T;
}

function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function printPreview(preview: PreviewMessage[] = []): void {
  for (const message of preview) {
    console.log(`  ${message.role}: ${message.content}`);
  }
}

/** Prints the outcome of a mention or an approval. */
function reportMention(result: MentionResult, linkOnly = false): void {
  if (result.error) {
    console.error(`Failed: ${result.error}`);
    process.exit(1);
  }
  if (result.cancelled) {
    console.log('Cancelled. Nothing was sent.');
    return;
  }
  if (result.requires_preview_approval) {
    console.log('This will be shared:');
    if (result.history_source) console.log(`  from: ${result.history_source}`);
    if (result.note && result.preview?.length !== 1) {
      console.log(`  note: ${result.note}`);
    }
    printPreview(result.preview);
    if (result.access) console.log(`  access: ${result.access}`);
    console.log('Nothing has been sent yet. To send it, run: mentix approve');
    if (result.access !== 'edit') {
      console.log('To let them work in your session instead, run: mentix approve --access edit');
    }
    return;
  }
  if (linkOnly) {
    console.log(result.invite_link ?? '');
    return;
  }
  console.log(`Invite sent. Session: ${result.session_id ?? '(unknown)'}`);
  if (result.access) console.log(`Access: ${result.access}`);
  console.log(`Invite link: ${result.invite_link ?? '(none)'}`);
  console.log("If they don't get a notification, send them the link.");
}

/** Validates an --access option. Exits with a message when it is wrong. */
function accessOption(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const access = parseAccess(value);
  if (!access) {
    console.error('--access must be "copy" or "edit".');
    process.exit(1);
  }
  return access;
}

const program = new Command();

program
  .name('mentix')
  .description('Pull a real person into your running AI agent session.')
  .version(version);

program
  .command('login')
  .description(
    'Authenticate as the inviter (sender). Receivers never need to run this to view an invite.'
  )
  .option('--dev', 'skip real GitHub OAuth and create a local-only dev identity for testing')
  .option('--name <name>', 'username for the --dev identity (default: random)')
  .action(async (opts: { dev?: boolean; name?: string }) => {
    if (opts.name && !opts.dev) {
      console.error('--name only works together with --dev.');
      process.exit(1);
    }
    try {
      const creds = opts.dev ? await loginDevMode(opts.name) : await loginWithGitHub();
      console.log(`Logged in as ${creds.username}${creds.dev_mode ? ' (dev mode)' : ''}.`);
    } catch (err) {
      console.error((err as Error).message);
      process.exit(1);
    }
  });

program
  .command('whoami')
  .description('Show the currently logged-in identity, if any.')
  .action(() => {
    const creds = getStoredCredentials();
    if (!creds) {
      console.log('Not logged in. Run `mentix login` or `mentix login --dev`.');
      return;
    }
    console.log(`${creds.username} (${creds.dev_mode ? 'dev mode' : 'github'})`);
  });

program
  .command('relay')
  .description('Run a relay on this machine. One relay can serve a whole team.')
  .option('-p, --port <port>', 'port to listen on', process.env.MENTIX_RELAY_PORT ?? '8766')
  .option('--host <host>', 'network interface to bind', '0.0.0.0')
  .option('--verbose', 'log every connection and message')
  .action(async (opts: { port: string; host: string; verbose?: boolean }) => {
    const { startRelay } = await import('@mentix/relay-server');
    try {
      const relay = await startRelay({
        port: Number(opts.port),
        host: opts.host,
        logger: Boolean(opts.verbose),
      });
      console.log(`Mentix relay is running on port ${relay.port}.`);
      console.log(`  This machine:   ws://127.0.0.1:${relay.port}/ws (the default)`);
      console.log(`  Other machines: ws://<this machine's address>:${relay.port}/ws`);
      console.log('Press Ctrl+C to stop.');
    } catch (err) {
      console.error(`Could not start the relay: ${(err as Error).message}`);
      process.exit(1);
    }
  });

const settings = program.command('config').description('Show or change your settings.');

settings
  .command('get')
  .description('Show your settings.')
  .action(() => {
    console.log(`access: ${getDefaultAccess()}`);
  });

settings
  .command('set <key> <value>')
  .description('Change a setting. The only key today is "access": copy or edit.')
  .action((key: string, value: string) => {
    if (key !== 'access') {
      console.error(`Unknown setting "${key}". Available: access.`);
      process.exit(1);
    }
    const access = parseAccess(value);
    if (!access) {
      console.error('access must be "copy" or "edit".');
      process.exit(1);
    }
    setDefaultAccess(access);
    console.log(`access: ${access}`);
  });

const daemon = program
  .command('daemon')
  .description('Run the local background daemon that bridges the MCP server and the relay.');

daemon
  .command('start')
  .description('Start the daemon in the foreground. Keep it running in its own terminal.')
  .action(() => {
    startDaemon();
  });

program
  .command('mention <contact> <message>')
  .description('Mention someone by hand. Your agent makes the same call through MCP.')
  .option('--session <id>', 'session to attach the conversation to (default: a new one)')
  .option('--access <level>', 'copy (their own copy) or edit (they work in your session)')
  .action(async (contact: string, message: string, opts: { session?: string; access?: string }) => {
    const body = {
      contact_hint: contact,
      message,
      session_id: opts.session ?? `cli-${Date.now().toString(36)}`,
      share_mode: 'scoped',
      last_n_turns: 3,
      access: accessOption(opts.access),
    };
    const result = await callDaemon<MentionResult>('/mention', postJson(body));
    reportMention(result);
  });

program
  .command('approve [mentionId]')
  .description('Approve a pending mention. With no id, approves the only one waiting.')
  .option('--link-only', 'print only the invite link, for scripts')
  .option('--access <level>', 'change the access for this mention: copy or edit')
  .action(async (mentionId: string | undefined, opts: { linkOnly?: boolean; access?: string }) => {
    const access = accessOption(opts.access);
    let id = mentionId;
    if (!id) {
      const { pending } = await callDaemon<{ pending: PendingMention[] }>('/pending');
      if (pending.length === 0) {
        console.log('No mentions are waiting for approval.');
        return;
      }
      if (pending.length > 1) {
        console.log('Several mentions are waiting. Approve one by id:');
        for (const p of pending) {
          console.log(
            `  mentix approve ${p.mention_id}   (to ${p.contact_hint}, ${p.access ?? 'copy'})`
          );
        }
        process.exit(1);
      }
      const [only] = pending;
      id = only.mention_id;
      if (!opts.linkOnly) {
        console.log(`Approving the mention to ${only.contact_hint}:`);
        if (only.history_source) console.log(`  from: ${only.history_source}`);
        printPreview(only.preview);
        console.log(`  access: ${access ?? only.access ?? 'copy'}`);
      }
    }
    const path = `/approve/${encodeURIComponent(id)}`;
    const result = await callDaemon<MentionResult>(path, postJson({ access }));
    reportMention(result, opts.linkOnly);
  });

program
  .command('reply <sessionId> <message>')
  .description("Reply in a session you started (the sender's side of the conversation).")
  .action(async (sessionId: string, message: string) => {
    const body = { session_id: sessionId, message };
    const result = await callDaemon<{ sent?: boolean; error?: string }>('/reply', postJson(body));
    if (!result.sent) {
      console.error(`Failed: ${result.error ?? 'unknown error'}`);
      process.exit(1);
    }
    console.log('Reply sent.');
  });

program
  .command('attach <inviteLinkOrToken>')
  .description('View the scoped context slice shared with you. Does not require being logged in.')
  .option('--name <displayName>', 'display name to attribute your replies to (default: Guest)')
  .option(
    '--reply <message>',
    'send exactly this one reply, non-interactively, then exit (for scripted testing)'
  )
  .action(async (inviteLinkOrToken: string, opts: { name?: string; reply?: string }) => {
    try {
      await attachToSession(inviteLinkOrToken, {
        displayName: opts.name,
        nonInteractiveReply: opts.reply,
      });
    } catch (err) {
      console.error((err as Error).message);
      process.exit(1);
    }
  });

program.parse();
