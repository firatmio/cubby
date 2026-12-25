import type { JoinedView, ServerStatus } from "./api";

/** Arkadaşının dünyasında asıl düğme: kopyayı indir, bekle, "Sen aç" ya da Oyna. */
export function joinedMain(view: JoinedView, localStatus: ServerStatus): "download" | "wait" | "open" | "play" {
  const sh = view.status.shared;
  const localActive = localStatus === "starting" || localStatus === "running" || localStatus === "stopping";
  if (sh?.member && !sh.local) return "download";
  if (sh?.waitingFor && !view.status.running) return "wait";
  if (sh?.member && sh.local && !sh.openBy && !view.status.running && !localActive) return "open";
  return "play";
}
