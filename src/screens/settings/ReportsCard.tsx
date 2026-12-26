import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useT } from "../../i18n";
import { api, type AppSettings } from "../../lib/api";
import { Card } from "../../ui/Card";
import { IconButton } from "../../ui/IconButton";
import { SettingBlock, SettingList, SettingRow } from "../../ui/SettingRow";
import { Switch } from "../../ui/Switch";

/** Ayarlar › Hakkında: hata raporu izni ve bize yazarken eklenecek rapor kodu. */
export function ReportsCard({ settings, save }: { settings: AppSettings; save: (s: AppSettings) => void }) {
  const t = useT().settings.reports;
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const on = settings.errorReports === true;

  useEffect(() => {
    if (on) api.reportCode().then(setCode).catch(console.error);
    else setCode(null);
  }, [on]);

  const copy = async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card title={t.title}>
      <SettingList>
        <SettingBlock>
          <SettingRow label={t.label} help={t.help}>
            <Switch checked={on} onChange={(errorReports) => save({ ...settings, errorReports })} label={t.label} />
          </SettingRow>
        </SettingBlock>
        {code && (
          <SettingBlock>
            <SettingRow label={t.code} help={t.codeHelp} detail={code}>
              <IconButton icon={copied ? Check : Copy} label={copied ? t.copied : t.copy} tipLive size="sm" variant="ghost" onClick={copy} />
            </SettingRow>
          </SettingBlock>
        )}
      </SettingList>
    </Card>
  );
}
