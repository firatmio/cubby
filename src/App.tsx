import { Suspense, lazy, useEffect, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, mediaUrl } from "./lib/api";
import { useLang, useT } from "./i18n";
import { bindBackendEvents } from "./lib/events";
import { KIND_COLORS, accentOf } from "./lib/format";
import { useMotionRules } from "./lib/motion";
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
import styles from "./App.module.css";

// Açılışta gerekmeyen ekranlar ayrı parçalarda: ilk açıldıklarında yerel dosyadan yüklenir.
const DiscoverPage = lazy(() => import("./screens/discover/DiscoverPage").then((m) => ({ default: m.DiscoverPage })));
const FriendsPage = lazy(() => import("./screens/friends/FriendsPage").then((m) => ({ default: m.FriendsPage })));
const AchievementsPage = lazy(() =>
  import("./screens/achievements/AchievementsPage").then((m) => ({ default: m.AchievementsPage })),
);
const StorePage = lazy(() => import("./screens/store/StorePage").then((m) => ({ default: m.StorePage })));
const SettingsPage = lazy(() => import("./screens/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import("./screens/profile/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const SetupFlow = lazy(() => import("./screens/setup/SetupFlow").then((m) => ({ default: m.SetupFlow })));

const Later = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>;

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
    return () => {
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

  // Vurgu rengi (@property ile kayıtlı) dünya değişince yumuşakça geçer.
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
        {!inSetup && <Sidebar />}
        <TitleBar />
        <AnimatePresence mode="wait">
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
              <Later>
                <SetupFlow />
              </Later>
            ) : (
              <Pages
                play={<HomeScreen />}
                discover={
                  <Later>
                    <DiscoverPage />
                  </Later>
                }
                friends={
                  <Later>
                    <FriendsPage />
                  </Later>
                }
                achievements={
                  <Later>
                    <AchievementsPage />
                  </Later>
                }
                store={
                  <Later>
                    <StorePage />
                  </Later>
                }
                settings={
                  <Later>
                    <SettingsPage />
                  </Later>
                }
                profile={
                  <Later>
                    <ProfilePage />
                  </Later>
                }
              />
            )}
          </motion.main>
        </AnimatePresence>

        <PlayersSheet />
        <WorldSettingsSheet />
        <ConnectionSheet />
        <CoverSheet />
        <JoinDialog />
        <UpdateDialog />
        <UpdatedToast />
        <FriendsToast />
        <DoctorToast />
        <AchievementToast />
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
