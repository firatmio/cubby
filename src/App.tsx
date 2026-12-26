import { Suspense, useEffect } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { api, mediaUrl } from "./lib/api";
import { useLang, useT } from "./i18n";
import { bindBackendEvents } from "./lib/events";
import { KIND_COLORS, accentOf } from "./lib/format";
import { useMotionRules } from "./lib/motion";
import { part, preloadParts } from "./lib/part";
import { settingFrom, useMotion, useMotionLevel } from "./lib/perf";
import { CoverSheet } from "./screens/cover/CoverSheet";
import { PlayersSheet } from "./screens/players/PlayersSheet";
import { HomeScreen } from "./screens/home/HomeScreen";
import { ConnectionSheet } from "./screens/connection/ConnectionSheet";
import { AchievementToast } from "./shell/AchievementToast";
import { FriendsToast } from "./shell/FriendsToast";
import { DoctorToast } from "./shell/DoctorToast";
import { JoinDialog } from "./screens/join/JoinDialog";
import { UpdateDialog, UpdatedToast } from "./shell/Update";
import { WorldSettingsSheet } from "./screens/world/WorldSettingsSheet";
import { AccountCelebration } from "./shell/AccountCelebration";
import { Backdrops } from "./shell/Backdrops";
import { ReportsPrompt } from "./shell/ReportsPrompt";
import { Pages } from "./shell/Pages";
import { Sidebar } from "./shell/Sidebar";
import { TitleBar } from "./shell/TitleBar";
import { Tour } from "./shell/Tour";
import { Welcome } from "./shell/Welcome";
import { hideSplash } from "./shell/splash";
import { loadCatalog } from "./store/catalogStore";
import { bootProfile } from "./store/profileStore";
import { useAppStore, useSelected, useSelectedJoined } from "./store/appStore";
import { ContextMenuHost } from "./ui/ContextMenu";
import { Dialog } from "./ui/Dialog";
import { Progress } from "./ui/Progress";
import { TipHost } from "./ui/Tip";
import { ToastHost } from "./ui/Toast";
import styles from "./App.module.css";

// Açılışta gerekmeyen ekranlar ayrı parçalarda: açılıştan sonra boş zamanda yerel dosyadan gelirler.
const DiscoverPage = part(() => import("./screens/discover/DiscoverPage").then((m) => m.DiscoverPage));
const FriendsPage = part(() => import("./screens/friends/FriendsPage").then((m) => m.FriendsPage));
const AchievementsPage = part(() => import("./screens/achievements/AchievementsPage").then((m) => m.AchievementsPage));
const StorePage = part(() => import("./screens/store/StorePage").then((m) => m.StorePage));
const SettingsPage = part(() => import("./screens/settings/SettingsPage").then((m) => m.SettingsPage));
const ProfilePage = part(() => import("./screens/profile/ProfilePage").then((m) => m.ProfilePage));
const SetupFlow = part(() => import("./screens/setup/SetupFlow").then((m) => m.SetupFlow));

/** Açılış ekranı kalktıktan sonra (ms): önden yükleme onun karelerini yemesin. */
const PRELOAD_AFTER = 1500;

export default function App() {
  const view = useAppStore((s) => s.view);
  const setupColor = useAppStore((s) => s.setupColor);
  const shuttingDown = useAppStore((s) => s.shuttingDown);
  const page = useAppStore((s) => s.page);
  // Kök dile abone: dil değişince bütün ağaç yeniden çizilir (getT() kullanan yerler de güncellenir).
  const t = useT();
  const selected = useSelected();
  const joined = useSelectedJoined();
  const motionLevel = useMotionLevel();
  const m = useMotionRules();

  useEffect(() => {
    let cancelled = false;
    let unbind: (() => void) | undefined;
    bindBackendEvents().then((un) => {
      if (cancelled) un();
      else unbind = un;
    });
    const st = useAppStore.getState();
    st.loadInstances().catch(console.error).finally(hideSplash);
    api.updateStatus().then(st.setUpdate).catch(console.error);
    st.loadJoined().catch(console.error);
    bootProfile().catch(console.error);
    loadCatalog().catch(console.error);
    // Etkin dil Rust'ta (ayar ya da bilgisayarın dili).
    api
      .getSettings()
      .then((v) => {
        useLang.getState().setLang(v.language);
        useMotion.getState().setSetting(settingFrom(v.settings.animations));
      })
      .catch(console.error);
    // Uygulama bir davet linkiyle açıldıysa.
    api
      .takePendingInvite()
      .then((code) => code && useAppStore.getState().openJoin(code))
      .catch(console.error);
    const preload = setTimeout(preloadParts, PRELOAD_AFTER);
    return () => {
      clearTimeout(preload);
      cancelled = true;
      unbind?.();
    };
  }, []);

  const inSetup = view === "setup";
  const accent = inSetup
    ? setupColor
    : joined
      ? (joined.world.cover?.color ?? KIND_COLORS[joined.world.loader])
      : accentOf(selected);
  // Arkadaşın dünyasında host'un kapağı (Cubby onu host'tan alır).
  const image = inSetup
    ? null
    : selected?.cover
      ? mediaUrl(`cover/${selected.id}`, selected.cover.version)
      : joined?.world.cover
        ? mediaUrl(`joinedcover/${joined.world.id}`, joined.world.cover.version)
        : null;

  // Vurgu rengi hemen değişir; onu gösteren işaretler kendi geçişini yapar (`--t-accent`).
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
  }, [accent]);

  return (
    // Animasyonlar kapalıysa (Windows ayarı) Motion transform'ları kendisi kapatır, yalnız belirme kalır.
    <MotionConfig reducedMotion={motionLevel === "off" ? "always" : "never"}>
      <ContextMenuHost />
      <TipHost />
      <div className={styles.app}>
        <Backdrops image={image} color={accent} cover={inSetup || page === "play"} />
        <AnimatePresence initial={false}>{!inSetup && <Sidebar key="sidebar" />}</AnimatePresence>
        <TitleBar />
        <AnimatePresence>
          <motion.main
            key={view}
            className={styles.main}
            data-sidebar={!inSetup || undefined}
            variants={m.screen}
            initial="hidden"
            animate="show"
            exit="exit"
          >
            {inSetup ? (
              <Suspense fallback={null}>
                <SetupFlow />
              </Suspense>
            ) : (
              <Pages
                play={<HomeScreen />}
                discover={<DiscoverPage />}
                friends={<FriendsPage />}
                achievements={<AchievementsPage />}
                store={<StorePage />}
                settings={<SettingsPage />}
                profile={<ProfilePage />}
              />
            )}
          </motion.main>
        </AnimatePresence>

        <ToastHost />
        <PlayersSheet />
        <WorldSettingsSheet />
        <ConnectionSheet />
        <CoverSheet />
        <JoinDialog />
        <UpdateDialog />
        {/* Aynı anda birkaçı açıksa: üstteki gidince alttaki yerine kayar. */}
        <LayoutGroup>
          <UpdatedToast />
          <FriendsToast />
          <DoctorToast />
          <AchievementToast />
        </LayoutGroup>
        <AccountCelebration />
        <Welcome />
        <Tour />
        <ReportsPrompt />

        <AnimatePresence>
          {shuttingDown && (
            <Dialog title={t.app.shuttingDownTitle}>
              <p>{t.app.shuttingDown}</p>
              <Progress value={null} />
            </Dialog>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
