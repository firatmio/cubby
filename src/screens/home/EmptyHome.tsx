import { motion } from "motion/react";
import { ArrowRight, LogIn, Plus } from "lucide-react";
import { useT } from "../../i18n";
import { useMotionRules } from "../../lib/motion";
import { useAppStore } from "../../store/appStore";
import { Button } from "../../ui/Button";
import styles from "./EmptyHome.module.css";

/** Hiç dünya yokken: ortada tek büyük "+" ve sağ altta aynı eylem. */
export function EmptyHome() {
  const setView = useAppStore((s) => s.setView);
  const openJoin = useAppStore((s) => s.openJoin);
  const t = useT().home;
  const m = useMotionRules();
  return (
    <div className={styles.empty}>
      <motion.div className={styles.center} variants={m.group} initial="hidden" animate="show">
        <motion.button
          type="button"
          className={styles.plus}
          aria-label={t.newWorld}
          variants={m.item}
          onClick={() => setView("setup")}
        >
          <Plus size={44} aria-hidden />
        </motion.button>
        <motion.h1 variants={m.item}>{t.emptyTitle}</motion.h1>
        <motion.p variants={m.item}>{t.emptyText}</motion.p>
      </motion.div>
      <div className={styles.action}>
        <Button size="lg" icon={LogIn} onClick={() => openJoin("")}>
          {t.joinFriend}
        </Button>
        <Button variant="primary" size="lg" icon={ArrowRight} iconRight onClick={() => setView("setup")}>
          {t.letsGo}
        </Button>
      </div>
    </div>
  );
}
