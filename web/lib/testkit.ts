/** Testler için ortak: bellekte anahtar deposu ve gerçek Ed25519 anahtarlı cihaz. */

import type { Kv } from "./account-api.js";

export class MemKv implements Kv {
  m = new Map<string, unknown>();
  async get<T>(k: string) {
    return (this.m.get(k) as T) ?? null;
  }
  async set(k: string, v: unknown) {
    this.m.set(k, structuredClone(v));
  }
  async del(k: string) {
    this.m.delete(k);
  }
}

/** Gerçek Ed25519 anahtarıyla imzalı istek (uygulamanın yaptığı gibi). */
export async function device() {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const id = [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
  const sign = async (fields: Record<string, unknown>) => {
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const payload = JSON.stringify({ v: 1, device: id, t: Math.floor(Date.now() / 1000), nonce, ...fields });
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, new TextEncoder().encode(payload)));
    return { payload, sig: [...sig].map((b) => b.toString(16).padStart(2, "0")).join("") };
  };
  return { id, sign };
}
