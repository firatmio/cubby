import { describe, expect, test } from "bun:test";
import { createServer } from "node:net";
import { isIpv4, parsePort, probe, statusRequest, varint } from "./probe.js";

describe("probe", () => {
  test("varint", () => {
    expect(varint(0)).toEqual([0]);
    expect(varint(127)).toEqual([127]);
    expect(varint(128)).toEqual([0x80, 0x01]);
    expect(varint(767)).toEqual([0xff, 0x05]);
  });

  test("handshake packet frames itself", () => {
    const p = statusRequest("1.2.3.4", 25565);
    // İlk bayt gövde uzunluğu; ardından gövde ve iki baytlık durum sorgusu.
    expect(p[0]).toBe(p.length - 1 - 2);
    expect([...p.slice(-2)]).toEqual([0x01, 0x00]);
  });

  test("only real ports and IPv4", () => {
    expect(parsePort("25565")).toBe(25565);
    expect(parsePort("80")).toBeNull();
    expect(parsePort("70000")).toBeNull();
    expect(parsePort("25565; rm")).toBeNull();
    expect(parsePort(null)).toBeNull();
    expect(isIpv4("88.12.3.4")).toBe(true);
    expect(isIpv4("2a02::1")).toBe(false);
    expect(isIpv4("300.1.1.1")).toBe(false);
  });

  test("answers only when something speaks back", async () => {
    const server = createServer((s) => s.once("data", () => s.write(Buffer.from([1, 2, 3]))));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    expect(await probe("127.0.0.1", port, 2000)).toBe(true);
    server.close();
    expect(await probe("127.0.0.1", port, 1000)).toBe(false);
  });
});
