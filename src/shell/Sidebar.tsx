import { createPortal } from "react-dom";
import { useEffect, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import {
  Compass,
  Gamepad2,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  ShoppingBag,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { mediaUrl, type Instance, type JoinedView } from "../lib/api";
import { kindLabel } from "../lib/format";
import { useT } from "../i18n";
import { joinKey, useAppStore, type Page, useServerLive } from "../store/appStore";
import { useFriends, useFriendsBadge } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { useSidebar } from "../store/sidebarStore";
import { Avatar } from "../ui/Avatar";
import { nameStyle } from "../ui/Cosmetic";
import { StatusDot } from "../ui/Badge";
import { useContextMenu, type MenuItem } from "../ui/menuStore";
import { CubbyLogo } from "../ui/CubbyLogo";
import { LoaderLogo } from "../ui/LoaderLogo";
import { useScrollFade } from "../ui/useScrollFade";
import { dragWindow } from "./TitleBar";
import { joinedMenu, worldMenu } from "./worldMenu";
import styles from "./Sidebar.module.css";

function NavItem({ page, icon: Icon, label, badge }: { page: Page; icon: LucideIcon; label: string; badge?: number }) {
  const active = useAppStore((s) => s.page === page && s.view === "home");
  const setPage = useAppStore((s) => s.setPage);
  return (
    <button
      type="button"
      className={styles.item}
      aria-current={active ? "page" : undefined}
      data-tip={label}
      onClick={() => setPage(page)}
    >
      <Icon size={17} aria-hidden />
      <span className={`${styles.itemLabel} ${styles.fade}`}>{label}</span>
      {!!badge && <span className={styles.badge}>{badge > 9 ? "9+" : badge}</span>}
    </button>
  );
}

/** Dünya satırı: küçük kapak (ya da tür logosu) ve durum noktası, ad ve alt satır. */
function Row({
  id,
  name,
  sub,
  thumb,
  status,
  friend,
  label,
  menu,
}: {
  id: string;
  name: string;
  sub: string;
  thumb: ReactNode;
  status: "running" | "starting" | "stopping" | "crashed" | null;
  friend?: boolean;
  label?: string;
  /** Sağ tık menüsü; açılırken kurulur (o anki duruma göre). */
  menu: () => MenuItem[][];
}) {
  const active = useAppStore((s) => s.selectedId === id && s.page === "play");
  const selected = useAppStore((s) => s.selectedId === id);
  const select = useAppStore((s) => s.select);
  const setPage = useAppStore((s) => s.setPage);
  const menuOpen = useContextMenu((s) => s.menu?.owner === id);
  return (
    <button
      type="button"
      className={styles.world}
      data-menu={menuOpen || undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        // Klavyeden (Shift+F10, menü tuşu) açılınca imleç yok: satırın yanında açılır.
        const r = e.currentTarget.getBoundingClientRect();
        const mouse = e.button === 2;
        useContextMenu.getState().open({
          x: mouse ? e.clientX : r.left + 24,
          y: mouse ? e.clientY : r.bottom,
          owner: id,
          label: name,
          header: { thumb, title: name, sub },
          groups: menu(),
        });
      }}
      aria-current={active ? "page" : undefined}
      data-selected={selected || undefined}
      aria-label={label}
      data-tip={`${name} · ${sub}`}
      onClick={() => {
        select(id);
        setPage("play");
      }}
    >
      <span className={styles.thumb}>
        {thumb}
        {friend && (
          <span className={styles.friendMark} aria-hidden>
            <Users size={9} />
          </span>
        )}
        {status && (
          <span className={styles.dot}>
            <StatusDot status={status} />
          </span>
        )}
      </span>
      <span className={`${styles.worldText} ${styles.fade}`}>
        <span className={styles.worldName}>{name}</span>
        <span className={styles.worldSub}>{sub}</span>
      </span>
    </button>
  );
}

function WorldRow({ instance }: { instance: Instance }) {
  const t = useT();
  const { status, players } = useServerLive(instance.id);
  const sub =
    status === "running"
      ? `${t.status.running} · ${t.sidebar.players(players.length)}`
      : status === "stopped"
        ? `${kindLabel(instance.loader)} · ${instance.mcVersion}`
        : t.status[status];
  return (
    <Row
      id={instance.id}
      name={instance.name}
      sub={sub}
      menu={() => worldMenu(instance)}
      status={status === "stopped" ? null : status}
      thumb={
        instance.cover ? (
          <img src={mediaUrl(`thumb/${instance.id}`, instance.cover.version)} alt="" className={styles.cover} draggable={false} />
        ) : (
          <LoaderLogo kind={instance.loader} size={20} />
        )
      }
    />
  );
}

function JoinedRow({ view }: { view: JoinedView }) {
  const t = useT();
  const online = view.status.reachable && view.status.running;
  return (
    <Row
      id={joinKey(view.world.id)}
      name={view.world.name}
      label={t.home.friendsWorldAria(view.world.name)}
      sub={online ? t.sidebar.reachable : t.sidebar.unreachable}
      status={online ? "running" : null}
      friend
      menu={() => joinedMenu(view)}
      thumb={
        view.world.cover ? (
          <img src={mediaUrl(`joinedthumb/${view.world.id}`, view.world.cover.version)} alt="" className={styles.cover} draggable={false} />
        ) : (
          <LoaderLogo kind={view.world.loader} size={20} />
        )
      }
    />
  );
}

function Profile() {
  const t = useT().sidebar;
  const account = useProfile((s) => s.state?.account ?? null);
  const openWelcome = useProfile((s) => s.openWelcome);
  const active = useAppStore((s) => s.page === "profile");
  const setPage = useAppStore((s) => s.setPage);
  if (!account) {
    return (
      <button type="button" className={styles.profile} data-tip={t.createProfile} onClick={() => openWelcome("create")}>
        <Avatar profile={null} size={30} />
        <span className={`${styles.worldText} ${styles.fade}`}>
          <span className={styles.worldName}>{t.noProfile}</span>
          <span className={styles.create}>{t.createProfile}</span>
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className={styles.profile}
      aria-current={active ? "page" : undefined}
      data-tip={`${account.displayName} · @${account.handle}`}
      onClick={() => setPage("profile")}
    >
      <Avatar profile={account} size={30} />
      <span className={`${styles.worldText} ${styles.fade}`}>
        <span className={styles.worldName} style={nameStyle(account.equipped)}>
          {account.displayName}
        </span>
        <span className={styles.worldSub}>@{account.handle}</span>
      </span>
    </button>
  );
}

/**
 * Sol kenar çubuğu: sayfalar, dünyalar (adlarıyla, durumlarıyla), yeni dünya ve katıl; altta
 * Ayarlar ve profil. Üst kısmından pencere sürüklenir.
 */
export function Sidebar() {
  const t = useT();
  const instances = useAppStore((s) => s.instances);
  const joined = useAppStore((s) => s.joined);
  const setView = useAppStore((s) => s.setView);
  const openJoin = useAppStore((s) => s.openJoin);
  const badge = useFriendsBadge();
  const hasAccount = useProfile((s) => !!s.state?.account);
  const load = useFriends((s) => s.load);
  const fade = useScrollFade<HTMLDivElement>();
  const mini = useSidebar((s) => s.mini);
  const toggle = useSidebar((s) => s.toggle);
  // Dar durumda adlar üzerine gelince sağda: liste kaydırılan bir kapta, ipucu onun dışında çizilir.
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null);
  const showTip = (e: MouseEvent | FocusEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!mini || !el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text: el.dataset.tip ?? "", top: r.top + r.height / 2 });
  };
  const menuOpen = useContextMenu((s) => s.menu !== null);
  useEffect(() => setTip(null), [mini, menuOpen]);
  const toggleLabel = `${mini ? t.sidebar.expand : t.sidebar.collapse} (Ctrl+B)`;

  // Açılışta döngünün son aldığı liste (döngü sonra `friends://changed` ile günceller).
  useEffect(() => {
    if (hasAccount) load(false).catch(console.error);
  }, [hasAccount, load]);

  return (
    <aside
      className={styles.side}
      aria-label={t.sidebar.label}
      data-mini={mini || undefined}
      onMouseOver={showTip}
      onFocus={showTip}
      onMouseLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
    >
      <div className={styles.brand} onMouseDown={dragWindow}>
        <span className={styles.logo}>
          <CubbyLogo />
        </span>
        <span className={styles.fade}>Cubby</span>
        <button
          type="button"
          className={styles.toggle}
          aria-label={toggleLabel}
          aria-expanded={!mini}
          data-tip={toggleLabel}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={toggle}
        >
          {mini ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}
        </button>
      </div>

      <nav className={styles.nav}>
        <NavItem page="play" icon={Gamepad2} label={t.pages.play} />
        <NavItem page="discover" icon={Compass} label={t.pages.discover} />
        <NavItem page="friends" icon={Users} label={t.friends.title} badge={badge} />
        <NavItem page="achievements" icon={Trophy} label={t.achievements.title} />
        <NavItem page="store" icon={ShoppingBag} label={t.store.title} />
      </nav>

      <div ref={fade} className={styles.worlds}>
        {instances.length > 0 && <div className={styles.heading}>{t.sidebar.worlds}</div>}
        {instances.map((i) => (
          <WorldRow key={i.id} instance={i} />
        ))}
        {joined.length > 0 && (
          // Dar çubukta yazılar söner; iki liste birden varsa aralarında ince bir çizgi kalır.
          <div className={styles.heading} data-divider={instances.length > 0 || undefined}>
            {t.sidebar.friendsWorlds}
          </div>
        )}
        {joined.map((j) => (
          <JoinedRow key={j.world.id} view={j} />
        ))}
        <div className={styles.add}>
          <button type="button" className={styles.addButton} data-tip={t.sidebar.newWorld} onClick={() => setView("setup")}>
            <Plus size={15} aria-hidden />
            <span className={styles.fade}>{t.sidebar.newWorld}</span>
          </button>
          <button type="button" className={styles.addButton} data-tip={t.sidebar.join} onClick={() => openJoin("")}>
            <LogIn size={15} aria-hidden />
            <span className={styles.fade}>{t.sidebar.join}</span>
          </button>
        </div>
      </div>

      <div className={styles.foot}>
        <NavItem page="settings" icon={Settings} label={t.sidebar.settings} />
        <Profile />
      </div>

      {tip &&
        !menuOpen &&
        createPortal(
          <div className={styles.tip} style={{ top: tip.top }} role="tooltip">
            {tip.text}
          </div>,
          document.body,
        )}
    </aside>
  );
}
