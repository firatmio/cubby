/**
 * Profil sayfasının bakandan bağımsız verisi, kısa süre Redis'te. Aynı profili art arda yenilemek
 * veritabanına gitmez ve sınır sayacını artırmaz; sınır yalnız önbellek kaçınca sayılır.
 */
import type { Kv } from "./account-api.js";
import { accountByHandle, type Account } from "./accounts.js";
import type { Db } from "./db.js";
import { emblemState } from "./emblems-api.js";
import type { EmblemState } from "./emblems.js";
import { profileFriends } from "./friends.js";
import type { InvitePreview } from "./preview.js";
import { loadPreview } from "./preview.js";
import { listedCodes } from "./profile.js";

/** Başkalarının gördüğü profil en çok bu kadar eski olur (sn). */
export const PROFILE_TTL = 20;

export const profileKey = (handle: string) => `pview:${handle}`;

export type ProfileData =
  | { kind: "missing" }
  | { kind: "moved"; to: string }
  | { kind: "private"; account: Account; emblems: EmblemState }
  | { kind: "public"; account: Account; worlds: { code: string; preview: InvitePreview }[]; friendCount: number; emblems: EmblemState };

export interface ProfileDeps {
  db: Db;
  kv: Kv;
  /** Önbellek kaçınca sorulur; `false` dönerse veri okunmaz. */
  allow: () => Promise<boolean>;
}

/**
 * Profil verisi: önbellekten, yoksa okunup yazılır. `own` sahibin kendi bakışı: önbellek atlanır,
 * gizli profil de tam okunur ve önbelleğe yazılmaz (başkasına gizli veri gitmesin).
 */
export async function loadProfile(deps: ProfileDeps, handle: string, own = false): Promise<ProfileData | "limited"> {
  if (own) return readProfile(deps, handle, true);
  const hit = await deps.kv.get<ProfileData>(profileKey(handle)).catch(() => null);
  if (hit) return hit;
  if (!(await deps.allow())) return "limited";
  const data = await readProfile(deps, handle, false);
  await deps.kv.set(profileKey(handle), data, { ex: PROFILE_TTL }).catch(() => {});
  return data;
}

async function readProfile({ db: d, kv }: ProfileDeps, handle: string, own: boolean): Promise<ProfileData> {
  const r = await accountByHandle(d, handle);
  if (!r) return { kind: "missing" };
  if ("moved" in r) return { kind: "moved", to: r.moved };
  const a = r.account;
  if (!a.profilePublic && !own) return { kind: "private", account: a, emblems: await emblemState(d, a.id) };
  const codes = await listedCodes(kv, a.id);
  const [previews, fr, emblems] = await Promise.all([
    Promise.all(codes.map((code) => loadPreview(code, { kv, db: d }))),
    profileFriends(d, a.id, null),
    emblemState(d, a.id),
  ]);
  const worlds = codes.flatMap((code, i) => (previews[i] ? [{ code, preview: previews[i] }] : []));
  return { kind: "public", account: a, worlds, friendCount: fr.count, emblems };
}

/** Profil değişti: önbellekteki kopyaları (eski ve yeni ad) siler. */
export async function forgetProfile(kv: Kv, ...handles: (string | null | undefined)[]): Promise<void> {
  await Promise.all([...new Set(handles.filter((h): h is string => !!h))].map((h) => kv.del(profileKey(h)).catch(() => {})));
}
