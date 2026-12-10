import type { CubbyProfile, Equipped } from "../lib/api";
import { useProfile } from "../store/profileStore";
import { Framed } from "./Cosmetic";
import { SkinHead } from "./SkinHead";

/** Cubby'nin hazır kafaları (özgün çizim, 64×64 skin düzeninde): `preset:0` … `preset:7`. */
const PRESETS = Object.entries(
  import.meta.glob<string>("../assets/heads/preset-*.png", { eager: true, import: "default" }),
)
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, url]) => url);

export const PRESET_COUNT = PRESETS.length;

export const presetUrl = (n: number) => PRESETS[n] ?? PRESETS[0];

/** Avatarın skin adresi: hazır kafa yerelden, yüklenen skin Cubby sunucusundan. */
export function avatarUrl(avatar: string, id: string | null, version: number, web: string | null): string | null {
  const m = /^preset:(\d)$/.exec(avatar);
  if (m) return presetUrl(Number(m[1]));
  if (avatar === "skin" && id && web) return `${web}/avatar/${id}/${version}`;
  return presetUrl(0);
}

/** Hesabın avatarı (giyilen çerçeveyle); `profile` yoksa boş kafa. `frame` verilirse o gösterilir (önizleme). */
export function Avatar({ profile, size = 32, frame }: { profile: CubbyProfile | null; size?: number; frame?: string | null }) {
  const web = useProfile((s) => s.state?.web ?? null);
  const url = profile ? avatarUrl(profile.avatar, profile.id, profile.avatarVersion, web) : null;
  return (
    <Framed frame={frame === undefined ? profile?.equipped?.frame : (frame ?? undefined)} size={size}>
      <SkinHead url={url} size={size} />
    </Framed>
  );
}

/** Arkadaş listesindeki avatar: sunucunun bağıl adresi (`/heads/preset-2.png`, `/avatar/<id>/<v>`). */
export function personAvatarUrl(avatar: string, web: string | null): string {
  const m = /\/heads\/preset-(\d+)\.png$/.exec(avatar);
  if (m) return presetUrl(Number(m[1]));
  if (/^https?:\/\//.test(avatar)) return avatar;
  if (avatar.startsWith("/") && web) return `${web}${avatar}`;
  return presetUrl(0);
}

/** Bir arkadaşın (ya da isteğin) avatarı, giydiği çerçeveyle. */
export function PersonAvatar({ avatar, size = 32, equipped }: { avatar: string; size?: number; equipped?: Equipped }) {
  const web = useProfile((s) => s.state?.web ?? null);
  return (
    <Framed frame={equipped?.frame} size={size}>
      <SkinHead url={personAvatarUrl(avatar, web)} size={size} />
    </Framed>
  );
}
