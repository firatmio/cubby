import { useEffect, useState, type RefObject } from "react";
import type { ContentKind, ModHit, ModSearch } from "../../lib/api";
import { useT } from "../../i18n";
import { categoryLabels } from "../../lib/format";
import { peek } from "../../lib/queryCache";
import { Featured } from "./Featured";
import { Shelf, type ShelfDef } from "./Shelf";
import { searchItems, searchKey, type ContentActions } from "./useBrowse";
import styles from "./Discover.module.css";

/** Türe göre raflar (Modrinth kategori anahtarları), sırayla. Popüler ve Yeni güncellenen hepsinde başta. */
const SHELVES: Record<ContentKind, string[]> = {
  mod: ["optimization", "utility", "adventure", "technology", "magic", "decoration", "storage", "food", "worldgen", "mobs", "equipment", "transportation"],
  resourcePack: ["vanilla-like", "realistic", "simplistic", "themed", "gui", "fonts", "combat", "decoration"],
  shader: ["realistic", "semi-realistic", "fantasy", "cartoon", "vanilla-like", "potato", "low"],
  dataPack: ["adventure", "worldgen", "game-mechanics", "utility", "magic", "mobs"],
  modpack: ["adventure", "technology", "magic", "quests", "challenging", "lightweight", "kitchen-sink", "multiplayer"],
};
const PLUGIN_SHELVES = ["management", "economy", "social", "minigame", "utility", "game-mechanics", "optimization"];
/** Öne çıkan bandında en fazla kaç proje. */
const FEATURED = 5;
/**
 * Öne çıkanların geldiği kategoriler: görselleri çoğunlukla gerçek oyun görüntüsü olanlar.
 * `!` ile başlayanlar dışlanır: kütüphaneler, optimizasyon, araç/dil/arayüz paketleri (galerileri ayar ekranı ya da logo).
 */
const FEATURED_CATEGORIES: Record<ContentKind, string[]> = {
  mod: ["adventure", "worldgen", "decoration", "mobs", "magic", "equipment", "transportation", "!library", "!optimization"],
  resourcePack: ["realistic", "themed", "decoration", "vanilla-like", "!utility", "!locale", "!gui"],
  shader: ["realistic", "semi-realistic", "fantasy", "cartoon", "vanilla-like"],
  dataPack: ["adventure", "worldgen", "mobs", "magic"],
  modpack: ["adventure", "magic", "technology", "quests"],
};
const PLUGIN_FEATURED = ["minigame", "game-mechanics", "social"];
const WEEK = 7 * 24 * 3_600_000;
/** 1970-01-05 bir pazartesi: haftalar pazartesi başlar. */
const MONDAY = 4 * 24 * 3_600_000;

/**
 * Görseli olanlardan `n` tanesi; seçim haftaya ve türe göre karışır: hafta içinde sabit, her hafta farklı.
 * Sıra yine indirme sırasına yakın kalsın diye önce seçilir, sonra asıl sıraya dizilir.
 */
function weeklyPick<T extends { image: string | null; author: string | null }>(
  hits: T[],
  seed: string,
  n: number,
  now = Date.now(),
): T[] {
  // Yazar başına bir proje (en çok indirileni): aynı serinin üç parçası bandı doldurmasın.
  const authors = new Set<string>();
  const pool = hits.filter((h) => {
    if (!h.image) return false;
    if (!h.author) return true;
    if (authors.has(h.author)) return false;
    authors.add(h.author);
    return true;
  });
  let s = Math.floor((now - MONDAY) / WEEK);
  for (const c of seed) s = (Math.imul(s, 31) + c.charCodeAt(0)) | 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = pool.map((_, i) => ({ i, r: rand() })).sort((a, b) => a.r - b.r);
  return order
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((o) => pool[o.i]);
}

type Props = {
  world: string;
  kind: ContentKind;
  plugin: boolean;
  scrollRoot: RefObject<HTMLElement | null>;
  selectedId: string | null;
  actions: ContentActions;
  onOpen: (hit: ModHit) => void;
  onPrefetch: (projectId: string) => void;
  onSeeAll: (def: ShelfDef) => void;
  onLoaded: (hits: ModHit[]) => void;
};

/** Vitrin: öne çıkan bandı + kategori rafları. Raflar ekrana yaklaştıkça yüklenir. */
export function Showcase({ world, kind, plugin, scrollRoot, selectedId, actions, onOpen, onPrefetch, onSeeAll, onLoaded }: Props) {
  const t = useT().discover;
  const labels = categoryLabels(kind);
  const all = useT().categories;
  const featuredCats = (plugin ? PLUGIN_FEATURED : FEATURED_CATEGORIES[kind]).join(",");
  const [featured, setFeatured] = useState<ModHit[]>(
    () => peek<ModSearch>(searchKey(world, kind, "", featuredCats, "downloads", 0))?.hits ?? [],
  );

  useEffect(() => {
    let live = true;
    searchItems(world, kind, "", featuredCats, "downloads", 0)
      .then((r) => live && setFeatured(r.hits))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [world, kind, featuredCats]);

  const defs: ShelfDef[] = [
    { key: "popular", title: t.shelfPopular, category: null, sort: "downloads" },
    { key: "updated", title: t.shelfUpdated, category: null, sort: "updated" },
    ...(plugin ? PLUGIN_SHELVES : SHELVES[kind]).map((c) => ({
      key: c,
      title: labels[c] ?? all[c] ?? c,
      category: c,
      sort: "downloads" as const,
    })),
  ];
  const installing = actions.busy?.startsWith("install:") ? actions.busy.slice("install:".length) : null;

  return (
    <div className={styles.showcase}>
      <Featured
        hits={weeklyPick(featured, `${kind}${plugin ? ":plugin" : ""}`, FEATURED)}
        plugin={plugin}
        showNeed={kind === "mod"}
        isInstalled={actions.isInstalled}
        installing={installing}
        busy={actions.busy !== null}
        onInstall={kind === "modpack" ? undefined : actions.install}
        onOpen={onOpen}
      />
      {defs.map((d) => (
        <Shelf
          key={d.key}
          world={world}
          kind={kind}
          def={d}
          plugin={plugin}
          scrollRoot={scrollRoot}
          selectedId={selectedId}
          isInstalled={actions.isInstalled}
          onOpen={onOpen}
          onPrefetch={onPrefetch}
          onSeeAll={onSeeAll}
          onLoaded={onLoaded}
        />
      ))}
    </div>
  );
}
