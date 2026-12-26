import { useEffect, useState } from "react";
import { Download, ExternalLink, FolderOpen, Info, Laptop, Palette, Pickaxe, RotateCcw, UserRound, Users, type LucideIcon } from "lucide-react";
import { useLang, useT } from "../../i18n";
import { settingFrom, useMotion, type Bounce, type MotionSetting } from "../../lib/perf";
import { api, errorMessage, openExternal, pickExe, pickFolder, type AppSettings, type Launcher, type SettingsView } from "../../lib/api";
import { useAppStore, type SettingsSection } from "../../store/appStore";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Input } from "../../ui/Input";
import { PillTabs } from "../../ui/PillTabs";
import { Select } from "../../ui/Select";
import { PageLayout } from "../../ui/PageLayout";
import { Switch } from "../../ui/Switch";
import { IconButton } from "../../ui/IconButton";
import { CubbyLogo } from "../../ui/CubbyLogo";
import { SettingBlock, SettingList, SettingRow } from "../../ui/SettingRow";
import { useProfile } from "../../store/profileStore";
import { AccountCard } from "./AccountCard";
import { DevicesCard, ProfileCard } from "./ProfileCard";
import { DoctorCard } from "./DoctorCard";
import { ReportsCard } from "./ReportsCard";
import { SidebarStyles } from "./SidebarStyles";
import { UpdateCard } from "./UpdateCard";
import styles from "../instance/sections.module.css";
import own from "./SettingsPage.module.css";
import hero from "./UpdateCard.module.css";

type LangChoice = "auto" | "tr" | "en";

/** Bir launcher'ın yeri: satırın altında yol, sağda seç ve (elle seçildiyse) varsayılana dön. */
function LauncherPath({
  name,
  help,
  found,
  chosen,
  onChoose,
  onReset,
}: {
  name: string;
  help: string;
  found: string | null;
  chosen: boolean;
  onChoose: () => void;
  onReset: () => void;
}) {
  const t = useT().settings;
  return (
    <SettingBlock>
      <SettingRow label={name} help={help} detail={found ?? t.notFound}>
        {chosen && <IconButton icon={RotateCcw} label={t.reset} size="sm" variant="ghost" onClick={onReset} />}
        <Button size="sm" icon={FolderOpen} onClick={onChoose}>
          {t.choose}
        </Button>
      </SettingRow>
    </SettingBlock>
  );
}

/** Oyunu açan launcher ve oyun klasörü: otomatik ya da seçilen; Prism ya da TLauncher bulunamadıysa yeri seçilir. */
function LauncherCard({ view, save }: { view: SettingsView; save: (s: AppSettings) => Promise<void> }) {
  const t = useT().settings;
  const label = (l: Launcher | null) =>
    l === "prism"
      ? t.launcherPrism
      : l === "curseForge"
        ? t.launcherCurseForge
        : l === "modrinthApp"
          ? t.launcherModrinth
          : l === "tLauncher"
            ? t.launcherTL
            : l === "official"
              ? t.launcherOfficial
              : t.launcherNone;
  const choosePrism = async () => {
    const exe = await pickExe(t.prismPick);
    if (exe) await save({ ...view.settings, prismExe: exe, launcher: "prism" });
  };
  // Kenara alınan kendi modlar geri konunca ayar görünümü tazelenir (aynı ayarlarla kaydet).
  const restoreOwn = async () => {
    await api.restoreOwnMods().catch(() => 0);
    await save(view.settings);
  };
  const chooseCf = async () => {
    const exe = await pickExe(t.curseforgePick);
    if (exe) await save({ ...view.settings, curseforgeExe: exe, launcher: "curseForge" });
  };
  const chooseMr = async () => {
    const exe = await pickExe(t.modrinthPick);
    if (exe) await save({ ...view.settings, modrinthExe: exe, launcher: "modrinthApp" });
  };
  const chooseTl = async () => {
    const exe = await pickExe(t.tlauncherPick);
    if (exe) await save({ ...view.settings, tlauncherExe: exe, launcher: "tLauncher" });
  };
  const chooseDir = async () => {
    const dir = await pickFolder(t.mcFolderPick);
    if (dir) await save({ ...view.settings, minecraftDir: dir });
  };
  return (
    <Card title={t.launcherCard}>
      <SettingList>
        <SettingBlock>
          <SettingRow label={t.launcher} help={t.launcherText}>
            <Select
              className={own.select}
              aria-label={t.launcher}
              value={view.settings.launcher ?? "auto"}
              onChange={(v) => save({ ...view.settings, launcher: v === "auto" ? null : (v as Launcher) })}
              options={[
                { value: "auto", label: t.launcherAuto(label(view.activeLauncher)) },
                { value: "official", label: t.launcherOfficial },
                { value: "tLauncher", label: t.launcherTL },
                { value: "prism", label: t.launcherPrism },
                { value: "curseForge", label: t.launcherCurseForge },
                { value: "modrinthApp", label: t.launcherModrinth },
              ]}
            />
          </SettingRow>
        </SettingBlock>
        <LauncherPath
          name={t.launcherPrism}
          help={t.prismHelp}
          found={view.prismFound}
          chosen={!!view.settings.prismExe}
          onChoose={choosePrism}
          onReset={() => save({ ...view.settings, prismExe: null })}
        />
        <LauncherPath
          name={t.launcherTL}
          help={t.tlauncherHelp}
          found={view.tlauncherFound}
          chosen={!!view.settings.tlauncherExe}
          onChoose={chooseTl}
          onReset={() => save({ ...view.settings, tlauncherExe: null })}
        />
        <LauncherPath
          name={t.launcherCurseForge}
          help={t.curseforgeHelp}
          found={view.curseforgeFound ?? null}
          chosen={!!view.settings.curseforgeExe}
          onChoose={chooseCf}
          onReset={() => save({ ...view.settings, curseforgeExe: null })}
        />
        <LauncherPath
          name={t.launcherModrinth}
          help={t.modrinthHelp}
          found={view.modrinthFound ?? null}
          chosen={!!view.settings.modrinthExe}
          onChoose={chooseMr}
          onReset={() => save({ ...view.settings, modrinthExe: null })}
        />
        <SettingBlock>
          <SettingRow
            label={t.mcFolder}
            help={view.screenshotsFound ? t.mcFolderText : `${t.mcFolderText} ${t.noScreenshots}`}
            detail={view.minecraftDir ?? t.notFound}
          >
            {view.settings.minecraftDir && (
              <IconButton
                icon={RotateCcw}
                label={t.reset}
                size="sm"
                variant="ghost"
                onClick={() => save({ ...view.settings, minecraftDir: null })}
              />
            )}
            <Button size="sm" icon={FolderOpen} onClick={chooseDir}>
              {t.change}
            </Button>
          </SettingRow>
        </SettingBlock>
        {view.ownModsStashed > 0 && (
          <SettingBlock>
            <SettingRow label={t.ownMods} help={t.ownModsStashed(view.ownModsStashed)}>
              <Button size="sm" icon={RotateCcw} onClick={restoreOwn}>
                {t.restoreOwn}
              </Button>
            </SettingRow>
          </SettingBlock>
        )}
      </SettingList>
    </Card>
  );
}

/** Oyun: davet sayfasındaki ad, modları kendi Minecraft'ına kurma ve oyun içi Cubby. */
function GameCard({ view, save }: { view: SettingsView; save: (s: AppSettings) => Promise<void> }) {
  const t = useT().settings;
  const [value, setValue] = useState(view.settings.playerName ?? "");
  useEffect(() => setValue(view.settings.playerName ?? ""), [view.settings.playerName]);
  // Yazarken değil, çıkınca (ya da Enter'da) kaydedilir.
  const commit = () => {
    const name = value.trim() || null;
    if (name !== view.settings.playerName) void save({ ...view.settings, playerName: name });
  };
  return (
    <Card title={t.gameCard}>
      <SettingList>
        <SettingBlock>
          <SettingRow label={t.playerName} help={t.playerNameText}>
            <Input
              className={own.nameInput}
              value={value}
              maxLength={24}
              spellCheck={false}
              placeholder={t.playerNamePlaceholder(view.detectedPlayerName)}
              aria-label={t.playerName}
              onChange={(e) => setValue(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            />
          </SettingRow>
        </SettingBlock>
        <SettingBlock>
          <SettingRow label={t.clientSync} help={t.clientSyncText}>
            <Switch
              checked={view.settings.clientSync}
              onChange={(clientSync) => save({ ...view.settings, clientSync })}
              label={t.clientSync}
            />
          </SettingRow>
        </SettingBlock>
        <SettingBlock>
          <SettingRow label={t.inGame} help={t.inGameText}>
            <Switch checked={view.settings.inGame} onChange={(inGame) => save({ ...view.settings, inGame })} label={t.inGame} />
          </SettingRow>
        </SettingBlock>
      </SettingList>
    </Card>
  );
}

const WEB = "https://cubby.quacomes.com";
const SOURCE = "https://github.com/firatmio/cubby";
/** Cubby'nin Discord sunucusu (süresiz davet); sitedeki `DISCORD_URL` ile aynı. */
const DISCORD = "https://discord.gg/ghRw8YHwfH";
const CONTACT = "firattunaarslan@gmail.com";

const ICONS: Record<SettingsSection, LucideIcon> = {
  account: UserRound,
  devices: Laptop,
  friends: Users,
  minecraft: Pickaxe,
  appearance: Palette,
  updates: Download,
  about: Info,
};

/** Sürüm, bağlantılar ve lisans. */
function About() {
  const t = useT().settings;
  const tour = useT().tour;
  const openTour = useProfile((s) => s.openTour);
  const version = useAppStore((s) => s.update?.current ?? null);
  const links: { label: string; detail: string; url: string }[] = [
    { label: t.website, detail: WEB.replace("https://", ""), url: WEB },
    { label: t.source, detail: SOURCE.replace("https://", ""), url: SOURCE },
    { label: t.privacy, detail: `${WEB.replace("https://", "")}/privacy`, url: `${WEB}/privacy` },
    { label: "Discord", detail: DISCORD.replace("https://", ""), url: DISCORD },
    { label: t.contact, detail: CONTACT, url: `mailto:${CONTACT}` },
  ];
  return (
    <Card title={t.sections.about}>
      <div className={hero.hero}>
        <span className={hero.mark}>
          <CubbyLogo size={34} />
        </span>
        <div className={hero.who}>
          <div className={hero.version}>
            Cubby
            {version && <span className={own.aboutVersion}>{t.version(version)}</span>}
          </div>
          <p className={own.about}>{t.aboutText}</p>
        </div>
      </div>
      <div>
        <SettingBlock>
          <SettingRow label={tour.settingsRow} detail={tour.settingsDetail}>
            <Button size="sm" variant="secondary" onClick={openTour}>
              {tour.settingsShow}
            </Button>
          </SettingRow>
        </SettingBlock>
        {links.map((l) => (
          <SettingBlock key={l.url}>
            <SettingRow label={l.label} detail={l.detail}>
              <IconButton icon={ExternalLink} label={l.label} size="sm" variant="ghost" onClick={() => openExternal(l.url)} />
            </SettingRow>
          </SettingBlock>
        ))}
      </div>
      <p className={own.legal}>
        {t.license} {t.notAffiliated}
      </p>
    </Card>
  );
}

/**
 * Ayarlar sayfası: solda bölümler (Hesap, Arkadaşlar, Minecraft, Görünüm, Güncellemeler, Hakkında),
 * sağda seçili bölümün kartları.
 */
export function SettingsPage() {
  const open = useAppStore((s) => s.page === "settings" && s.view === "home");
  const section = useAppStore((s) => s.settingsSection);
  const openSettings = useAppStore((s) => s.openSettings);
  const [view, setView] = useState<SettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const setLang = useLang((s) => s.setLang);
  const setMotion = useMotion((s) => s.setSetting);
  const motionOff = useMotion((s) => s.detected === "off");
  const springy = useMotion((s) => s.level === "full");
  const bounce = useMotion((s) => s.bounce);
  const setBounce = useMotion((s) => s.setBounce);
  const hasAccount = useProfile((s) => !!s.state?.account);

  useEffect(() => {
    if (!open) return;
    setError(null);
    api.getSettings().then(setView).catch((e) => setError(errorMessage(e)));
  }, [open]);

  const save = async (settings: AppSettings) => {
    setError(null);
    try {
      const v = await api.updateSettings(settings);
      setView(v);
      setLang(v.language);
      setMotion(settingFrom(v.settings.animations));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const sections: SettingsSection[] = [
    "account",
    ...(hasAccount ? (["devices", "friends"] as const) : []),
    "minecraft",
    "appearance",
    "updates",
    "about",
  ];
  // Hesap silinince (ya da çıkış yapılınca) Cihazlar ve Arkadaşlar bölümleri kalkar.
  const current = sections.includes(section) ? section : "account";

  const aside = sections.map((id) => {
    const Icon = ICONS[id];
    return (
      <button
        key={id}
        type="button"
        className={own.navItem}
        aria-current={id === current ? "page" : undefined}
        onClick={() => openSettings(id)}
      >
        <Icon size={16} aria-hidden />
        {t.settings.sections[id]}
      </button>
    );
  });

  return (
    <PageLayout title={t.settings.title} aside={aside}>
      {view && (
        <div className={styles.stack} key={current}>
          {current === "account" && <ProfileCard />}
          {current === "devices" && <DevicesCard />}

          {current === "friends" && (
            <Card title={t.friends.settingsTitle}>
              <SettingList>
                <SettingBlock>
                  <SettingRow label={t.friends.invisible} help={t.friends.invisibleText}>
                    <Switch
                      checked={!!view.settings.invisible}
                      onChange={(invisible) => save({ ...view.settings, invisible })}
                      label={t.friends.invisible}
                    />
                  </SettingRow>
                </SettingBlock>
                <SettingBlock>
                  <SettingRow label={t.friends.notifications} help={t.friends.notificationsText}>
                    <Switch
                      checked={view.settings.friendNotifications ?? true}
                      onChange={(friendNotifications) => save({ ...view.settings, friendNotifications })}
                      label={t.friends.notifications}
                    />
                  </SettingRow>
                </SettingBlock>
              </SettingList>
            </Card>
          )}

          {current === "minecraft" && (
            <>
              <AccountCard />
              <GameCard view={view} save={save} />
              <LauncherCard view={view} save={save} />
            </>
          )}

          {current === "appearance" && (
            <Card title={t.settings.sections.appearance}>
              <SettingList>
                <SettingBlock>
                  <SettingRow label={t.settings.language} help={t.settings.languageText}>
                    <PillTabs<LangChoice>
                      tabs={[
                        { id: "auto", label: t.settings.langAuto },
                        { id: "tr", label: "Türkçe" },
                        { id: "en", label: "English" },
                      ]}
                      active={view.settings.language ?? "auto"}
                      onChange={(c) => save({ ...view.settings, language: c === "auto" ? null : c })}
                    />
                  </SettingRow>
                </SettingBlock>
                <SettingBlock>
                  <SettingRow label={t.motion.title} help={motionOff ? t.motion.offNote : t.motion.text}>
                    <PillTabs<MotionSetting>
                      tabs={[
                        { id: "auto", label: t.motion.auto },
                        { id: "full", label: t.motion.full },
                        { id: "simple", label: t.motion.simple },
                      ]}
                      active={settingFrom(view.settings.animations)}
                      onChange={(c) => save({ ...view.settings, animations: c === "auto" ? null : c })}
                    />
                  </SettingRow>
                </SettingBlock>
                <SettingBlock>
                  <SettingRow
                    label={t.motion.bounce}
                    help={t.motion.bounceText}
                    detail={springy ? undefined : t.motion.bounceOff}
                    muted={!springy}
                  >
                    <PillTabs<Bounce>
                      tabs={[
                        { id: "calm", label: t.motion.calm },
                        { id: "balanced", label: t.motion.balanced },
                        { id: "lively", label: t.motion.lively },
                      ]}
                      active={bounce}
                      onChange={setBounce}
                      disabled={!springy}
                    />
                  </SettingRow>
                </SettingBlock>
                <SettingBlock>
                  <SettingRow label={t.sidebar.style} help={t.sidebar.styleText}>
                    <SidebarStyles />
                  </SettingRow>
                </SettingBlock>
                <SettingBlock>
                  <SettingRow label={t.settings.screenshots} help={t.settings.screenshotsText}>
                    <Switch
                      checked={view.settings.useScreenshots}
                      onChange={(useScreenshots) => save({ ...view.settings, useScreenshots })}
                      label={t.settings.screenshots}
                    />
                  </SettingRow>
                </SettingBlock>
              </SettingList>
            </Card>
          )}

          {current === "updates" && <UpdateCard settings={view.settings} save={save} />}

          {current === "about" && (
            <>
              <DoctorCard />
              <ReportsCard settings={view.settings} save={save} />
              <About />
            </>
          )}

          {error && <p className={styles.error}>{error}</p>}
        </div>
      )}
      {!view && error && <p className={styles.error}>{error}</p>}
    </PageLayout>
  );
}
