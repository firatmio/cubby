import { useEffect, useState } from "react";
import { AlertTriangle, Check, Plug, Puzzle, RotateCcw } from "lucide-react";
import { api, mediaUrl, type ClientNeed, type ClientStatus } from "../../lib/api";
import { useT } from "../../i18n";
import { formatBytesMb } from "../../lib/format";
import { useAppStore } from "../../store/appStore";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Progress } from "../../ui/Progress";
import { Swap } from "../../ui/Swap";
import styles from "./Discover.module.css";

/** Oyuncunun da kurması gerekip gerekmediğini gösteren kısa rozet. */
export function NeedBadge({ need }: { need: ClientNeed | null }) {
  const t = useT().mods;
  if (need === "required") return <Badge tone="warning">{t.needRequired}</Badge>;
  if (need === "recommended") return <Badge>{t.needRecommended}</Badge>;
  if (need === "clientOnly") return <Badge tone="accent">{t.needClientOnly}</Badge>;
  return null;
}

export function ModIcon({ icon, plugin, size = 44 }: { icon: string | null; plugin: boolean; size?: number }) {
  const [failed, setFailed] = useState(false);
  const Fallback = plugin ? Plug : Puzzle;
  return (
    <span className={styles.icon} style={{ width: size, height: size }}>
      {icon && !failed ? (
        <img src={mediaUrl(icon)} alt="" draggable={false} decoding="async" onError={() => setFailed(true)} />
      ) : (
        <Fallback size={Math.round(size * 0.45)} aria-hidden />
      )}
    </span>
  );
}

/** Süren indirme: sayfanın altında küçük bir çubuk; sayfa değişse de iş sürer. */
export function InstallToast() {
  const p = useAppStore((s) => s.modProgress);
  const t = useT().mods;
  return (
    <div className={styles.toast}>
      <Progress value={p?.total ? p.downloaded / p.total : null} />
      {p && (
        <span>{t.downloading(p.title, formatBytesMb(p.downloaded), p.total ? formatBytesMb(p.total) : null)}</span>
      )}
    </div>
  );
}

/**
 * Kendi Minecraft'ına mod eşitlemesinin durumu. `null`: gösterilecek bir şey yok. `undefined`: henüz
 * bilinmiyor; yeri ayrılır ki gelince altındakiler kaymasın.
 */
export function useClientLine(id: string, wanted: boolean): ClientStatus | null | undefined {
  const status = useAppStore((s) => s.clientStatus[id]);
  const setClientStatus = useAppStore((s) => s.setClientStatus);
  useEffect(() => {
    if (!wanted) return;
    api
      .clientStatus(id)
      .then((st) => setClientStatus(id, st))
      .catch(console.error);
  }, [id, wanted, setClientStatus]);
  return !wanted || status?.state === "off" || status?.state === "" ? null : status;
}

/** Eşitlemenin durum satırı (yalnız modlu dünyalar). */
export function ClientLine({ id, status }: { id: string; status: ClientStatus | undefined }) {
  const [busy, setBusy] = useState(false);
  const tt = useT();
  const t = tt.mods;
  const retry = async () => {
    setBusy(true);
    try {
      await api.clientResync(id);
    } finally {
      setBusy(false);
    }
  };
  const ok = (st: ClientStatus) =>
    (st.launcher === "prism"
      ? t.clientOkPrism
      : st.launcher === "curseForge"
        ? t.clientOkCurseForge
        : st.launcher === "modrinthApp"
          ? t.clientOkModrinth
          : st.launcher === "tLauncher"
            ? t.clientOkTL(st.pick ?? "")
            : t.clientOk(st.pick ?? "")) + (st.blocked.length > 0 ? t.clientBlocked(st.blocked.join(", ")) : "");
  return (
    <div className={[styles.clientLine, status?.state === "error" && styles.clientError].filter(Boolean).join(" ")}>
      <Swap id={status?.state ?? "wait"}>
        {!status && "\u00a0"}
        {status?.state === "working" && t.clientWorking}
        {status?.state === "ok" && (
          <>
            <Check size={15} aria-hidden /> {ok(status)}
          </>
        )}
        {status?.state === "error" && (
          <>
            <AlertTriangle size={15} aria-hidden /> {t.clientError(status.message ?? "")}
          </>
        )}
      </Swap>
      {status?.state === "error" && (
        <Button size="sm" icon={RotateCcw} loading={busy} onClick={retry}>
          {tt.common.retry}
        </Button>
      )}
    </div>
  );
}
