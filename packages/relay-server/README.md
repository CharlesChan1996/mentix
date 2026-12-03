# @mentix/relay-server

The Mentix relay. Routes mentions, mints one-time invite links, and delivers shared context and replies. Part of [Mentix](https://github.com/CharlesChan1996/mentix).

The easiest way to run it is through the CLI:

```bash
npm install -g @mentix/cli
mentix relay
```

To run only the relay:

```bash
npx @mentix/relay-server
```

To start it from code:

```ts
import { startRelay } from '@mentix/relay-server';

const relay = await startRelay({ port: 8766 });
// Later:
await relay.close();
```

It serves WebSocket at `/ws` for daemons and `mentix attach`, and a small HTTP API for receivers' agents: `POST /invite/open`, `POST /invite/reply`, and `GET /healthz`. The protocol is described in the [architecture document](https://github.com/CharlesChan1996/mentix/blob/main/docs/architecture.md#protocol).

See the [self-hosting guide](https://github.com/CharlesChan1996/mentix/blob/main/docs/self-hosting.md).

License: MIT
