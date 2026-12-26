import { useState } from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import { api, errorMessage, type AppSettings, type UpdateView } from "../../lib/api";
import { useLang, useT } from "../../i18n";
import { useAppStore } from "../../store/appStore";
import { updateLine } from "../../shell/Update";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { CubbyLogo } from "../../ui/CubbyLogo";
import { Markdown } from "../../ui/Markdown";
import { Progress } from "../../ui/Progress";
import { SettingBlock, SettingRow } from "../../ui/SettingRow";
import { Switch } from "../../ui/Switch";
import { notesIn } from "../../../web/lib/notes";
import sections from "../instance/sections.module.css";
import styles from "./UpdateCard.module.css";

type Tone = "ok" | "new" | "busy" | "bad" | "idle";

function toneOf(u: UpdateView | null): Tone {
  switch (u?.status.state) {
    case "idle":
    case "upToDate":
      return "ok";
    case "available":
    case "ready":
      return "new";
    case "checking":
    case "downloading":
    case "installing":
      return "busy";
    case "error":
      return "bad";
    default:
      return "idle";
  }
}

const TONE_ICON = { ok: CheckCircle2, new: Sparkles, busy: Loader2, bad: AlertCircle, idle: CheckCircle2 };

/** Ayarlar › Güncellemeler: üstte sürüm ve durum (tek eylemle), altta otomatik indirme ve deneme kanalı. */
export function UpdateCard({ settings, save }: { settings: AppSettings; save: (s: AppSettings) => Promise<void> }) {
  const update = useAppStore((s) => s.update);
  const setUpdate = useAppStore((s) => s.setUpdate);
  const openUpdate = useAppStore((s) => s.openUpdate);
  const [error, setError] = useState<string | null>(null);
  const t = useT().update;
  const lang = useLang((l) => l.lang);
  const s = update?.status;
  const state = s?.state;
  // Deneme sürümü kullanan zaten deneme kanalında (Rust `updates::wants_beta`).
  const onBeta = !!update?.current.includes("-");
  const tone = toneOf(update);
  const Icon = TONE_ICON[tone];
  const notes = s && "notes" in s ? notesIn(lang, s.notes) : "";
  const progress = s?.state === "downloading" ? (s.total ? s.downloaded / s.total : null) : null;

  const check = async () => {
    setError(null);
    try {
      setUpdate(await api.updateCheck());
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Card title={t.cardTitleShort}>
      <div className={styles.hero} data-tone={tone}>
        <span className={styles.mark}>
          <CubbyLogo size={34} />
        </span>
        <div className={styles.who}>
          <div className={styles.version}>
            Cubby {update?.current ?? ""}
            {onBeta && <span className={styles.beta}>{update?.current.includes("alpha") ? t.alphaPill : t.betaPill}</span>}
          </div>
          <div className={styles.status}>
            <Icon size={14} aria-hidden className={tone === "busy" ? styles.spin : undefined} />
            <span>{updateLine(update, t)}</span>
          </div>
        </div>
        <div className={styles.action}>
          {state === "ready" ? (
            <Button variant="primary" icon={RotateCcw} onClick={() => openUpdate(true)}>
              {t.restart}
            </Button>
          ) : state === "available" ? (
            <Button variant="primary" icon={Download} onClick={() => openUpdate(true)}>
              {t.download}
            </Button>
          ) : (
            <Button
              icon={RefreshCw}
              loading={state === "checking"}
              disabled={state === "downloading" || state === "installing" || state === "dev"}
              onClick={check}
            >
              {t.checkNow}
            </Button>
          )}
        </div>
        {state === "downloading" && (
          <div className={styles.progress}>
            <Progress value={progress} />
          </div>
        )}
      </div>

      {notes && (
        <div className={styles.notes}>
          <div className={styles.notesTitle}>{t.whatsNew}</div>
          <div className={styles.notesBody}>
            <Markdown source={notes} />
          </div>
        </div>
      )}

      {error && <p className={sections.error}>{error}</p>}

      <div>
        <SettingBlock>
          <SettingRow label={t.auto} help={t.autoText}>
            <Switch checked={settings.autoUpdate} onChange={(autoUpdate) => save({ ...settings, autoUpdate })} label={t.auto} />
          </SettingRow>
        </SettingBlock>
        <SettingBlock>
          <SettingRow label={t.beta} help={onBeta ? t.betaForced : t.betaText} muted={onBeta}>
            <Switch
              checked={settings.betaUpdates || onBeta}
              disabled={onBeta}
              onChange={(betaUpdates) => save({ ...settings, betaUpdates })}
              label={t.beta}
            />
          </SettingRow>
        </SettingBlock>
      </div>
    </Card>
  );
}
