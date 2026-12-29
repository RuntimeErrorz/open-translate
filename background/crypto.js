/**
 * Client-side zero-trust encryption for sensitive API keys in exported configs.
 * PBKDF2-HMAC-SHA256 (600,000 iterations) + AES-256-GCM (16B salt, 12B IV, 16-char AAD).
 */

const PREFIX = "bf_aes_";
const PBKDF2_ITERATIONS = 600_000;

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomAad() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function deriveAesKey(password, salt) {
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptSecret(plaintext, password) {
  if (!plaintext) return plaintext;
  if (plaintext.startsWith(PREFIX)) return plaintext;
  if (typeof password !== "string" || !password) {
    throw new Error("加密口令不能为空");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aadStr = randomAad();
  const key = await deriveAesKey(password, salt);

  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode(aadStr),
      tagLength: 128,
    },
    key,
    new TextEncoder().encode(plaintext)
  );

  const cipher = new Uint8Array(cipherBuf);
  const packed = new Uint8Array(1 + salt.length + iv.length + cipher.length);
  packed[0] = 1; // format version
  packed.set(salt, 1);
  packed.set(iv, 1 + salt.length);
  packed.set(cipher, 1 + salt.length + iv.length);

  return `${PREFIX}${aadStr}${toBase64(packed)}`;
}

export async function decryptSecret(encoded, password) {
  if (!encoded || !encoded.startsWith(PREFIX)) return encoded;
  if (typeof password !== "string" || !password) {
    throw new Error("解密失败：请先输入加密口令");
  }
  const rest = encoded.slice(PREFIX.length);
  const aadStr = rest.slice(0, 16);
  let packed;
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
  const key = await deriveAesKey(password, salt);

  try {
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(aadStr),
        tagLength: 128,
      },
      key,
      cipher
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("解密失败：口令错误或备份密文已损坏");
  }
}

export const PROVIDER_SECRET_FIELDS = Object.freeze([
  "apiKey",
  "secretKey",
  "accessKeySecret",
  "clientSecret",
  "token",
  "headersJson",
]);

const DEFAULT_LOCAL_PLACEHOLDER_KEYS = Object.freeze({
  ollama: "ollama",
  lmstudio: "lm-studio",
});

function isNonDefaultSecret(field, val, providerId = "") {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (field === "headersJson" && trimmed === "{}") return false;
  if (field === "apiKey" && DEFAULT_LOCAL_PLACEHOLDER_KEYS[providerId] === trimmed) return false;
  return true;
}

export function hasEncryptedSecrets(config) {
  for (const provider of Object.values(config?.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      if (typeof provider[field] === "string" && provider[field].startsWith(PREFIX)) {
        return true;
      }
    }
  }
  return false;
}

export async function encryptConfigSecrets(config, password) {
  const clone = structuredClone(config);
  for (const [providerId, provider] of Object.entries(clone.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      if (isNonDefaultSecret(field, provider[field], providerId)) {
        provider[field] = await encryptSecret(provider[field], password);
      }
    }
  }
  return clone;
}

export async function decryptConfigSecrets(config, password) {
  const clone = structuredClone(config);
  for (const provider of Object.values(clone.providers || {})) {
    if (!provider || typeof provider !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      if (typeof provider[field] === "string" && provider[field].startsWith(PREFIX)) {
        provider[field] = await decryptSecret(provider[field], password);
      }
    }
  }
  return clone;
}
