import { useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Marker, type Span } from "./Marker";
import styles from "./SideMenu.module.css";

type Item<T extends string> = { id: T; label: string; icon?: LucideIcon };

/** Sayfanın solundaki bölüm menüsü (Ayarlar, dünya sayfası): seçilinin zemini yeni bölüme kayar. */
export function SideMenu<T extends string>({
  label,
  groups,
  active,
  onChange,
}: {
  label: string;
  groups: { name?: string; items: Item<T>[] }[];
  active: T;
  onChange: (id: T) => void;
}) {
  const box = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<Span | null>(null);
  const rows = groups.map((g) => g.items.map((i) => i.label).join("|")).join("/");

  // Çizimden önce ölçülür, titremez; satırlar (hesap açılınca Cihazlar) ya da dil değişince yeniden.
  useLayoutEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row) setPos({ from: row.offsetTop, to: row.offsetTop + row.offsetHeight });
  }, [active, rows]);

  return (
    <nav ref={box} className={styles.menu} aria-label={label}>
      {pos && <Marker at={pos} axis="y" className={styles.mark} />}
      {groups.map((g, i) => (
        <div key={g.name ?? i} className={styles.group}>
          {g.name && <p className={styles.name}>{g.name}</p>}
          {g.items.map(({ id, label: text, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={styles.item}
              aria-current={id === active ? "page" : undefined}
              onClick={() => onChange(id)}
            >
              {Icon && <Icon size={16} aria-hidden />}
              {text}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
