import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { mediaUrl } from "../../lib/api";
import { useT } from "../../i18n";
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
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = images.length;
  const go = (step: number) => onIndex((index + step + total) % total);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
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
  }, [index, total, onIndex, onClose]);

  const caption = captions[index];
  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <IconButton ref={closeRef} className={styles.close} icon={X} label={tt.common.close} onClick={onClose} />
      <figure className={styles.figure} onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className={styles.stage} onClick={(e) => e.target === e.currentTarget && onClose()}>
          <img key={images[index]} src={mediaUrl(images[index])} alt={caption || d.galleryImage(index + 1)} draggable={false} />
        </div>
        <figcaption>
          {caption && <span className={styles.caption}>{caption}</span>}
          {total > 1 && <span className={styles.count}>{d.galleryCount(index + 1, total)}</span>}
        </figcaption>
      </figure>
      {total > 1 && (
        <>
          <IconButton className={styles.prev} icon={ChevronLeft} label={d.previous} onClick={() => go(-1)} />
          <IconButton className={styles.next} icon={ChevronRight} label={d.next} onClick={() => go(1)} />
        </>
      )}
    </div>,
    document.body,
  );
}
