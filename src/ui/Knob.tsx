import styles from "./Toggle.module.css";

/** Anahtarın rayı ve topuzu (`Toggle`, `Switch`). Basılıyken topuz yana doğru uzar, bırakınca yayla kayar. */
export function Knob({ on }: { on: boolean }) {
  return (
    <span className={[styles.track, on && styles.on].filter(Boolean).join(" ")}>
      <span className={styles.knob} />
    </span>
  );
}
