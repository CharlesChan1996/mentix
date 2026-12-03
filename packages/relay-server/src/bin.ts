#!/usr/bin/env node
// packages/relay-server/src/bin.ts
//
// Runs a relay on its own (`npx @mentix/relay-server`), with request logging
// on. Most people use `mentix relay` from @mentix/cli instead.
import { startRelay } from './server.js';

const port = Number(process.env.MENTIX_RELAY_PORT ?? 8766);
const host = process.env.MENTIX_RELAY_HOST ?? '0.0.0.0';

startRelay({ port, host }).catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
