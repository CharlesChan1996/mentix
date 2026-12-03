// packages/cli/src/config-store.ts
//
// The one place the CLI keeps state: the identity and the user's settings.
// MENTIX_HOME stores it in another folder. Useful for a throwaway test
// identity that should not replace your real GitHub login.
import Conf from 'conf';

export const config = new Conf({
  projectName: 'mentix',
  ...(process.env.MENTIX_HOME ? { cwd: process.env.MENTIX_HOME } : {}),
});
