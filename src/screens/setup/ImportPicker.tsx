import { useEffect, useMemo, useState } from "react";
import { FolderOpen, Search } from "lucide-react";
import { api, errorMessage, pickFolder, type ImportWorld } from "../../lib/api";
import { useT } from "../../i18n";
import { LOADER_LABELS, formatBytesMb, kindLabel, relativeTime } from "../../lib/format";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Input } from "../../ui/Input";
import { LoaderLogo } from "../../ui/LoaderLogo";
import styles from "./ImportPicker.module.css";

type Props = {
  onPick: (world: ImportWorld) => void;
  onClose: () => void;
};

/** Oyuncunun Minecraft'ındaki dünyalar (Resmi Launcher, TLauncher, Prism); seçilen kopyalanır. */
export function ImportPicker({ onPick, onClose }: Props) {
  const tt = useT();
  const t = tt.setup.import;
  const [worlds, setWorlds] = useState<ImportWorld[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let live = true;
    api
      .importList()
      .then((w) => live && setWorlds(w))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!worlds || !q) return worlds ?? [];
    return worlds.filter((w) => `${w.name} ${w.folder} ${w.source}`.toLocaleLowerCase().includes(q));
  }, [worlds, query]);

  const chooseFolder = async () => {
    const dir = await pickFolder(t.pickFolder);
    if (!dir) return;
    try {
      onPick(await api.importInspect(dir));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      title={t.title}
      wide
      onClose={onClose}
      actions={
        <>
          <Button icon={FolderOpen} onClick={chooseFolder}>
            {t.pickFolder}
          </Button>
          <span className={styles.spacer} />
          <Button onClick={onClose}>{tt.common.cancel}</Button>
        </>
      }
    >
      <p className={styles.sub}>{t.sub}</p>
      {worlds && worlds.length > 4 && (
        <label className={styles.search}>
          <Search size={16} aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} data-autofocus />
        </label>
      )}
      {error && <p className={styles.error}>{error}</p>}
      {!worlds && !error && <p className={styles.note}>{tt.common.preparing}</p>}
      {worlds && shown.length === 0 && <p className={styles.note}>{worlds.length === 0 ? t.empty : t.noMatch}</p>}
      <div className={styles.list}>
        {shown.map((w) => (
          <button key={w.path} type="button" className={styles.world} onClick={() => onPick(w)}>
            {w.icon ? (
              <img className={styles.icon} src={w.icon} alt="" />
            ) : (
              <span className={styles.icon} aria-hidden>
                <LoaderLogo kind={w.loader} size={28} />
              </span>
            )}
            <span className={styles.main}>
              <span className={styles.name}>{w.name}</span>
              <span className={styles.meta}>
                {[
                  [w.loader === "vanilla" ? kindLabel("vanilla") : LOADER_LABELS[w.loader], w.version].filter(Boolean).join(" "),
                  w.lastPlayed > 0 ? t.lastPlayed(relativeTime(w.lastPlayed)) : null,
                  `${formatBytesMb(w.size)} MB`,
                  w.modCount > 0 ? t.mods(w.modCount) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span className={styles.source}>{w.source}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
