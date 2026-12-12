import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export const AI_CREDENTIAL_FIELDS = {
  gemini: { legacy: 'geminiApiKey', encrypted: 'geminiCredential' },
  openai: { legacy: 'openAiApiKey', encrypted: 'openaiCredential' },
} as const;

export type AiCredentialProvider = keyof typeof AI_CREDENTIAL_FIELDS;

const purpose = 'master-boy:ai-provider-credentials:v1';
const maxKeyBytes = 2048;

function keyBytes(): Buffer {
  // Installations with an existing payment key need no new secret to upgrade.
  // The derived key is never used for payments or for any other data type.
  const encoded = process.env.AI_CREDENTIAL_ENCRYPTION_KEY ?? process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY;
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new Error('AI credentials require a 32-byte base64 AI or payment encryption key.');
  }
  const raw = Buffer.from(encoded, 'base64');
  if (raw.length !== 32 || raw.toString('base64') !== encoded) {
    throw new Error('AI credentials require a 32-byte base64 AI or payment encryption key.');
  }
  return Buffer.from(hkdfSync('sha256', raw, Buffer.alloc(0), purpose, 32));
}

const associatedData = (provider: AiCredentialProvider) => Buffer.from(purpose + ':' + provider);

export function sealAiCredential(provider: AiCredentialProvider, credential: string): string {
  const plaintext = Buffer.from(credential, 'utf8');
  if (!plaintext.length || plaintext.length > maxKeyBytes) throw new Error('Invalid AI credential length.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(), iv);
  cipher.setAAD(associatedData(provider));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function openAiCredential(provider: AiCredentialProvider, envelope: unknown): string {
  if (typeof envelope !== 'string' || envelope.length > 3000) throw new Error('Invalid AI credential envelope.');
  const parts = envelope.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Invalid AI credential envelope.');
  const [iv, tag, encrypted] = parts.slice(1).map((part) => {
    const bytes = Buffer.from(part, 'base64url');
    if (!bytes.length || bytes.toString('base64url') !== part) throw new Error('Invalid AI credential envelope.');
    return bytes;
  });
  if (iv.length !== 12 || tag.length !== 16 || encrypted.length > maxKeyBytes) throw new Error('Invalid AI credential envelope.');
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(), iv);
  decipher.setAAD(associatedData(provider));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('AI credential authentication failed; check the configured encryption key.');
  }
}

export function upgradeAiCredentialRow(value: Record<string, unknown>) {
  const next = { ...value };
  const keys: Record<AiCredentialProvider, string | null> = { gemini: null, openai: null };
  let migrated = false;
  for (const provider of ['gemini', 'openai'] as const) {
    const { legacy, encrypted } = AI_CREDENTIAL_FIELDS[provider];
    if (Object.hasOwn(next, encrypted)) {
      keys[provider] = openAiCredential(provider, next[encrypted]);
    } else if (typeof next[legacy] === 'string' && next[legacy]) {
      const key = next[legacy] as string;
      next[encrypted] = sealAiCredential(provider, key);
      keys[provider] = key;
    }
    if (Object.hasOwn(next, legacy)) {
      delete next[legacy];
      migrated = true;
    }
  }
  return { next, keys, migrated };
}
