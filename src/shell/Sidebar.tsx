import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { motion } from "motion/react";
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
import { seatNow, useMotionRules } from "../lib/motion";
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
import { MarkLayer, TrayMark, useSidebarMark } from "./SidebarMarks";
import { dragWindow } from "./TitleBar";
import { UpdateRow } from "./Update";
import { joinedMenu, worldMenu } from "./worldMenu";
import styles from "./Sidebar.module.css";

/** Satırın adı işaretler için (`useSidebarMark`). */
const pageRow = (page: Page) => `page:${page}`;
const worldRow = (id: string) => `world:${id}`;

/** `cell`: Raf'ta tepsideki sırası; adı görünmez, ipucunda ve ekran okuyucuda kalır. */
function NavItem({
  page,
  icon: Icon,
  label,
  badge,
  on,
  cell,
}: {
  page: Page;
  icon: LucideIcon;
  label: string;
  badge?: number;
  /** İşaret bu satırda (Yuva'da Oyna'nın yerine dünyanın satırı işaretlidir). */
  on: boolean;
  cell?: number;
}) {
  const active = useAppStore((s) => s.page === page && s.view === "home");
  const setPage = useAppStore((s) => s.setPage);
  const mini = useSidebar((s) => s.mini);
  const tray = cell !== undefined;
  return (
    <button
      type="button"
      className={tray ? styles.cell : styles.item}
      style={tray ? ({ "--i": cell } as CSSProperties) : undefined}
      aria-current={active ? "page" : undefined}
      aria-label={tray ? (badge ? `${label} (${badge})` : label) : undefined}
      data-row={pageRow(page)}
      data-on={on || undefined}
      data-tip={mini || tray ? label : undefined}
      onClick={() => setPage(page)}
    >
      <Icon size={17} aria-hidden />
      {!tray && <span className={`${styles.itemLabel} ${styles.fade}`}>{label}</span>}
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
  const mini = useSidebar((s) => s.mini);
  return (
    <button
      type="button"
      className={styles.world}
      data-row={worldRow(id)}
      data-on={active || undefined}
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
      data-tip={mini ? `${name} · ${sub}` : undefined}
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

/** Raf'ta kapaklar büyüktür; logo da onunla büyür (dar çubukta CSS küçültür). */
const useLogoSize = () => (useSidebar((s) => s.style) === "shelf" ? 26 : 20);

function WorldRow({ instance }: { instance: Instance }) {
  const logo = useLogoSize();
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
          <LoaderLogo kind={instance.loader} size={logo} className={styles.kind} />
        )
      }
    />
  );
}

function JoinedRow({ view }: { view: JoinedView }) {
  const logo = useLogoSize();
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
          <LoaderLogo kind={view.world.loader} size={logo} className={styles.kind} />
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
  const mini = useSidebar((s) => s.mini);
  const setPage = useAppStore((s) => s.setPage);
  const size = useSidebar((s) => s.style) === "shelf" ? 40 : 30;
  if (!account) {
    return (
      <button
        type="button"
        className={styles.profile}
        data-row={pageRow("profile")}
        data-tip={mini ? t.createProfile : undefined}
        onClick={() => openWelcome("create")}
      >
        <span className={styles.face}>
          <Avatar profile={null} size={size} />
        </span>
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
      data-row={pageRow("profile")}
      data-on={active || undefined}
      aria-current={active ? "page" : undefined}
      data-tip={mini ? `${account.displayName} · @${account.handle}` : undefined}
      onClick={() => setPage("profile")}
    >
      <span className={styles.face}>
        <Avatar profile={account} size={size} />
      </span>
      <span className={`${styles.worldText} ${styles.fade}`}>
        <span className={styles.worldName} style={nameStyle(account.equipped)}>
          {account.displayName}
        </span>
        <span className={styles.worldSub}>@{account.handle}</span>
      </span>
    </button>
  );
}

/** Üstteki sayfalar, sırasıyla (Raf'ta tepsinin gözleri). */
const TOP: { page: Page; icon: LucideIcon }[] = [
  { page: "play", icon: Gamepad2 },
  { page: "discover", icon: Compass },
  { page: "friends", icon: Users },
  { page: "achievements", icon: Trophy },
  { page: "store", icon: ShoppingBag },
];

/**
 * Sol kenar çubuğu: sayfalar, dünyalar (adlarıyla, durumlarıyla), yeni dünya ve katıl; altta
 * bekleyen güncelleme, Ayarlar ve profil. Üst kısmından pencere sürüklenir.
 *
 * Üç görünümü var (`sidebarStore`). Seçimi satırlar değil, arkalarında kayan işaret gösterir:
 * Raf'ta tepside sayfa + listede dünya, Yuva'da tek satır, Çizgi'de sayfa ve dünya.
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
  const m = useMotionRules();
  const mini = useSidebar((s) => s.mini);
  const toggle = useSidebar((s) => s.toggle);
  const style = useSidebar((s) => s.style);
  const page = useAppStore((s) => s.page);
  const world = useAppStore((s) =>
    s.instances.some((i) => i.id === s.selectedId) || s.joined.some((j) => joinKey(j.world.id) === s.selectedId) ? s.selectedId : null,
  );
  const side = useRef<HTMLElement>(null);
  const toggleLabel = `${mini ? t.sidebar.expand : t.sidebar.collapse} (Ctrl+B)`;

  // Açılışta döngünün son aldığı liste (döngü sonra `friends://changed` ile günceller).
  useEffect(() => {
    if (hasAccount) load(false).catch(console.error);
  }, [hasAccount, load]);

  // Görünüm değişince satırlar yeni yerlerine sırayla oturur (ilk çizimde değil).
  const drawn = useRef(style);
  useLayoutEffect(() => {
    if (drawn.current === style) return;
    drawn.current = style;
    if (!side.current) return;
    // Satırların boyu değişti: seçili dünya listenin dışında kalmasın.
    side.current.querySelector("[data-rows] [data-on]")?.scrollIntoView({ block: "nearest", behavior: "instant" });
    seatNow(side.current.querySelectorAll("[data-row], [data-seat]"));
  }, [style]);

  const labels: Partial<Record<Page, string>> = {
    play: t.pages.play,
    discover: t.pages.discover,
    friends: t.friends.title,
    achievements: t.achievements.title,
    store: t.store.title,
  };
  const shelf = style === "shelf";
  const worldOn = page === "play" && world ? worldRow(world) : null;
  const cell = TOP.findIndex((x) => x.page === page);
  // Çizgi'de iki işaret var: sayfa ve dünya. Ötekilerde tek (Raf'ta sayfanınki tepsidedir).
  const line = style === "line";
  const main = useSidebarMark(side, worldOn ?? (line || (shelf && cell >= 0) ? null : pageRow(page)), line);
  const second = useSidebarMark(side, line ? pageRow(page) : null, line);
  const pageOn = (p: Page) => page === p && !(style === "nook" && p === "play" && worldOn);

  return (
    <motion.aside
      ref={side}
      className={styles.side}
      aria-label={t.sidebar.label}
      data-style={style}
      data-mini={mini || undefined}
      data-tip-side="right"
      {...m.panel("-100%")}
    >
      <MarkLayer at={main.over} />
      <MarkLayer at={second.over} />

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

      <nav className={shelf ? styles.tray : styles.nav} data-tip-side={shelf && !mini ? "bottom" : undefined}>
        {shelf && <TrayMark index={cell < 0 ? null : cell} />}
        {TOP.map((x, i) => (
          <NavItem
            key={x.page}
            page={x.page}
            icon={x.icon}
            label={labels[x.page] ?? ""}
            badge={x.page === "friends" ? badge : undefined}
            on={pageOn(x.page)}
            cell={shelf ? i : undefined}
          />
        ))}
      </nav>

      <div ref={fade} className={styles.worlds} data-rows>
        <MarkLayer at={main.inside} />
        <MarkLayer at={second.inside} />
        {instances.length > 0 && <div className={styles.heading} data-seat>{t.sidebar.worlds}</div>}
        {instances.map((i) => (
          <WorldRow key={i.id} instance={i} />
        ))}
        {joined.length > 0 && (
          // Dar çubukta yazılar söner; iki liste birden varsa aralarında ince bir çizgi kalır.
          <div className={styles.heading} data-seat data-divider={instances.length > 0 || undefined}>
            {t.sidebar.friendsWorlds}
          </div>
        )}
        {joined.map((j) => (
          <JoinedRow key={j.world.id} view={j} />
        ))}
        <div className={styles.add}>
          <button type="button" className={styles.addButton} data-seat data-tip={mini ? t.sidebar.newWorld : undefined} onClick={() => setView("setup")}>
            <Plus size={15} aria-hidden />
            <span className={styles.fade}>{t.sidebar.newWorld}</span>
          </button>
          <button type="button" className={styles.addButton} data-seat data-tip={mini ? t.sidebar.join : undefined} onClick={() => openJoin("")}>
            <LogIn size={15} aria-hidden />
            <span className={styles.fade}>{t.sidebar.join}</span>
          </button>
        </div>
      </div>

      <div className={styles.foot}>
        <UpdateRow mini={mini} />
        <NavItem page="settings" icon={Settings} label={t.sidebar.settings} on={pageOn("settings")} />
        <Profile />
      </div>
    </motion.aside>
  );
}
