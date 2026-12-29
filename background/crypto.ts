/**
 * Client-side zero-trust encryption for sensitive API keys in exported configs.
 * - v1 (`bf_aes_`): Legacy per-field PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM (read-compatible).
 * - v2 (`bf_aes_v2_`): Single PBKDF2-HMAC-SHA256 (600,000 iterations) master key per export +
 *   HKDF-SHA256 per-field subkeys + AES-256-GCM with AAD bound to `bf-v2:${providerId}:${field}`.
 */

import type { OpenTranslateConfig, ProviderConfig } from "../shared/types.ts";

const PREFIX_V1 = "bf_aes_";
const PREFIX_V2 = "bf_aes_v2_";
const PBKDF2_ITERATIONS = 600_000;

export type ProviderSecretField =
  | "apiKey"
  | "secretKey"
  | "accessKeySecret"
  | "clientSecret"
  | "token"
  | "headersJson";

export const PROVIDER_SECRET_FIELDS: readonly ProviderSecretField[] = Object.freeze([
  "apiKey",
  "secretKey",
  "accessKeySecret",
  "clientSecret",
  "token",
  "headersJson",
]);

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(str: string): Uint8Array<ArrayBuffer> {
  const bin = atob(str);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomAad(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function isEncryptedValue(val: unknown): val is string {
  return typeof val === "string" && (val.startsWith(PREFIX_V2) || val.startsWith(PREFIX_V1));
}

async function deriveAesKeyV1(password: string, salt: BufferSource): Promise<CryptoKey> {
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function deriveMasterHkdfKey(password: string, masterSalt: BufferSource): Promise<CryptoKey> {
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: masterSalt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMat,
    256,
  );
  return crypto.subtle.importKey("raw", bits, { name: "HKDF" }, false, ["deriveKey"]);
}

async function deriveSubKeyV2(hkdfKey: CryptoKey, masterSalt: BufferSource, aadContext: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: masterSalt,
      info: new TextEncoder().encode(`bf-v2:${aadContext}`),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptWithMasterV2(
  plaintext: string,
  hkdfKey: CryptoKey,
  masterSalt: Uint8Array<ArrayBuffer>,
  aadContext: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const subKey = await deriveSubKeyV2(hkdfKey, masterSalt, aadContext);
  const aadBytes = new TextEncoder().encode(`bf-v2:${aadContext}`);
  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: aadBytes,
      tagLength: 128,
    },
    subKey,
    new TextEncoder().encode(plaintext),
  );
  const cipher = new Uint8Array(cipherBuf);
  const packed = new Uint8Array(1 + masterSalt.length + iv.length + cipher.length);
  packed[0] = 2;
  packed.set(masterSalt, 1);
  packed.set(iv, 1 + masterSalt.length);
  packed.set(cipher, 1 + masterSalt.length + iv.length);
  return `${PREFIX_V2}${toBase64(packed)}`;
}

async function decryptV2Payload(
  encoded: string,
  password: string,
  aadContext: string,
  masterCache: Map<string, CryptoKey> | null = null,
): Promise<string> {
  let packed: Uint8Array<ArrayBuffer>;
  try {
    packed = fromBase64(encoded.slice(PREFIX_V2.length));
  } catch {
    throw new Error("解密失败：密文格式损坏");
  }
  if (packed[0] !== 2 || packed.length < 1 + 16 + 12 + 16) {
    throw new Error("Unsupported encrypted payload format");
  }
  const masterSalt = packed.slice(1, 17);
  const iv = packed.slice(17, 29);
  const cipher = packed.slice(29);
  const saltKey = toBase64(masterSalt);

  let hkdfKey = masterCache?.get(saltKey);
  if (!hkdfKey) {
    hkdfKey = await deriveMasterHkdfKey(password, masterSalt);
    masterCache?.set(saltKey, hkdfKey);
  }
  const subKey = await deriveSubKeyV2(hkdfKey, masterSalt, aadContext);
  const aadBytes = new TextEncoder().encode(`bf-v2:${aadContext}`);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aadBytes,
        tagLength: 128,
      },
      subKey,
      cipher,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("解密失败：口令错误或备份密文已损坏");
  }
}

export async function encryptSecret(
  plaintext: string,
  password: string,
  { aadContext = "" }: { aadContext?: string } = {},
): Promise<string> {
  if (!plaintext) return plaintext;
  if (isEncryptedValue(plaintext)) return plaintext;
  if (typeof password !== "string" || !password) {
    throw new Error("加密口令不能为空");
  }
  if (aadContext) {
    const masterSalt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
    const hkdfKey = await deriveMasterHkdfKey(password, masterSalt);
    return encryptWithMasterV2(plaintext, hkdfKey, masterSalt, aadContext);
  }
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const aadStr = randomAad();
  const key = await deriveAesKeyV1(password, salt);

  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode(aadStr),
      tagLength: 128,
    },
    key,
    new TextEncoder().encode(plaintext),
  );

  const cipher = new Uint8Array(cipherBuf);
  const packed = new Uint8Array(1 + salt.length + iv.length + cipher.length);
  packed[0] = 1;
  packed.set(salt, 1);
  packed.set(iv, 1 + salt.length);
  packed.set(cipher, 1 + salt.length + iv.length);

  return `${PREFIX_V1}${aadStr}${toBase64(packed)}`;
}

export async function decryptSecret(
  encoded: string,
  password: string,
  {
    aadContext = "",
    masterCache = null,
  }: { aadContext?: string; masterCache?: Map<string, CryptoKey> | null } = {},
): Promise<string> {
  if (!encoded || !isEncryptedValue(encoded)) return encoded;
  if (typeof password !== "string" || !password) {
    throw new Error("解密失败：请先输入加密口令");
  }
  if (encoded.startsWith(PREFIX_V2)) {
    return decryptV2Payload(encoded, password, aadContext, masterCache);
  }
  const rest = encoded.slice(PREFIX_V1.length);
  const aadStr = rest.slice(0, 16);
  let packed: Uint8Array<ArrayBuffer>;
  try {
    packed = fromBase64(rest.slice(16));
  } catch {
    throw new Error("解密失败：密文格式损坏");
  }
  if (packed[0] !== 1 || packed.length < 1 + 16 + 12 + 16) {
    throw new Error("Unsupported encrypted payload format");
  }
  const salt = packed.slice(1, 17);
  const iv = packed.slice(17, 29);
  const cipher = packed.slice(29);
  const key = await deriveAesKeyV1(password, salt);

  try {
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(aadStr),
        tagLength: 128,
      },
      key,
      cipher,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("解密失败：口令错误或备份密文已损坏");
  }
}

const DEFAULT_LOCAL_PLACEHOLDER_KEYS: Readonly<Record<string, string>> = Object.freeze({
  ollama: "ollama",
  lmstudio: "lm-studio",
});

function isNonDefaultSecret(field: ProviderSecretField, val: unknown, providerId = ""): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (field === "headersJson" && trimmed === "{}") return false;
  if (field === "apiKey" && DEFAULT_LOCAL_PLACEHOLDER_KEYS[providerId] === trimmed) return false;
  return true;
}

export function hasEncryptedSecrets(config: Partial<OpenTranslateConfig> | null | undefined): boolean {
  for (const provider of Object.values(config?.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      if (isEncryptedValue(provider[field])) {
        return true;
      }
    }
  }
  return false;
}

export async function encryptConfigSecrets<T extends Partial<OpenTranslateConfig>>(
  config: T,
  password: string,
): Promise<T> {
  const clone = structuredClone(config);
  const targets: Array<{ providerId: string; provider: ProviderConfig; field: ProviderSecretField; val: string }> = [];
  for (const [providerId, provider] of Object.entries(clone.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      const val = provider[field];
      if (!isEncryptedValue(val) && isNonDefaultSecret(field, val, providerId)) {
        targets.push({ providerId, provider, field, val });
      }
    }
  }
  if (!targets.length) return clone;
  if (typeof password !== "string" || !password) {
    throw new Error("加密口令不能为空");
  }
  const masterSalt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const hkdfKey = await deriveMasterHkdfKey(password, masterSalt);
  for (const t of targets) {
    t.provider[t.field] = await encryptWithMasterV2(t.val, hkdfKey, masterSalt, `${t.providerId}:${t.field}`);
  }
  return clone;
}

export async function decryptConfigSecrets<T extends Partial<OpenTranslateConfig>>(
  config: T,
  password: string,
): Promise<T> {
  const clone = structuredClone(config);
  const masterCache = new Map<string, CryptoKey>();
  for (const [providerId, provider] of Object.entries(clone.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      const val = provider[field];
      if (isEncryptedValue(val)) {
        provider[field] = await decryptSecret(val, password, {
          aadContext: `${providerId}:${field}`,
          masterCache,
        });
      }
    }
  }
  return clone;
}
