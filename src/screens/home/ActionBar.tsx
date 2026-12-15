import { useState } from "react";
import { createPortal } from "react-dom";
import { Hourglass, ImageIcon, LogIn, Play, Send, Settings2, Square, User, Users } from "lucide-react";
import { api, errorMessage, type Instance } from "../../lib/api";
import { useT } from "../../i18n";
import { launchNotice } from "../../lib/launchNotice";
import { useAppStore } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { ToolButton } from "../../ui/ToolButton";
import { SplitButton } from "../../ui/SplitButton";
import { NoticeBar } from "./NoticeBar";
import { useGameNotice, type GameNotice } from "./useGameNotice";
import { useServerControl } from "./useServerControl";
import { useSharedView } from "../players/SharedCard";
import styles from "./ActionBar.module.css";

type StartMode = "start" | "join" | "solo";

/** Tek başına oynanabilir mi: eklentiler (Paper) yalnız sunucuda çalışır, ortak dünyanın kirası var. */
export const canSolo = (i: Instance) => i.loader !== "paper" && !i.shared;

/** Dünya başına son seçilen başlatma şekli; yoksa "Yalnız ben" dünyalarda tek başına, ötekilerde
 *  "Başlat ve katıl". */
function loadMode(instance: Instance): StartMode {
  const fallback: StartMode = instance.solo && canSolo(instance) ? "solo" : "join";
  try {
    const v = localStorage.getItem(`startMode:${instance.id}`);
    if (v === "solo") return canSolo(instance) ? "solo" : "join";
    return v === "start" || v === "join" ? v : fallback;
  } catch {
    return fallback;
  }
}

function saveMode(id: string, mode: StartMode) {
  try {
    localStorage.setItem(`startMode:${id}`, mode);
  } catch {
    // Kaydedilemezse yalnız bu oturumda hatırlanır.
  }
}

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
  const [mode, setMode] = useState<StartMode>(() => loadMode(instance));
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
          onRun={(m) => {
            setMode(m);
            saveMode(instance.id, m);
            if (m === "solo") void playSolo();
            else void control.start(m === "join");
          }}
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
