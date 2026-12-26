import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, useIsPresent } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { mediaUrl } from "../../lib/api";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import { IconButton } from "../../ui/IconButton";
import styles from "./Lightbox.module.css";

type Props = {
  /** Tam boy görseller (`media` yolları). */
  images: string[];
  /** Görsel başlıkları (boş olabilir). */
  captions: string[];
  index: number;
  title: string;
  onIndex: (n: number) => void;
  onClose: () => void;
};

/** Galerinin tam ekran görüntüleyicisi: oklar, ← → tuşları, Esc ve zemine tıklayınca kapanır. */
export function Lightbox({ images, captions, index, title, onIndex, onClose }: Props) {
  const tt = useT();
  const d = tt.discover;
  const m = useMotionRules();
  const present = useIsPresent();
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = images.length;
  const go = (step: number) => onIndex((index + step + total) % total);

  useEffect(() => {
    if (!present) return;
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => before?.focus?.();
  }, [present]);

  useEffect(() => {
    if (!present) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && total > 1) onIndex((index - 1 + total) % total);
      else if (e.key === "ArrowRight" && total > 1) onIndex((index + 1) % total);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, total, onIndex, onClose, present]);

  const caption = captions[index];
  return createPortal(
    <motion.div
      className={styles.backdrop}
      style={{ pointerEvents: present ? undefined : "none" }}
      {...m.backdrop}
      role="dialog"
      aria-modal={present || undefined}
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <IconButton ref={closeRef} className={styles.close} icon={X} label={tt.common.close} onClick={onClose} />
      <motion.figure className={styles.figure} {...m.window} onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className={styles.stage} onClick={(e) => e.target === e.currentTarget && onClose()}>
          <img key={images[index]} src={mediaUrl(images[index])} alt={caption || d.galleryImage(index + 1)} draggable={false} />
        </div>
        <figcaption>
          {caption && <span className={styles.caption}>{caption}</span>}
          {total > 1 && <span className={styles.count}>{d.galleryCount(index + 1, total)}</span>}
        </figcaption>
      </motion.figure>
      {total > 1 && (
        <>
          <IconButton className={styles.prev} icon={ChevronLeft} label={d.previous} onClick={() => go(-1)} />
          <IconButton className={styles.next} icon={ChevronRight} label={d.next} onClick={() => go(1)} />
        </>
      )}
    </motion.div>,
    document.body,
  );
}
