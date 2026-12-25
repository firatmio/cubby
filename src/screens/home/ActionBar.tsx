import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Hourglass, ImageIcon, LogIn, Play, Send, Settings2, Square, User, Users } from "lucide-react";
import { api, errorMessage, type Instance } from "../../lib/api";
import { useT } from "../../i18n";
import { launchNotice } from "../../lib/launchNotice";
import { canSolo, loadStartMode, saveStartMode, type StartMode } from "../../lib/startMode";
import { useAppStore } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { ToolButton } from "../../ui/ToolButton";
import { SplitButton } from "../../ui/SplitButton";
import { NoticeBar } from "./NoticeBar";
import { useGameNotice, type GameNotice } from "./useGameNotice";
import { useServerControl } from "./useServerControl";
import { useSharedView } from "../players/SharedCard";
import styles from "./ActionBar.module.css";

/** Sağ alt: üstte ana eylem (Başlat/Durdur), altında ikincil yuvarlak butonlar. Dar kalsın ki
 *  soldaki bilgi kartları sıkışmasın. */
/** `toolbar`: dünya araçlarının taşındığı yer (Oyna'nın üstü). */
export function ActionBar({ instance, toolbar }: { instance: Instance; toolbar: HTMLElement | null }) {
  const openSheet = useAppStore((s) => s.openSheet);
  const openWorld = useAppStore((s) => s.openWorld);
  const t = useT().home;
  const startOptions: { id: StartMode; label: string; icon: typeof Play }[] = [
    { id: "join", label: t.startAndJoin, icon: LogIn },
    { id: "start", label: t.start, icon: Play },
    ...(canSolo(instance) ? [{ id: "solo" as const, label: t.playSolo, icon: User }] : []),
  ];
  const launch = useAppStore((s) => s.launchResults[instance.id]);
  const setLaunchResult = useAppStore((s) => s.setLaunchResult);
  const control = useServerControl(instance);
  const { status, active } = control;
  const [mode, setMode] = useState<StartMode>(() => loadStartMode(instance));
  const [solo, setSolo] = useState(false);
  const playSolo = async () => {
    setSolo(true);
    setJoinError(null);
    try {
      setLaunchResult(instance.id, await api.soloPlay(instance.id));
    } catch (e) {
      setJoinError(errorMessage(e));
    } finally {
      setSolo(false);
    }
  };
  const game = useGameNotice();
  // Ortak dünya başka bir arkadaşta açıksa burada açılmaz; ona katılınır.
  const [shared] = useSharedView(instance);
  const sharedT = useT().shared;
  const elsewhere = !active && shared?.enabled && shared.openBy && !shared.openByMe ? shared.openBy : null;
  const waiting = !active && shared?.enabled && !shared.openBy ? shared.waitingFor : null;
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const joinElsewhere = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      const jid = await api.joinOwnShared(instance.id);
      setLaunchResult(instance.id, await api.playJoined(jid));
    } catch (e) {
      setJoinError(errorMessage(e));
    } finally {
      setJoining(false);
    }
  };
  const runMode = (m: StartMode) => {
    setMode(m);
    saveStartMode(instance.id, m);
    if (m === "solo") void playSolo();
    else void control.start(m === "join");
  };

  // Kenar çubuğunun menüsünden istenen eylem. Ortak dünyada önce kimde açık olduğu öğrenilir.
  const request = useAppStore((s) => s.worldRequest);
  const sharedReady = !instance.shared || shared !== null;
  useEffect(() => {
    if (!sharedReady) return;
    const action = useAppStore.getState().takeWorldRequest(instance.id, ["start", "join", "solo", "stop"]);
    if (!action) return;
    if (action === "stop") void control.stop();
    else if (elsewhere) void joinElsewhere();
    else if (!waiting && !active) {
      if (instance.shared) void control.start(mode !== "start");
      else runMode(action as StartMode);
    }
  }, [request, sharedReady]);

  const notice = launch ? launchNotice(launch, instance.name, (r) => setLaunchResult(instance.id, r)) : null;
  // Öncelik: başlatma hatası → oyun (ilerleme/çökme) → Launcher ipucu.
  const shown: GameNotice | null = control.error
    ? { tone: "error", text: control.error, dismiss: control.clearError }
    : joinError
      ? { tone: "error", text: joinError, dismiss: () => setJoinError(null) }
    : (game ??
      (notice && { ...notice, dismiss: () => setLaunchResult(instance.id, null) }));

  return (
    <div className={styles.bar}>
      <NoticeBar notice={shown} />

      {elsewhere ? (
        <Button variant="primary" size="lg" icon={LogIn} loading={joining} onClick={joinElsewhere} className={styles.power}>
          {sharedT.joinOpen(elsewhere)}
        </Button>
      ) : waiting ? (
        <Button variant="secondary" size="lg" icon={Hourglass} disabled className={styles.power}>
          {sharedT.waitShort(waiting)}
        </Button>
      ) : active ? (
        <Button
          variant="secondary"
          size="lg"
          icon={Square}
          loading={status === "stopping"}
          onClick={control.stop}
          className={styles.power}
        >
          {status === "stopping" ? t.stopping : status === "starting" ? t.starting : t.stop}
        </Button>
      ) : (
        <SplitButton
          options={startOptions}
          value={mode}
          loading={control.starting || solo}
          className={styles.power}
          onRun={runMode}
        />
      )}
      {toolbar &&
        createPortal(
          <>
            <ToolButton icon={Users} onClick={() => openSheet("players")}>
              {t.players}
            </ToolButton>
            <ToolButton icon={Settings2} onClick={() => openWorld()}>
              {t.worldSettings}
            </ToolButton>
            <ToolButton icon={Send} onClick={() => openSheet("connection")}>
              {t.inviteShort}
            </ToolButton>
            <ToolButton icon={ImageIcon} onClick={() => openSheet("cover")}>
              {t.cover}
            </ToolButton>
          </>,
          toolbar,
        )}
      {control.dialogs}
    </div>
  );
}
