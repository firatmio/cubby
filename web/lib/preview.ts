/** Davetin sayfada görünen özeti: davet sayfası (`/join/:code`) ve sitedeki Katıl (`/api/peek`) ortak. */

import { accountById } from "./accounts.js";
import { avatarUrl } from "./avatar.js";
import { db as defaultDb, type Db } from "./db.js";
import { LOADER_LABELS } from "./invite.js";
import { statusKey, statusView, type StatusUpdate, type StatusView } from "./meta.js";
import { sharedView, type SharedState, type SharedView } from "./shared.js";
import { inviteKey, redis, sharedKey, type InviteRecord } from "./store.js";

export interface InvitePreview {
  world: string;
  /** "Fabric 0.19.5 · Minecraft 1.21.1" */
  tech: string;
  host: string | null;
  /** Kapağın adresi (göreli) ya da yok. */
  cover: string | null;
  status: StatusView | null;
  /** Ortak dünyaysa: kim açık, kimler açabilir. */
  shared: SharedView | null;
  mods: number;
  /** Davet edenin Cubby profili; yalnız profil herkese açıksa. */
  hostProfile: HostProfile | null;
  /** Bakan kişinin kendi dünyası (`viewer`). */
  mine?: true;
}

export interface HostProfile {
  handle: string;
  name: string;
  /** Avatarın adresi (göreli). */
  avatar: string;
}

interface Getter {
  get<T>(key: string): Promise<T | null>;
}

export function techOf(record: InviteRecord): string {
  const loader = LOADER_LABELS[record.loader] ?? record.loader;
  return record.loader === "vanilla"
    ? `Minecraft ${record.mc}`
    : `${loader}${record.loaderVersion ? ` ${record.loaderVersion}` : ""} · Minecraft ${record.mc}`;
}

/**
 * Kod geçerli biçimde olmalı (`normalizeCode`); davet yoksa null. `profile: false`: davet edenin profiline
 * bakılmaz, hesap veritabanı beklenmez (Discord botu).
 */
export async function loadPreview(
  code: string,
  deps: { kv?: Getter; db?: Db; profile?: boolean; viewer?: { id: string } | null } = {},
): Promise<InvitePreview | null> {
  const kv = deps.kv ?? redis();
  const [record, status, shared] = await Promise.all([
    kv.get<InviteRecord>(inviteKey(code)),
    kv.get<StatusUpdate>(statusKey(code)),
    kv.get<SharedState>(sharedKey(code)),
  ]);
  if (!record) return null;
  const owner = record.account && deps.profile !== false ? await accountById(deps.db ?? defaultDb(), record.account).catch(() => null) : null;
  const mine = !!record.account && record.account === deps.viewer?.id;
  // Gizli profil yalnız sahibinin kendisine görünür.
  const hostProfile = owner && (owner.profilePublic || mine)
    ? { handle: owner.handle, name: owner.displayName, avatar: avatarUrl(owner) }
    : null;
  return {
    world: record.name,
    tech: techOf(record),
    host: record.host ?? null,
    cover: record.coverVersion ? `/api/cover?code=${code}&v=${record.coverVersion}` : null,
    status: statusView(status),
    shared: sharedView(shared, record.host ?? null, Math.floor(Date.now() / 1000)),
    mods: record.mods ?? 0,
    hostProfile,
    ...(mine && { mine }),
  };
}
