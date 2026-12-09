import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, RotateCcw, Trash2 } from "lucide-react";
import { api, errorMessage, type AccessView } from "../../lib/api";
import { useT } from "../../i18n";
import { describeInstance, formatRam } from "../../lib/format";
import { spring } from "../../lib/motion";
import { RAM_MIN, RAM_STEP, ramBounds, ramMinFor } from "../../lib/ram";
import { useAppStore, useSelected, useServer, type WorldTab } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Dialog } from "../../ui/Dialog";
import { Field, Input } from "../../ui/Input";
import { PillTabs } from "../../ui/PillTabs";
import { Sheet } from "../../ui/Sheet";
import { Slider } from "../../ui/Slider";
import { Toggle } from "../../ui/Toggle";
import { useScrollFade } from "../../ui/useScrollFade";
import { PropertiesTab } from "../advanced/PropertiesTab";
import { ConsoleTab } from "../instance/ConsoleTab";
import { FilesTab } from "../instance/FilesTab";
import { JavaSection } from "../instance/JavaSection";
import { PerformanceSection } from "./PerformanceSection";
import styles from "./WorldSettingsSheet.module.css";

type Form = {
  difficulty: string;
  gamemode: string;
  pvp: boolean;
  maxPlayers: number;
  motd: string;
  viewDistance: number;
  simDistance: number;
  port: string;
};

const MAX_NAME_LEN = 48;

/** Ortak "Kaydet" çubuğunun göründüğü sekmeler; diğerleri kendi kaydını tutar ya da yalnız gösterir. */
const FORM_TABS: WorldTab[] = ["general", "performance", "access"];

function fromProps(v: Record<string, string>, fallbackMotd: string): Form {
  const int = (k: string, d: number) => {
    const n = parseInt(v[k] ?? "", 10);
    return Number.isFinite(n) ? n : d;
  };
  return {
    difficulty: v["difficulty"] ?? "easy",
    gamemode: v["gamemode"] ?? "survival",
    pvp: (v["pvp"] ?? "true") === "true",
    maxPlayers: int("max-players", 20),
    motd: v["motd"] ?? fallbackMotd,
    viewDistance: int("view-distance", 10),
    simDistance: int("simulation-distance", 10),
    port: v["server-port"] ?? "25565",
  };
}

function toProps(f: Form): Record<string, string> {
  return {
    difficulty: f.difficulty,
    gamemode: f.gamemode,
    pvp: String(f.pvp),
    "max-players": String(f.maxPlayers),
    motd: f.motd,
    "view-distance": String(f.viewDistance),
    "simulation-distance": String(f.simDistance),
    "server-port": f.port.trim(),
  };
}

/**
 * Bir dünyanın bütün ayarları tek panelde, sekmelerle: Genel (kurallar, ad, bellek, silme),
 * Performans, Erişim, Tüm ayarlar (`server.properties`), Java, Konsol, Dosyalar.
 */
export function WorldSettingsSheet() {
  const fade = useScrollFade();
  const open = useAppStore((s) => s.sheet === "world");
  const openSheet = useAppStore((s) => s.openSheet);
  const tab = useAppStore((s) => s.worldTab);
  const setTab = useAppStore((s) => s.setWorldTab);
  const replaceInstance = useAppStore((s) => s.replaceInstance);
  const removeInstance = useAppStore((s) => s.removeInstance);
  const instance = useSelected();
  const server = useServer(instance?.id ?? null);
  const status = server.status;
  const active = status === "starting" || status === "running" || status === "stopping";
  const id = instance?.id;
  const tt = useT();
  const t = tt.world;
  const a = tt.advanced;
  const tabs: { id: WorldTab; label: string }[] = [
    { id: "general", label: t.tabGeneral },
    { id: "performance", label: tt.perf.title },
    { id: "access", label: t.tabAccess },
    { id: "properties", label: a.tabProperties },
    { id: "java", label: "Java" },
    { id: "console", label: a.tabConsole },
    { id: "files", label: a.tabFiles },
  ];
  const difficulties = [
    { id: "peaceful", label: t.peaceful },
    { id: "easy", label: t.easy },
    { id: "normal", label: t.normal },
    { id: "hard", label: t.hard },
  ];
  const gamemodes = [
    { id: "survival", label: t.survival },
    { id: "creative", label: t.creative },
    { id: "adventure", label: t.adventure },
  ];

  const [initial, setInitial] = useState<Form | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [name, setName] = useState("");
  const [ramMax, setRamMax] = useState(0);
  const [ramLimit, setRamLimit] = useState(4096);
  const [access, setAccess] = useState<AccessView | null>(null);
  const [busy, setBusy] = useState<"save" | "mode" | "restart" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedWhileRunning, setSavedWhileRunning] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    if (!id || !instance) return;
    setError(null);
    setSavedWhileRunning(false);
    setName(instance.name);
    setRamMax(instance.ramMaxMb);
    Promise.all([api.getProperties(id), api.worldAccess(id)])
      .then(([p, acc]) => {
        const f = fromProps(p.values, instance.name);
        setInitial(f);
        setForm(f);
        setAccess(acc);
      })
      .catch((e) => setError(errorMessage(e)));
    api
      .systemInfo()
      .then((s) => setRamLimit(Math.max(ramBounds(s.totalMemMb).max, instance.ramMaxMb)))
      .catch(console.error);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const changes = useMemo(() => {
    if (!form || !initial) return {};
    const next = toProps(form);
    const prev = toProps(initial);
    return Object.fromEntries(Object.entries(next).filter(([k, v]) => prev[k] !== v));
  }, [form, initial]);
  const trimmed = name.trim();
  const nameValid = trimmed.length > 0 && trimmed.length <= MAX_NAME_LEN;
  const metaDirty = !!instance && (trimmed !== instance.name || ramMax !== instance.ramMaxMb);
  const dirty = Object.keys(changes).length > 0 || metaDirty;

  // "Tüm ayarlar"da kaydedilenler ortak forma da yansısın (aynı dosyayı düzenliyorlar).
  const prevTab = useRef(tab);
  useEffect(() => {
    const was = prevTab.current;
    prevTab.current = tab;
    if (!open || !id || !instance || was !== "properties" || tab === "properties") return;
    api
      .getProperties(id)
      .then((p) => {
        const f = fromProps(p.values, instance.name);
        setInitial(f);
        setForm((cur) => (cur && initial && JSON.stringify(cur) !== JSON.stringify(initial) ? cur : f));
      })
      .catch(() => {});
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    if (!id || !form || !instance) return;
    setBusy("save");
    setError(null);
    try {
      if (Object.keys(changes).length > 0) {
        await api.updateProperties(id, changes);
        setInitial(form);
      }
      const ramChanged = ramMax !== instance.ramMaxMb;
      if (metaDirty) {
        replaceInstance(
          await api.updateInstance(id, { name: trimmed, ramMinMb: ramMinFor(ramMax), ramMaxMb: ramMax }),
        );
      }
      setSavedWhileRunning(active && (Object.keys(changes).length > 0 || ramChanged));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const setOffline = async (offline: boolean) => {
    if (!id) return;
    setBusy("mode");
    setError(null);
    try {
      setAccess(await api.setOfflineMode(id, offline));
    } catch (e) {
      setError(errorMessage(e));
      api.worldAccess(id).then(setAccess).catch(() => {});
    } finally {
      setBusy(null);
    }
  };

  const restart = async () => {
    if (!id) return;
    setBusy("restart");
    try {
      await api.stopServer(id);
      await api.startServer(id);
      setSavedWhileRunning(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await api.deleteInstance(id);
      setConfirmDelete(false);
      openSheet(null);
      removeInstance(id);
    } catch (e) {
      setConfirmDelete(false);
      setError(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  };

  const formTab = FORM_TABS.includes(tab);

  const general = form && instance && (
    <>
      <section className={styles.section}>
        <Field label={a.worldName} htmlFor="world-name">
          <Input id="world-name" value={name} maxLength={MAX_NAME_LEN} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t.difficulty}>
          <PillTabs tabs={difficulties} active={form.difficulty} onChange={(v) => set("difficulty", v)} />
        </Field>
        <Field label={t.gamemode}>
          <PillTabs tabs={gamemodes} active={form.gamemode} onChange={(v) => set("gamemode", v)} />
        </Field>
        <Toggle checked={form.pvp} onChange={(v) => set("pvp", v)} label={t.pvp} description={t.pvpText} />
        <Slider
          label={t.maxPlayers}
          valueLabel={String(form.maxPlayers)}
          value={form.maxPlayers}
          min={1}
          max={30}
          step={1}
          onChange={(v) => set("maxPlayers", v)}
        />
        <Field label={t.motd}>
          <Input value={form.motd} maxLength={120} onChange={(e) => set("motd", e.target.value)} />
        </Field>
      </section>
      <section className={styles.section}>
        <Slider
          label={a.maxRam}
          valueLabel={formatRam(ramMax)}
          value={ramMax}
          min={RAM_MIN}
          max={ramLimit}
          step={RAM_STEP}
          onChange={setRamMax}
        />
        <p className={styles.hint}>
          {describeInstance(instance)} · Java {instance.javaMajor}+ · port {instance.port}
        </p>
      </section>
      <Card
        tone="danger"
        title={a.deleteWorld}
        description={active ? a.stopBeforeDelete : a.deleteText}
        actions={
          <Button variant="danger" size="sm" icon={Trash2} disabled={active} onClick={() => setConfirmDelete(true)}>
            {a.delete}
          </Button>
        }
      />
    </>
  );

  const performance = form && id && (
    <>
      <PerformanceSection
        id={id}
        view={form.viewDistance}
        sim={form.simDistance}
        onPreset={(view, sim) => setForm((f) => (f ? { ...f, viewDistance: view, simDistance: sim } : f))}
      />
      <section className={styles.section}>
        <Slider
          label={t.viewDistance}
          valueLabel={String(form.viewDistance)}
          value={form.viewDistance}
          min={2}
          max={32}
          step={1}
          onChange={(v) => set("viewDistance", v)}
        />
        <Slider
          label={t.simDistance}
          valueLabel={String(form.simDistance)}
          value={form.simDistance}
          min={2}
          max={32}
          step={1}
          onChange={(v) => set("simDistance", v)}
        />
      </section>
    </>
  );

  const accessTab = form && (
    <>
      {access && (
        <section className={styles.section}>
          <Toggle
            checked={access.offlineMode}
            disabled={busy !== null || active}
            onChange={setOffline}
            label={t.offline}
            description={active ? t.stopFirst : t.offlineText}
          />
          {access.offlineMode && (
            <p className={styles.warn}>
              <AlertTriangle size={15} aria-hidden />
              {t.offlineWarn}
            </p>
          )}
        </section>
      )}
      <section className={styles.section}>
        <Field label={t.port} hint={t.portHint}>
          <Input
            value={form.port}
            inputMode="numeric"
            maxLength={5}
            onChange={(e) => set("port", e.target.value.replace(/\D/g, ""))}
          />
        </Field>
      </section>
    </>
  );

  return (
    <Sheet
      open={open && !!instance}
      title={t.title}
      subtitle={instance?.name}
      onClose={() => openSheet(null)}
      width={700}
    >
      {instance && (
        <>
          <div className={styles.tabs}>
            <PillTabs tabs={tabs} active={tab} onChange={setTab} />
          </div>
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              className={styles.body}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {formTab ? (
                <div ref={fade} className={styles.scroll}>
                  {error && <p className={styles.error}>{error}</p>}
                  <AnimatePresence>
                    {savedWhileRunning && (
                      <motion.div
                        className={styles.restart}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={spring}
                      >
                        <span>{t.savedRestart}</span>
                        <Button
                          size="sm"
                          variant="primary"
                          icon={RotateCcw}
                          loading={busy === "restart"}
                          onClick={restart}
                        >
                          {t.restartNow}
                        </Button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {tab === "general" && general}
                  {tab === "performance" && performance}
                  {tab === "access" && accessTab}
                </div>
              ) : (
                <>
                  {tab === "properties" && <PropertiesTab key={instance.id} instance={instance} status={status} />}
                  {tab === "java" && (
                    <div className={styles.scroll}>
                      <JavaSection instance={instance} />
                    </div>
                  )}
                  {tab === "console" && <ConsoleTab id={instance.id} status={status} logs={server.logs} />}
                  {tab === "files" && <FilesTab instance={instance} />}
                </>
              )}
            </motion.div>
          </AnimatePresence>

          {formTab && form && (
            <footer className={styles.footer}>
              {active && dirty && <span className={styles.hint}>{t.appliesOnRestart}</span>}
              <Button
                variant="primary"
                disabled={!dirty || !nameValid}
                loading={busy === "save"}
                onClick={save}
              >
                {tt.common.save}
              </Button>
            </footer>
          )}

          {confirmDelete && (
            <Dialog
              title={a.deleteConfirm}
              actions={
                <>
                  <Button variant="ghost" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                    {tt.common.cancel}
                  </Button>
                  <Button variant="danger" loading={deleting} onClick={remove}>
                    {a.delete}
                  </Button>
                </>
              }
            >
              <p>{a.deleteBody(instance.name)}</p>
            </Dialog>
          )}
        </>
      )}
    </Sheet>
  );
}
