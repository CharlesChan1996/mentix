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

See the [self-hosting guide](https://github.com/CharlesChan1996/mentix/blob/main/docs/self-hosting.md).

License: MIT
