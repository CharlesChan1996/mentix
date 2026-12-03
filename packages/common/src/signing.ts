// packages/common/src/signing.ts
//
// Ed25519 signing helpers, per docs/architecture.md ("every MENTION_SEND
// message carries a signature; the relay verifies the sender's identity
// against it"). Backed by tweetnacl — no native bindings, pure JS, works the
// same across macOS/Windows/Linux without a build step.
import nacl from 'tweetnacl';
import naclUtil from 'tweetnacl-util';

const { encodeBase64, decodeBase64, decodeUTF8 } = naclUtil;

export interface KeyPair {
  publicKey: string; // base64
  secretKey: string; // base64
}

export function generateKeyPair(): KeyPair {
  const kp = nacl.sign.keyPair();
  return {
    publicKey: encodeBase64(kp.publicKey),
    secretKey: encodeBase64(kp.secretKey),
  };
}

export function signPayload(payload: unknown, secretKeyB64: string): string {
  const secretKey = decodeBase64(secretKeyB64);
  const message = decodeUTF8(JSON.stringify(payload));
  const signature = nacl.sign.detached(message, secretKey);
  return encodeBase64(signature);
}

export function verifyPayload(
  payload: unknown,
  signatureB64: string,
  publicKeyB64: string
): boolean {
  try {
    const publicKey = decodeBase64(publicKeyB64);
    const signature = decodeBase64(signatureB64);
    const message = decodeUTF8(JSON.stringify(payload));
    return nacl.sign.detached.verify(message, signature, publicKey);
  } catch {
    return false;
  }
}
