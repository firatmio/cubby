import { memo, useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, Hourglass, ListPlus, Network, Play, Power, RefreshCw, Send, Square, Trash2 } from "lucide-react";
import { api, errorMessage, type HostMod, type JoinedView, type JoinStatus, type LaunchResult, type SharedProgress } from "../../lib/api";
import { listen } from "../../lib/events";
import { useServerStatus } from "../../store/appStore";
import { getT, useT } from "../../i18n";
import { isModded, kindLabel } from "../../lib/format";
import { joinedMain } from "../../lib/joinedMain";
import { launchNotice } from "../../lib/launchNotice";
import { useMotionRules } from "../../lib/motion";
import { joinKey, useAppStore } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Swap } from "../../ui/Swap";
import { HostMods } from "./HostMods";
import hero from "../home/Hero.module.css";
import type { Publish } from "../home/ActionBar";
import { CopyButton, InfoItem } from "../home/InfoCards";
import type { MainAction } from "../home/MainButton";
import { useGameNotice, type GameNotice } from "../home/useGameNotice";

type State = "running" | "stopped" | "starting" | "crashed";

function describe(s: JoinStatus): { state: State; label: string; detail: string | null } {
  const t = getT().joined;
  const sh = s.shared;
  const st = getT().shared;
  // Ortak dünya: kim açık, kimi bekliyoruz, ben açabilir miyim.
  if (sh?.openByMe) return { state: "running", label: st.stateOpenMine, detail: null };
  if (sh?.openBy && s.running) return { state: "running", label: st.stateOpenBy(sh.openBy), detail: s.path === "relay" ? t.viaRelay : t.direct };
  if (sh?.waitingFor) return { state: "stopped", label: st.stateWaiting(sh.waitingFor), detail: st.waitingDetail };
  if (sh?.member && sh.local && !sh.openBy) return { state: "stopped", label: st.stateCanOpen, detail: null };
  if (s.error) return { state: "crashed", label: t.cantConnect, detail: s.error };
  if (s.reachable === null) return { state: "starting", label: t.checking, detail: null };
  if (!s.reachable) return { state: "stopped", label: t.unreachable, detail: t.friendAppOff };
  if (!s.running) return { state: "stopped", label: t.closed, detail: t.whenFriendOpens };
  return {
    state: "running",
    label: t.open,
    detail: s.path === "relay" ? t.viaRelay : t.direct,
  };
}

/** Arkadaşının dünyası: tür, büyük isim, bağlantı durumu. */
export function JoinedHero({ view }: { view: JoinedView }) {
  const m = useMotionRules();
  const d = describe(view.status);
  const t = useT().joined;
  return (
    <motion.div className={hero.hero} variants={m.swapGroup} initial="hidden" animate="show" exit="exit">
      <motion.p className={hero.caption} variants={m.swapItem}>
        {t.caption(kindLabel(view.world.loader), view.world.mcVersion)}
      </motion.p>
      <motion.h1 className={hero.name} variants={m.swapItem}>
        {view.world.name}
      </motion.h1>
      <motion.p className={[hero.status, hero[d.state]].join(" ")} variants={m.swapItem}>
        <Swap id={d.label}>{d.label}</Swap>
        <Swap id={d.detail ?? ""} className={hero.detail}>
          {d.detail}
        </Swap>
      </motion.p>
      {view.status.shared?.member && !view.status.shared.local && (
        <motion.p className={hero.detail} variants={m.swapItem}>
          <b>{getT().shared.invitedTitle}</b> · {getT().shared.invited}
        </motion.p>
      )}
    </motion.div>
  );
}

function useEntryExists(id: string) {
  // Şerit dünya değişince baştan kurulmaz: sonuç hangi dünyanınsa onda geçerlidir.
  const [found, setFound] = useState<{ id: string; exists: boolean } | null>(null);
  const refresh = useCallback(() => {
    api
      .serverEntryExists(id)
      .then((exists) => setFound({ id, exists }))
      .catch(() => setFound(null));
  }, [id]);
  useEffect(refresh, [refresh]);
  return [found?.id === id ? found.exists : null, refresh] as const;
}

export function JoinedCards({ view }: { view: JoinedView }) {
  const [exists] = useEntryExists(view.world.id);
  const t = useT();
  const code = view.world.code;
  return (
    <>
      <InfoItem
        icon={ListPlus}
        label={t.joined.serverList}
        value={view.world.name}
        hint={exists === false ? t.joined.notInList : t.joined.inListAt(view.address)}
        alert={exists === false}
      />
      {code ? (
        <InfoItem
          icon={Send}
          label={t.home.invite}
          value={code}
          mono
          hint={t.joined.codeHint}
          extra={<CopyButton text={code} label={t.home.copyCode} />}
        />
      ) : (
        <InfoItem
          icon={Network}
          label={t.joined.localAddress}
          value={view.address}
          mono
          hint={t.joined.worksWhileOpen}
          extra={<CopyButton text={view.address} label={t.connection.copy} />}
        />
      )}
    </>
  );
}

/**
 * Arkadaşının dünyasındaki eylemler: Oyna (ortak dünyada indir, bekle, "Sen aç"); araçlarda yenile,
 * listeye yeniden ekle, kaldır. Yalnız kendi pencerelerini çizer; düğmeleri `ActionBar` çizer.
 */
export const JoinedActions = memo(function JoinedActions({ view, publish }: { view: JoinedView; publish: Publish }) {
  const upsertJoined = useAppStore((s) => s.upsertJoined);
  const removeJoinedLocal = useAppStore((s) => s.removeJoinedLocal);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [launch, setLaunch] = useState<LaunchResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  /** Güncellemede gelecek, Modrinth'te olmayan yeni modlar: onay bekliyor. */
  const [hostMods, setHostMods] = useState<HostMod[] | null>(null);
  const [trustHost, setTrustHost] = useState(false);
  const id = view.world.id;
  const t = useT();

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setMessage(null);
    setLaunch(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: "error", text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const play = () =>
    run("play", async () => {
      setLaunch(await api.playJoined(id));
    });

  // Ortak dünya: davet, kopyanın inişi, "Sen aç".
  const sh = view.status.shared ?? null;
  const st = t.shared;
  const local = { status: useServerStatus(sh?.local ?? null) };
  const localActive = local.status === "starting" || local.status === "running" || local.status === "stopping";
  const [progress, setProgress] = useState<number | null>(null);
  const [askDownload, setAskDownload] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    void listen<SharedProgress>("shared://progress", ({ payload }) => {
      if (payload.id !== id) return;
      setProgress(payload.stage === "done" ? null : payload.total > 0 ? Math.round((payload.done / payload.total) * 100) : 0);
    }).then((u) => (off = u));
    return () => off?.();
  }, [id]);
  const accept = () =>
    run("accept", async () => {
      setAskDownload(false);
      setProgress(0);
      try {
        await api.acceptShared(id);
        upsertJoined(await api.refreshJoined(id));
      } finally {
        setProgress(null);
      }
    });
  const openMine = () =>
    run("open", async () => {
      await api.openShared(id);
      setMessage({ tone: "info", text: st.opening });
    });
  const closeMine = () => sh?.local && run("close", () => api.stopServer(sh.local!));
  const kind = joinedMain(view, local.status);
  const refresh = () => run("refresh", async () => upsertJoined(await api.refreshJoined(id)));
  const readd = () =>
    run("readd", async () => {
      await api.readdServerEntry(id, false);
      setMessage({ tone: "info", text: t.joined.readded });
    });

  // Kenar çubuğunun menüsünden istenen eylem.
  const request = useAppStore((s) => s.worldRequest);
  useEffect(() => {
    const action = useAppStore.getState().takeWorldRequest(joinKey(id), ["play", "refresh", "readd", "remove"]);
    if (!action || busy) return;
    if (action === "refresh") void refresh();
    else if (action === "readd") void readd();
    else if (action === "remove") setConfirmRemove(true);
    else if (kind === "download") setAskDownload(true);
    else if (kind === "open") void openMine();
    else if (kind === "play") void play();
  }, [request, id]);

  const game = useGameNotice();
  const shown: GameNotice | null =
    game ??
    (message && { ...message, dismiss: () => setMessage(null) }) ??
    (launch && { ...launchNotice(launch, view.world.name, setLaunch), dismiss: () => setLaunch(null) });

  // Arkadaşın mod ekledi/güncelledi: oyuncunun profilindeki modlar eski kaldı.
  const modsChanged =
    isModded(view.world.loader) &&
    !!view.status.modsRev &&
    !!view.world.modsRev &&
    view.status.modsRev !== view.world.modsRev;

  const updateMods = () =>
    run("mods", async () => {
      // Arkadaşın bilgisayarından gelecek yeni modlar varsa önce onay.
      const pending = await api.joinedHostMods(id);
      if (pending.length) {
        setTrustHost(false);
        setHostMods(pending);
        return;
      }
      upsertJoined(await api.updateJoinedMods(id, []));
      setMessage({ tone: "info", text: t.joined.modsSynced });
    });

  const copying = progress !== null ? st.progress(progress) : null;
  const main: MainAction =
    kind === "download"
      ? {
          id: copying ? "copying" : "download",
          tone: "primary",
          icon: Download,
          label: copying ?? st.download,
          busy: busy === "accept" || !!sh?.syncing,
          run: () => setAskDownload(true),
        }
      : kind === "wait"
        ? { id: "wait", tone: "secondary", icon: Hourglass, label: st.waitShort(sh?.waitingFor ?? ""), disabled: true, run: () => {} }
        : kind === "open"
          ? {
              id: copying ? "copying" : "open",
              tone: "primary",
              icon: Power,
              label: copying ?? st.youOpen,
              busy: busy === "open" || !!sh?.syncing,
              run: openMine,
            }
          : { id: "play", tone: "primary", icon: Play, label: t.joined.play, busy: busy === "play", run: play };

  useLayoutEffect(() =>
    publish({
      world: id,
      kind: "joined",
      notice: shown,
      main,
      above: modsChanged && {
        icon: Download,
        label: t.joined.modsChanged,
        loading: busy === "mods",
        disabled: busy !== null,
        run: updateMods,
      },
      below: !!sh?.local && localActive && {
        icon: Square,
        label: st.closeMine,
        loading: local.status === "stopping" || busy === "close",
        run: () => void closeMine(),
      },
      tools: [
        { id: "refresh", icon: RefreshCw, label: t.joined.refresh, disabled: busy !== null, run: refresh },
        { id: "readd", icon: ListPlus, label: t.joined.readd, disabled: busy !== null, run: readd },
        { id: "remove", icon: Trash2, label: t.joined.removeFromList, disabled: busy !== null, run: () => setConfirmRemove(true) },
      ],
    }),
  );

  return (
    <>
      <AnimatePresence>
        {askDownload && (
          <Dialog
            title={st.downloadTitle}
            onClose={() => setAskDownload(false)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setAskDownload(false)}>
                  {t.common.cancel}
                </Button>
                <Button variant="primary" icon={Download} onClick={accept}>
                  {st.download}
                </Button>
              </>
            }
          >
            <p>{st.downloadText}</p>
          </Dialog>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hostMods && (
          <Dialog
            title={t.join.hostUpdateTitle}
            onClose={() => setHostMods(null)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setHostMods(null)}>
                  {t.common.cancel}
                </Button>
                <Button
                  variant="primary"
                  loading={busy === "mods"}
                  disabled={!trustHost}
                  onClick={() =>
                    run("mods", async () => {
                      upsertJoined(await api.updateJoinedMods(id, hostMods.map((m) => m.sha1)));
                      setHostMods(null);
                      setMessage({ tone: "info", text: t.joined.modsSynced });
                    })
                  }
                >
                  {t.join.hostUpdateGo}
                </Button>
              </>
            }
          >
            <HostMods mods={hostMods} trusted={trustHost} onTrust={setTrustHost} disabled={busy === "mods"} />
          </Dialog>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmRemove && (
          <Dialog
            title={t.joined.removeTitle}
            onClose={() => setConfirmRemove(false)}
            actions={
              <>
                <Button variant="ghost" onClick={() => setConfirmRemove(false)}>
                  {t.common.cancel}
                </Button>
                <Button
                  variant="danger"
                  loading={busy === "remove"}
                  onClick={() =>
                    run("remove", async () => {
                      await api.removeJoined(id);
                      setConfirmRemove(false);
                      removeJoinedLocal(id);
                    })
                  }
                >
                  {t.common.remove}
                </Button>
              </>
            }
          >
            <p>
              <b>{view.world.name}</b> {t.joined.removeText}
            </p>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
});
