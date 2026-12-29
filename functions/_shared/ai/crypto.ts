/**
 * Web Crypto AES-256-GCM helpers for encrypting API keys stored in Cloudflare KV
 * or server memory. Runs identically in Cloudflare Workers and Node.js 22.
 */

const ENCRYPTION_VERSION_PREFIX = 'v1';

// Ephemeral fallback secret used only in dev/memory when AI_KEY_ENCRYPTION_SECRET is unset
let ephemeralSecretBytes: Uint8Array<ArrayBuffer> | null = null;

function getEphemeralSecret(): Uint8Array<ArrayBuffer> {
  if (!ephemeralSecretBytes) {
    ephemeralSecretBytes = new Uint8Array(new ArrayBuffer(32));
    crypto.getRandomValues(ephemeralSecretBytes);
  }
  return ephemeralSecretBytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(rawSecret?: string | null): Promise<CryptoKey> {
  const trimmed = (rawSecret ?? '').trim();
  const material = trimmed
    ? new TextEncoder().encode(trimmed)
    : getEphemeralSecret();
  const digestInput = new Uint8Array(material);
  const hash = await crypto.subtle.digest('SHA-256', digestInput);
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptApiKey(
  plainKey: string,
  secret?: string | null
): Promise<string> {
  const key = await deriveAesKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(plainKey.trim());
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  return `${ENCRYPTION_VERSION_PREFIX}:${bytesToBase64(iv)}:${bytesToBase64(
    new Uint8Array(ciphertext)
  )}`;
}

export async function decryptApiKey(
  encryptedPayload: string,
  secret?: string | null
): Promise<string> {
  const parts = encryptedPayload.split(':');
  if (parts.length !== 3 || parts[0] !== ENCRYPTION_VERSION_PREFIX) {
    throw new Error('صيغة المفتاح المشفّر غير صالحة.');
  }
  const key = await deriveAesKey(secret);
  const iv = new Uint8Array(base64ToBytes(parts[1]));
  const ciphertext = new Uint8Array(base64ToBytes(parts[2]));
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(plaintext);
}

export function maskApiKey(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 8) {
    return `${clean.slice(0, 2)}••••`;
  }
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

export function generateKeyId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function fingerprintApiKey(rawKey: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawKey.trim());
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
