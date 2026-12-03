#!/usr/bin/env node
// packages/cli/src/bin.ts
import { Command } from 'commander';
import { loginWithGitHub, loginDevMode, getStoredCredentials } from './github-auth.js';
import { startDaemon } from './daemon.js';
import { attachToSession } from './attach-client.js';

const program = new Command();

program
  .name('mentix')
  .description('Pull a real person into your running AI agent session.')
  .version('0.1.0');

program
  .command('login')
  .description(
    'Authenticate as the inviter (sender). Receivers never need to run this to view an invite.'
  )
  .option('--dev', 'skip real GitHub OAuth and create a local-only dev identity for testing')
  .action(async (opts: { dev?: boolean }) => {
    try {
      const creds = opts.dev ? await loginDevMode() : await loginWithGitHub();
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

const daemon = program
  .command('daemon')
  .description('Run the local background daemon that bridges the MCP server and the relay.');

daemon
  .command('start')
  .description('Start the daemon in the foreground (keep it in a visible terminal tab for MVP).')
  .action(() => {
    startDaemon();
  });

program
  .command('approve <mentionId>')
  .description(
    'Approve a pending mention that could not be confirmed interactively when it was created.'
  )
  .action(async (mentionId: string) => {
    const port = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
    const res = await fetch(`http://127.0.0.1:${port}/approve/${encodeURIComponent(mentionId)}`, {
      method: 'POST',
    });
    const body = await res.json();
    console.log(body);
  });

program
  .command('reply <sessionId> <message>')
  .description(
    "Reply into a session you own (the original sender's side of an ongoing conversation)."
  )
  .action(async (sessionId: string, message: string) => {
    const port = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/reply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, message }),
      });
      const body = await res.json();
      console.log(body);
    } catch (err) {
      console.error(
        'Could not reach the daemon. Is `mentix daemon start` running?',
        (err as Error).message
      );
      process.exit(1);
    }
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
