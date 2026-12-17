import { useState } from "react";
import { Search, Upload } from "lucide-react";
import { useT } from "../i18n";
import { pickSkin } from "../lib/api";
import { PRESET_COUNT, presetUrl } from "./Avatar";
import { Button } from "./Button";
import { Input } from "./Input";
import { SkinHead } from "./SkinHead";
import styles from "./AvatarPicker.module.css";

type Props = {
  /** `preset:<n>` ya da `skin`. */
  value: string;
  /** Seçili/yüklü skin'in adresi (varsa ızgarada ayrı bir kutu). */
  skinUrl: string | null;
  /** Skin kutusunun altındaki küçük yazı (ör. seçilen dosyanın adı). */
  skinNote?: string | null;
  busy?: boolean;
  onPreset: (avatar: string) => void;
  onFile: (path: string) => void;
  onPremium: (name: string) => void;
};

/** Hazır kafalar, skin yükleme ve premium addan skin. */
export function AvatarPicker({ value, skinUrl, skinNote, busy, onPreset, onFile, onPremium }: Props) {
  const t = useT().profile;
  const [premium, setPremium] = useState("");

  const chooseFile = async () => {
    const path = await pickSkin(t.uploadSkinPick);
    if (path) onFile(path);
  };

  return (
    <div className={styles.picker}>
      <div className={styles.grid} role="radiogroup" aria-label={t.avatar}>
        {Array.from({ length: PRESET_COUNT }, (_, n) => {
          const id = `preset:${n}`;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={value === id}
              aria-label={t.preset(n + 1)}
              className={[styles.tile, value === id && styles.on].filter(Boolean).join(" ")}
              disabled={busy}
              onClick={() => onPreset(id)}
            >
              <SkinHead url={presetUrl(n)} size={30} />
            </button>
          );
        })}
        {skinUrl && (
          <button
            type="button"
            role="radio"
            aria-checked={value === "skin"}
            aria-label={t.uploadSkin}
            className={[styles.tile, value === "skin" && styles.on].filter(Boolean).join(" ")}
            disabled={busy}
            onClick={() => onPreset("skin")}
          >
            <SkinHead url={skinUrl} size={30} />
          </button>
        )}
      </div>
      {skinNote && <p className={styles.note}>{skinNote}</p>}
      <div className={styles.row}>
        <Button size="sm" icon={Upload} disabled={busy} onClick={chooseFile}>
          {t.uploadSkin}
        </Button>
        <span className={styles.or}>{t.or}</span>
        <form
          className={styles.premium}
          onSubmit={(e) => {
            e.preventDefault();
            if (premium.trim()) onPremium(premium.trim());
          }}
        >
          <Input
            value={premium}
            maxLength={16}
            spellCheck={false}
            placeholder={t.premiumPlaceholder}
            aria-label={t.premiumSkin}
            disabled={busy}
            onChange={(e) => setPremium(e.target.value)}
          />
          <Button size="sm" type="submit" icon={Search} disabled={busy || !premium.trim()}>
            {t.premiumGet}
          </Button>
        </form>
      </div>
    </div>
  );
}
