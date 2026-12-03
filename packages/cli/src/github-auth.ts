// packages/cli/src/github-auth.ts
//
// Implements the docs/architecture.md identity model: the SENDER
// authenticates via GitHub OAuth (Device Flow); the RECEIVER does not need
// any of this to view an invite. `--dev` mode exists so the whole flow can
// be exercised locally without a GitHub account.
import Conf from 'conf';

const config = new Conf({ projectName: 'mentix' });

export interface StoredCredentials {
  user_id: string;
  username: string;
  /** Only present in real OAuth mode. */
  access_token?: string;
  public_key: string;
  secret_key: string;
  dev_mode: boolean;
}

const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token';

// Public client ID of the project's GitHub OAuth App. Device Flow needs no
// client secret, so shipping the ID is safe (the GitHub CLI does the same).
// Set MENTIX_GITHUB_CLIENT_ID to use your own OAuth App instead.
const DEFAULT_GITHUB_CLIENT_ID = 'Ov23lim6UdztGFBqp69D';

/** Real GitHub OAuth Device Flow login. */
export async function loginWithGitHub(): Promise<StoredCredentials> {
  const clientId = process.env.MENTIX_GITHUB_CLIENT_ID ?? DEFAULT_GITHUB_CLIENT_ID;

  const deviceRes = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, scope: 'read:user read:org' }),
  });
  const device = (await deviceRes.json()) as {
    device_code: string;
    user_code: string;
    verification_uri: string;
    expires_in: number;
    interval: number;
  };

  console.log(`\nOpen ${device.verification_uri} and enter code: ${device.user_code}\n`);
  console.log('Waiting for authorization...');

  const deadline = Date.now() + device.expires_in * 1000;
  let intervalMs = Math.max(device.interval, 5) * 1000;

  while (Date.now() < deadline) {
    await sleep(intervalMs);
    const tokenRes = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        device_code: device.device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
    const token = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };

    if (token.access_token) {
      const user = await fetchGitHubUser(token.access_token);
      const { generateKeyPair } = await import('@mentix/common');
      const keyPair = generateKeyPair();
      const creds: StoredCredentials = {
        user_id: `github|${user.id}`,
        username: user.login,
        access_token: token.access_token,
        public_key: keyPair.publicKey,
        secret_key: keyPair.secretKey,
        dev_mode: false,
      };
      config.set('credentials', creds);
      return creds;
    }

    if (token.error === 'authorization_pending') {
      continue;
    }
    if (token.error === 'slow_down') {
      intervalMs += 5000;
      continue;
    }
    throw new Error(`GitHub device flow failed: ${token.error ?? 'unknown error'}`);
  }

  throw new Error('GitHub device flow timed out. Please run `mentix login` again.');
}

async function fetchGitHubUser(accessToken: string): Promise<{ id: number; login: string }> {
  const res = await fetch('https://api.github.com/user', {
    headers: { authorization: `Bearer ${accessToken}`, accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch GitHub user profile: ${res.status}`);
  }
  return res.json() as Promise<{ id: number; login: string }>;
}

/** Local-only identity for development and testing, without GitHub. */
export async function loginDevMode(
  username = `dev-${Math.random().toString(36).slice(2, 8)}`
): Promise<StoredCredentials> {
  const { generateKeyPair } = await import('@mentix/common');
  const keyPair = generateKeyPair();
  const creds: StoredCredentials = {
    user_id: `dev|${username}`,
    username,
    public_key: keyPair.publicKey,
    secret_key: keyPair.secretKey,
    dev_mode: true,
  };
  config.set('credentials', creds);
  return creds;
}

export function getStoredCredentials(): StoredCredentials | undefined {
  return config.get('credentials') as StoredCredentials | undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
