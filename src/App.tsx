import { useEffect } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, mediaUrl } from "./lib/api";
import { useLang, useT } from "./i18n";
import { bindBackendEvents } from "./lib/events";
import { KIND_COLORS, accentOf } from "./lib/format";
import { screen } from "./lib/motion";
import { settingFrom, useMotion, useMotionLevel } from "./lib/perf";
import { AdvancedSheet } from "./screens/advanced/AdvancedSheet";
import { CoverSheet } from "./screens/cover/CoverSheet";
import { PlayersSheet } from "./screens/players/PlayersSheet";
import { HomeScreen } from "./screens/home/HomeScreen";
import { AppSettingsSheet } from "./screens/settings/AppSettingsSheet";
import { ConnectionSheet } from "./screens/connection/ConnectionSheet";
import { FriendsSheet } from "./screens/friends/FriendsSheet";
import { FriendsToast } from "./shell/FriendsButton";
import { JoinDialog } from "./screens/join/JoinDialog";
import { UpdateDialog, UpdatedToast } from "./shell/Update";
import { DiscoverPage } from "./screens/discover/DiscoverPage";
import { SetupFlow } from "./screens/setup/SetupFlow";
import { WorldSettingsSheet } from "./screens/world/WorldSettingsSheet";
import { AccountCelebration } from "./shell/AccountCelebration";
import { Backdrops } from "./shell/Backdrops";
import { Pages } from "./shell/Pages";
import { TitleBar } from "./shell/TitleBar";
import { Welcome } from "./shell/Welcome";
import { bootProfile } from "./store/profileStore";
import { useAppStore, useSelected, useSelectedJoined } from "./store/appStore";
import { Dialog } from "./ui/Dialog";
import { Progress } from "./ui/Progress";
import styles from "./App.module.css";

export default function App() {
  const view = useAppStore((s) => s.view);
  const setupColor = useAppStore((s) => s.setupColor);
  const shuttingDown = useAppStore((s) => s.shuttingDown);
  // Kök dile abone: dil değişince bütün ağaç yeniden çizilir (getT() kullanan yerler de güncellenir).
  const t = useT();
  const selected = useSelected();
  const joined = useSelectedJoined();
  const motionLevel = useMotionLevel();

  useEffect(() => {
    let cancelled = false;
    let unbind: (() => void) | undefined;
    bindBackendEvents().then((un) => {
      if (cancelled) un();
      else unbind = un;
    });
    const st = useAppStore.getState();
    st.loadInstances().catch(console.error);
    api.updateStatus().then(st.setUpdate).catch(console.error);
    st.loadJoined().catch(console.error);
    bootProfile().catch(console.error);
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
      <div className={styles.app}>
        <Backdrops image={image} color={accent} strip={!inSetup} />
        <TitleBar />
        <AnimatePresence mode="wait">
          <motion.main
            key={view}
            className={styles.main}
            variants={screen}
            initial="hidden"
            animate="show"
            exit="exit"
          >
            {inSetup ? <SetupFlow /> : <Pages play={<HomeScreen />} discover={<DiscoverPage />} />}
          </motion.main>
        </AnimatePresence>

        <PlayersSheet />
        <WorldSettingsSheet />
        <ConnectionSheet />
        <AdvancedSheet />
        <CoverSheet />
        <AppSettingsSheet />
        <FriendsSheet />
        <JoinDialog />
        <UpdateDialog />
        <UpdatedToast />
        <FriendsToast />
        <AccountCelebration />
        <Welcome />

        {shuttingDown && (
          <Dialog title={t.app.shuttingDownTitle}>
            <p>{t.app.shuttingDown}</p>
            <Progress value={null} />
          </Dialog>
        )}
      </div>
    </MotionConfig>
  );
}
