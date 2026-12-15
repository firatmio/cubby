/**
 * "İnternete aç" denemesi: uygulama `GET /api/page?probe=<port>` ister; site, isteği yapanın kendi
 * IP'sine o porttan bağlanır ve Minecraft'ın durum el sıkışmasını dener. Hedef IP istekten alınır,
 * parametreyle verilemez: başkasının adresi buradan taranamaz.
 */

import { connect } from "node:net";

/** Minecraft VarInt. */
export function varint(n: number): number[] {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return out;
}

/** El sıkışma (durum isteği) + durum sorgusu paketleri. */
export function statusRequest(host: string, port: number): Uint8Array {
  const hostBytes = [...new TextEncoder().encode(host)];
  const body = [
    ...varint(0x00), // paket: handshake
    ...varint(767), // protokol (durum sorgusunda önemsiz)
    ...varint(hostBytes.length),
    ...hostBytes,
    (port >> 8) & 0xff,
    port & 0xff,
    ...varint(1), // sonraki durum: status
  ];
  return new Uint8Array([...varint(body.length), ...body, 0x01, 0x00]);
}

/** Geçerli port mu (1024–65535; sistem portları denenmez). */
export function parsePort(v: string | null): number | null {
  if (!v || !/^\d{4,5}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1024 && n <= 65535 ? n : null;
}

/** IPv4 mü (site yalnız IPv4'e bağlanır; modemin dış adresi IPv4). */
export function isIpv4(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  return !!m && m.slice(1).every((x) => Number(x) <= 255);
}

/** Sunucu yanıt verdi mi (herhangi bir bayt). */
export function probe(ip: string, port: number, timeoutMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = connect({ host: ip, port });
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once("error", () => finish(false));
    sock.once("connect", () => sock.write(statusRequest(ip, port)));
    sock.once("data", () => finish(true));
    sock.once("close", () => finish(false));
  });
}
