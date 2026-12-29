/**
 * Cryptographic signing primitives for Cloud MT APIs (HMAC-SHA256/SHA1, SHA-256, MD5, Base64, RFC3986 percent-encoding).
 */

const encoder = new TextEncoder();

type ByteInput = string | ArrayBuffer | Uint8Array;

function bytes(value: ByteInput): Uint8Array<ArrayBuffer> {
  if (typeof value === "string") return encoder.encode(value) as Uint8Array<ArrayBuffer>;
  return (value instanceof Uint8Array ? value : new Uint8Array(value)) as Uint8Array<ArrayBuffer>;
}

export function hex(buf: ByteInput): string {
  return Array.from(bytes(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export async function hmac(algo: string, key: ByteInput, value: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey(
    "raw",
    bytes(key),
    { name: "HMAC", hash: algo },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", imported, encoder.encode(value));
}

export async function hmacHex(algo: string, key: ByteInput, value: string): Promise<string> {
  return hex(await hmac(algo, key, value));
}

export function toBase64(buf: ArrayBuffer | Uint8Array): string {
  let binary = "";
  for (const byte of new Uint8Array(buf)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function rotateLeft(val: number, bits: number): number {
  return (val << bits) | (val >>> (32 - bits));
}

function add32(...vals: number[]): number {
  return vals.reduce((s, v) => (s + v) | 0, 0);
}

const MD5_SHIFTS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

/** Pure UTF-8 MD5 for Baidu Fanyi API signing. */
export function md5(value: string): string {
  const input = Array.from(encoder.encode(value));
  const bitLength = input.length * 8;
  input.push(0x80);
  while (input.length % 64 !== 56) input.push(0);
  for (let i = 0; i < 8; i++) input.push(i < 4 ? (bitLength >>> (i * 8)) & 0xff : 0);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < input.length; offset += 64) {
    const words = Array.from({ length: 16 }, (_, i) => {
      const s = offset + i * 4;
      return (input[s] ?? 0) | ((input[s + 1] ?? 0) << 8) | ((input[s + 2] ?? 0) << 16) | ((input[s + 3] ?? 0) << 24);
    });
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const shift = MD5_SHIFTS[(Math.floor(i / 16) * 4) + (i % 4)];
      const temp = d;
      d = c;
      c = b;
      b = add32(b, rotateLeft(add32(a, f, MD5_K[i], words[g]), shift));
      a = temp;
    }
    a0 = add32(a0, a);
    b0 = add32(b0, b);
    c0 = add32(c0, c);
    d0 = add32(d0, d);
  }
  const out = new Uint8Array(16);
  [a0, b0, c0, d0].forEach((word, idx) => {
    for (let j = 0; j < 4; j++) out[idx * 4 + j] = (word >>> (j * 8)) & 0xff;
  });
  return hex(out);
}

export function percentEncode(val: string): string {
  return encodeURIComponent(val).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
