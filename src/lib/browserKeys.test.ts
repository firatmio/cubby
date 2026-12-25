import { expect, test } from "bun:test";
import { placeMenu } from "../ui/menuStore";
import { isBrowserKey } from "./browserKeys";

const key = (k: string, mods = "") => ({
  key: k,
  ctrlKey: mods.includes("c"),
  altKey: mods.includes("a"),
  shiftKey: mods.includes("s"),
  metaKey: false,
});

test("tarayıcı kısayolları kapanır", () => {
  for (const [k, m] of [["r", "c"], ["R", "cs"], ["p", "c"], ["f", "c"], ["s", "c"], ["u", "c"], ["+", "c"], ["0", "c"], ["F5", ""], ["F7", ""], ["ArrowLeft", "a"], ["BrowserBack", ""]])
    expect(isBrowserKey(key(k, m), true)).toBe(true);
});

test("yazı düzenleme ve uygulamanın kendi kısayolları kalır", () => {
  for (const [k, m] of [["c", "c"], ["v", "c"], ["x", "c"], ["a", "c"], ["z", "c"], ["y", "c"], ["b", "c"], ["1", "c"], ["v", "cs"], ["ArrowLeft", "c"], ["Backspace", "c"], ["r", ""], ["F4", "a"], ["ArrowLeft", ""]])
    expect(isBrowserKey(key(k, m), false)).toBe(false);
});

test("AltGr ile yazılan karakterlere dokunulmaz", () => {
  for (const k of ["@", "€", "#", "e", "t"]) expect(isBrowserKey(key(k, "ca"), false)).toBe(false);
});

test("geliştirici araçları yalnız geliştirirken", () => {
  expect(isBrowserKey(key("F12"), true)).toBe(false);
  expect(isBrowserKey(key("F12"), false)).toBe(true);
  expect(isBrowserKey(key("I", "cs"), true)).toBe(false);
  expect(isBrowserKey(key("I", "cs"), false)).toBe(true);
});

test("menü pencerenin içinde kalır", () => {
  const size = { w: 216, h: 390 };
  const view = { w: 1200, h: 720 };
  expect(placeMenu({ x: 100, y: 100 }, size, view)).toEqual({ left: 103, top: 100 });
  expect(placeMenu({ x: 100, y: 409 }, size, view)).toEqual({ left: 103, top: 322 });
  expect(placeMenu({ x: 1100, y: 100 }, size, view)).toEqual({ left: 881, top: 100 });
  expect(placeMenu({ x: 2, y: 2 }, size, { w: 200, h: 200 })).toEqual({ left: 8, top: 8 });
});
