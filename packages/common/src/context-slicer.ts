// packages/common/src/context-slicer.ts
//
// See docs/architecture.md ("Context sharing"). Scoped mode is the DEFAULT, not an
// opt-in — callers that want the full history must pass { mode: 'full' }
// explicitly, and the MCP/daemon layer gates that behind a human preview
// confirmation (see packages/cli/src/daemon.ts).
import type { SessionMessage, SharePolicy } from './types.js';

const SLICE_NOTICE = '[Partial context. Older turns and the system prompt are not shown.]';

export function buildScopedContextSlice(
  fullHistory: SessionMessage[],
  policy: SharePolicy
): SessionMessage[] {
  if (policy.mode === 'full') {
    return fullHistory;
  }

  const includeSystemPrompt = policy.slice_range?.include_system_prompt ?? false;
  const systemMessages = includeSystemPrompt
    ? fullHistory.filter((msg) => msg.role === 'system')
    : [];
  const conversationMessages = fullHistory.filter((msg) => msg.role !== 'system');

  const lastN = policy.slice_range?.last_n_turns ?? 3;
  const slicedConversation = conversationMessages.slice(-Math.max(lastN * 2, 2));

  return [
    {
      id: 'slice-notice',
      role: 'system',
      content: SLICE_NOTICE,
      timestamp: Date.now(),
    },
    ...systemMessages,
    ...slicedConversation,
  ];
}

/** The default policy per docs/architecture.md — scoped, last 3 turns, no system prompt. */
export function defaultSharePolicy(): SharePolicy {
  return {
    mode: 'scoped',
    slice_range: {
      last_n_turns: 3,
      include_system_prompt: false,
    },
  };
}
