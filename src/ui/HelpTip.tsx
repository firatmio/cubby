import styles from "./HelpTip.module.css";

/** Soru işareti; açıklaması üzerine gelince ya da klavyeyle odaklanınca yanında açılır (`TipHost`). */
export function HelpTip({ text, label }: { text: string; label?: string }) {
  return (
    <button type="button" className={styles.button} aria-label={label ?? text} data-tip={text} data-tip-side="right" data-tip-now>
      ?
    </button>
  );
}
