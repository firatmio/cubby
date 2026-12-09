import { useCallback, useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft } from "lucide-react";
import type { Instance } from "../../lib/api";
import { useT } from "../../i18n";
import { spring } from "../../lib/motion";
import { useAppStore, type SheetName, type WorldTab } from "../../store/appStore";
import { useScrollFade } from "../../ui/useScrollFade";
import { Hero } from "../home/Hero";
import { useWorldSlot } from "./WorldSection";
import styles from "./WorldPage.module.css";

/** Sayfanın bölümleri: Dünya ayarlarının sekmeleri ve eski panellerin üçü. */
type Section = WorldTab | Exclude<SheetName, "world">;

/**
 * Dünyanın kendi sayfası (Oyna'nın içinde): üstte kapaktan ince bant ve dünyanın adı, solda
 * gruplu bölüm menüsü, sağda seçili bölüm. Ayarlar sayfasıyla aynı düzen; karartma ya da yüzen
 * pencere yok. Esc ya da "‹ Oyna" Oyna ekranına döner.
 */
export function WorldPage({ instance }: { instance: Instance }) {
  const tt = useT();
  const t = tt.worldPage;
  const sheet = useAppStore((s) => s.sheet);
  const worldTab = useAppStore((s) => s.worldTab);
  const openSheet = useAppStore((s) => s.openSheet);
  const openWorld = useAppStore((s) => s.openWorld);
  const setSlot = useWorldSlot((s) => s.setEl);
  const fade = useScrollFade<HTMLDivElement>();
  const slotRef = useCallback(
    (el: HTMLDivElement | null) => {
      fade(el);
      setSlot(el);
    },
    [fade, setSlot],
  );
  const active: Section = sheet === "world" ? worldTab : (sheet as Section);

  const label: Record<Section, string> = {
    general: tt.world.tabGeneral,
    performance: tt.perf.title,
    access: tt.world.tabAccess,
    players: tt.players.title,
    connection: tt.home.inviteShort,
    cover: tt.cover.title,
    properties: tt.advanced.tabProperties,
    java: "Java",
    console: tt.advanced.tabConsole,
    files: tt.advanced.tabFiles,
  };
  const groups: [string, Section[]][] = [
    [t.groupWorld, ["general", "performance", "access", "cover"]],
    [t.groupFriends, ["players", "connection"]],
    [t.groupAdvanced, ["properties", "java", "console", "files"]],
  ];
  const go = (s: Section) =>
    s === "players" || s === "connection" || s === "cover" ? openSheet(s) : openWorld(s);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Sayfanın içindeki bir onay penceresi açıksa Esc önce onu ilgilendirir.
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      openSheet(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSheet]);

  return (
    <div className={styles.page}>
      {/* Açılışta bant ve koyu zemin birlikte, yerinde belirir (aralarında kapak görünmesin); yalnız
          menü ve içerik aşağıdan kayarak gelir. Kapanışta tersi (Oyna geri gelir). */}
      <motion.header
        className={styles.band}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
      >
        <button type="button" className={styles.back} onClick={() => openSheet(null)}>
          <ChevronLeft size={16} aria-hidden />
          {tt.pages.play}
        </button>
        <Hero instance={instance} compact />
      </motion.header>

      <motion.div
        className={styles.body}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
      >
        <motion.div
          className={styles.inner}
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24, transition: { duration: 0.16 } }}
          transition={spring}
        >
          <nav className={styles.menu} aria-label={t.menu}>
            {groups.map(([name, items]) => (
              <div key={name} className={styles.group}>
                <p className={styles.groupName}>{name}</p>
                {items.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={styles.item}
                    aria-current={s === active ? "page" : undefined}
                    onClick={() => go(s)}
                  >
                    {label[s]}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className={styles.main}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={active}
                className={styles.head}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <h2>{label[active]}</h2>
                <p>{t.lede[active]}</p>
              </motion.div>
            </AnimatePresence>
            {/* Bölümler (Oyuncular, Dünya ayarları…) kendi bileşenlerinden buraya çizilir. */}
            <div ref={slotRef} className={styles.slot} />
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}
