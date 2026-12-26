import { useCallback, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { ChevronLeft } from "lucide-react";
import type { Instance } from "../../lib/api";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import { useAppStore, type SheetName, type WorldTab } from "../../store/appStore";
import { SideMenu } from "../../ui/SideMenu";
import { Swap } from "../../ui/Swap";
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
  const m = useMotionRules();
  const sheet = useAppStore((s) => s.sheet);
  const worldTab = useAppStore((s) => s.worldTab);
  const openSheet = useAppStore((s) => s.openSheet);
  const openWorld = useAppStore((s) => s.openWorld);
  const setSlot = useWorldSlot((s) => s.setEl);
  const fade = useScrollFade<HTMLDivElement>();
  const slotRef = useCallback(
    (el: HTMLDivElement | null) => {
      const stop = fade(el);
      setSlot(el);
      return () => {
        stop?.();
        setSlot(null);
      };
    },
    [fade, setSlot],
  );
  // Kapanırken `sheet` boşalır; sönen sayfa son bölümünü göstermeyi sürdürür.
  const last = useRef<Section>("general");
  const active: Section = sheet === null ? last.current : sheet === "world" ? worldTab : sheet;
  useEffect(() => {
    last.current = active;
  }, [active]);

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
        {...m.backdrop}
      >
        <button type="button" className={styles.back} onClick={() => openSheet(null)}>
          <ChevronLeft size={16} aria-hidden />
          {tt.pages.play}
        </button>
        <Hero instance={instance} compact />
      </motion.header>

      <motion.div
        className={styles.body}
        {...m.backdrop}
      >
        <motion.div
          className={styles.inner}
          {...m.seat(1, 1.4)}
        >
          <SideMenu
            label={t.menu}
            groups={groups.map(([name, items]) => ({ name, items: items.map((id) => ({ id, label: label[id] })) }))}
            active={active}
            onChange={go}
          />
          <div className={styles.main}>
            <div className={styles.head}>
              <h2>
                <Swap id={active}>{label[active]}</Swap>
              </h2>
              <p>
                <Swap id={active} order={1}>
                  {t.lede[active]}
                </Swap>
              </p>
            </div>
            {/* Bölümler (Oyuncular, Dünya ayarları…) kendi bileşenlerinden buraya çizilir. */}
            <div ref={slotRef} className={styles.slot} />
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}
