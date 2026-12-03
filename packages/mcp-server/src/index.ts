#!/usr/bin/env node
// packages/mcp-server/src/index.ts
//
// Exposes the single `mention_user` MCP tool over stdio (see
// docs/architecture.md). The tool name is kept protocol-neutral (not `mentix_invite`)
// so it could be adopted by other harnesses later without binding the
// protocol to the Mentix brand name — see docs/architecture.md.
//
// This process does NOT talk to the relay directly. It forwards requests to
// the local daemon (packages/cli/src/daemon.ts) over plain HTTP on
// 127.0.0.1, because the daemon is the one place that owns the human
// preview-confirmation step and the persistent WebSocket connection to the
// relay — the MCP server itself is a thin, stateless adapter.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { sanitizeContext } from '@mentix/common';

const DAEMON_HOST = process.env.MENTIX_DAEMON_HOST ?? '127.0.0.1';
const DAEMON_PORT = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
const DAEMON_BASE_URL = `http://${DAEMON_HOST}:${DAEMON_PORT}`;

const MENTION_USER_TOOL = {
  name: 'mention_user',
  description:
    'Invite a real person into the current session via a one-time link. They receive a ' +
    'notification and can view a scoped slice of this conversation. Default behavior shares ' +
    'only the most recent turns, and the sender must approve a preview before anything is sent.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      contact_hint: {
        type: 'string',
        description: 'How to reach the person — email, phone, or a saved GitHub handle/alias.',
      },
      message: {
        type: 'string',
        description: "A short note telling them why you're inviting them.",
      },
      session_id: { type: 'string' },
      share_mode: {
        type: 'string',
        enum: ['scoped', 'full'],
        default: 'scoped',
        description:
          "Default 'scoped': only recent N turns, previewed before sending. 'full' shares the " +
          'entire session history and also requires explicit confirmation.',
      },
      last_n_turns: {
        type: 'number',
        default: 3,
      },
    },
    required: ['contact_hint', 'session_id'],
  },
};

const server = new Server(
  { name: 'mentix-mcp-server', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [MENTION_USER_TOOL],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== 'mention_user') {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }

  const args = request.params.arguments as {
    contact_hint: string;
    message?: string;
    session_id: string;
    share_mode?: 'scoped' | 'full';
    last_n_turns?: number;
  };

  if (!args.contact_hint || !args.session_id) {
    throw new Error('contact_hint and session_id are required');
  }

  // Sanitize here too, in addition to the daemon and the relay — belt and
  // suspenders, per docs/architecture.md: never trust a single layer.
  const { cleaned: sanitizedMessage } = sanitizeContext(args.message ?? '');

  const daemonRequest = {
    contact_hint: args.contact_hint,
    message: sanitizedMessage,
    session_id: args.session_id,
    share_mode: args.share_mode ?? 'scoped',
    last_n_turns: args.last_n_turns ?? 3,
  };

  try {
    const response = await fetch(`${DAEMON_BASE_URL}/mention`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(daemonRequest),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Daemon rejected the request (${response.status}): ${errorText}`);
    }

    const result = (await response.json()) as {
      requires_preview_approval?: boolean;
      preview?: unknown;
      approve_hint?: string;
      cancelled?: boolean;
      mention_id?: string;
      invite_link?: string;
    };

    if (result.cancelled) {
      return {
        content: [{ type: 'text', text: 'The user declined to send this invitation.' }],
      };
    }

    if (result.requires_preview_approval) {
      return {
        content: [
          {
            type: 'text',
            text:
              'This was not sent yet — it requires a human preview confirmation, which is not ' +
              'interactive right now. Here is what would be shared:\n\n' +
              JSON.stringify(result.preview, null, 2) +
              `\n\nTo send it, the user should run: ${result.approve_hint ?? '`mentix approve <mention_id>`'}`,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: 'text',
          text: `Invitation sent to ${args.contact_hint}. Invite link: ${result.invite_link ?? '(pending)'}`,
        },
      ],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [
        {
          type: 'text',
          text:
            `Could not reach the local Mentix daemon at ${DAEMON_BASE_URL}. ` +
            `Make sure it is running (\`mentix daemon start\`). Details: ${message}`,
        },
      ],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal error starting Mentix MCP server:', err);
  process.exit(1);
});
