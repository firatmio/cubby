import {
  Copy,
  FolderOpen,
  Hourglass,
  ImageIcon,
  ListPlus,
  LogIn,
  Play,
  Power,
  Download,
  RefreshCw,
  Send,
  Settings2,
  Square,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { getT } from "../i18n";
import { api, type Instance, type JoinedView } from "../lib/api";
import { formatCode } from "../lib/inviteCode";
import { canSolo, loadStartMode, type StartMode } from "../lib/startMode";
import { joinedMain } from "../lib/joinedMain";
import { joinKey, useAppStore, type SheetName } from "../store/appStore";
import type { MenuItem } from "../ui/menuStore";

const copyCode = (code: string): MenuItem => ({
  label: getT().contextMenu.copyInvite,
  icon: Copy,
  done: getT().common.copied,
  onSelect: () => navigator.clipboard.writeText(code),
});

/**
 * Kendi dünyanın menüsü. Başlat/Durdur gibi eylemler dünyayı Oyna'da açar ve oradaki düğmeye
 * bırakılır (`requestWorld`): EULA, Java ve hata mesajları tek yerde kalır.
 */
export function worldMenu(instance: Instance): MenuItem[][] {
  const tt = getT();
  const t = tt.home;
  const { id } = instance;
  const st = useAppStore.getState();
  const status = st.servers[id]?.status ?? "stopped";
  const active = status === "starting" || status === "running" || status === "stopping";
  const request = st.requestWorld;
  const sheet = (name: SheetName) => () => {
    st.select(id);
    st.setPage("play");
    if (name === "world") st.openWorld();
    else st.openSheet(name);
  };

  const start: Record<StartMode, MenuItem> = {
    join: { label: t.startAndJoin, icon: LogIn, onSelect: () => request(id, "join") },
    start: { label: t.start, icon: Play, onSelect: () => request(id, "start") },
    solo: { label: t.playSolo, icon: User, onSelect: () => request(id, "solo") },
  };
  const mode = loadStartMode(instance);
  const run: MenuItem[] = active
    ? [
        {
          label: status === "stopping" ? t.stopping : t.stop,
          icon: Square,
          disabled: status === "stopping",
          onSelect: () => request(id, "stop"),
        },
      ]
    : instance.shared
      ? // Ortak dünya bir arkadaşta açık olabilir: açmak mı katılmak mı, Oyna karar verir.
        [{ label: tt.joined.play, icon: Play, primary: true, onSelect: () => request(id, "join") }]
      : [
          { ...start[mode], primary: true },
          ...(["join", "start", "solo"] as const)
            .filter((m) => m !== mode && (m !== "solo" || canSolo(instance)))
            .map((m) => start[m]),
        ];

  const code = instance.shortInvite?.code;
  return [
    run,
    [
      code ? copyCode(formatCode(code)) : { label: t.inviteShort, icon: Send, onSelect: sheet("connection") },
      { label: t.players, icon: Users, onSelect: sheet("players") },
      { label: t.worldSettings, icon: Settings2, onSelect: sheet("world") },
      { label: t.cover, icon: ImageIcon, onSelect: sheet("cover") },
      { label: tt.contextMenu.openFolder, icon: FolderOpen, onSelect: () => void api.openInstanceDir(id).catch(console.error) },
    ],
    [{ label: tt.contextMenu.deleteWorld, icon: Trash2, danger: true, disabled: active, onSelect: () => request(id, "delete") }],
  ];
}

/** Arkadaşının dünyasının menüsü. */
export function joinedMenu(view: JoinedView): MenuItem[][] {
  const tt = getT();
  const st = useAppStore.getState();
  const id = joinKey(view.world.id);
  const local = view.status.shared?.local;
  const main = joinedMain(view, (local && st.servers[local]?.status) || "stopped");
  const waitingFor = view.status.shared?.waitingFor ?? "";
  const first: MenuItem = {
    download: { label: tt.shared.download, icon: Download },
    wait: { label: tt.shared.waitShort(waitingFor), icon: Hourglass, disabled: true },
    open: { label: tt.shared.youOpen, icon: Power },
    play: { label: tt.joined.play, icon: Play },
  }[main] as MenuItem;
  const code = view.world.code;
  return [
    [{ ...first, primary: main !== "wait", onSelect: () => st.requestWorld(id, "play") }],
    [
      ...(code ? [copyCode(code)] : []),
      { label: tt.joined.refresh, icon: RefreshCw, onSelect: () => st.requestWorld(id, "refresh") },
      { label: tt.contextMenu.readd, icon: ListPlus, onSelect: () => st.requestWorld(id, "readd") },
    ],
    [{ label: tt.contextMenu.removeJoined, icon: Trash2, danger: true, onSelect: () => st.requestWorld(id, "remove") }],
  ];
}
