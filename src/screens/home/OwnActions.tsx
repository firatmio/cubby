import { memo, useEffect, useLayoutEffect, useState } from "react";
import { Hourglass, ImageIcon, LogIn, Play, Send, Settings2, Square, User, Users } from "lucide-react";
import { api, errorMessage, type Instance } from "../../lib/api";
import { useT } from "../../i18n";
import { launchNotice } from "../../lib/launchNotice";
import { canSolo, loadStartMode, saveStartMode, type StartMode } from "../../lib/startMode";
import { useAppStore } from "../../store/appStore";
import { useSharedView } from "../players/SharedCard";
import type { Publish } from "./ActionBar";
import type { MainAction } from "./MainButton";
import { useGameNotice, type GameNotice } from "./useGameNotice";
import { useServerControl } from "./useServerControl";

/**
 * Kendi dünyanın eylemleri: Başlat/Durdur, ortak dünyada katıl ya da bekle, başlık satırındaki araçlar.
 * Yalnız kendi pencerelerini çizer; düğmeleri `ActionBar` çizer.
 */
export const OwnActions = memo(function OwnActions({ instance, publish }: { instance: Instance; publish: Publish }) {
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

  const notice = launch
    ? launchNotice(launch, instance.name, (r) => setLaunchResult(instance.id, r), status === "starting")
    : null;
  // Öncelik: başlatma hatası → oyun (ilerleme/çökme) → Launcher ipucu.
  const shown: GameNotice | null = control.error
    ? { tone: "error", text: control.error, dismiss: control.clearError }
    : joinError
      ? { tone: "error", text: joinError, dismiss: () => setJoinError(null) }
      : (game ?? (notice && { ...notice, dismiss: () => setLaunchResult(instance.id, null) }));

  const start = startOptions.find((o) => o.id === mode) ?? startOptions[0];
  const main: MainAction = elsewhere
    ? { id: "elsewhere", tone: "primary", icon: LogIn, label: sharedT.joinOpen(elsewhere), busy: joining, run: joinElsewhere }
    : waiting
      ? { id: "wait", tone: "secondary", icon: Hourglass, label: sharedT.waitShort(waiting), disabled: true, run: () => {} }
      : status === "stopping"
        ? { id: "closing", tone: "secondary", icon: Square, label: t.stopping, busy: true, run: control.stop }
        : status === "running"
          ? { id: "stop", tone: "secondary", icon: Square, label: t.stop, run: control.stop }
          : status === "starting" || control.starting
            ? // Basıldığı anda "Açılıyor…" olur; durdurmak ancak sunucu gerçekten açılmaya başlayınca.
              { id: "opening", tone: "secondary", icon: Play, label: t.starting, opening: true, busy: !active, run: control.stop }
            : {
                id: `start-${start.id}`,
                tone: "primary",
                icon: start.icon,
                label: start.label,
                busy: solo,
                run: () => runMode(start.id),
                menu: { options: startOptions, value: mode, run: runMode },
              };

  useLayoutEffect(() =>
    publish({
      world: instance.id,
      kind: "own",
      notice: shown,
      main,
      tools: [
        { id: "players", icon: Users, label: t.players, run: () => openSheet("players") },
        { id: "settings", icon: Settings2, label: t.worldSettings, run: () => openWorld() },
        { id: "invite", icon: Send, label: t.inviteShort, run: () => openSheet("connection") },
        { id: "cover", icon: ImageIcon, label: t.cover, run: () => openSheet("cover") },
      ],
    }),
  );

  return control.dialogs;
});
