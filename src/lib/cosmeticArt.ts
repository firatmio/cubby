import { mediaUrl } from "./api";

/**
 * Skin, pelerin ve çerçeve görselleri uygulamanın içinde (site ile aynı dosyalar, `web/public/…`):
 * mağaza çevrimdışı da çizer. Sonradan siteye eklenen eşyanın görseli ise `catalog.rs` ile indirilir ve
 * `media://cosmetic/…` adresinden gelir. Katalogdaki `art` (`/skins/x.png`) buradaki adrese çevrilir.
 */
const FILES = import.meta.glob<string>(["../../web/public/skins/*.png", "../../web/public/capes/*.png", "../../web/public/frames/*.svg"], {
  eager: true,
  import: "default",
});

const BY_PATH = new Map(Object.entries(FILES).map(([file, url]) => [file.slice(file.indexOf("/public/") + 7), url]));

/** `/skins/sprout.png` → uygulamadaki adres: gömülü dosya, yoksa indirilmiş olan (geçersiz yolda null). */
export const artUrl = (art: string): string | null =>
  BY_PATH.get(art) ?? (/^\/(skins|capes)\/[a-z0-9-]{1,40}\.png$|^\/frames\/[a-z0-9-]{1,40}\.svg$/.test(art) ? mediaUrl(`cosmetic${art}`) : null);

const based = new Map<string, Promise<string>>();

/**
 * Hazır avatarlar yalnız kafa çizimi: 3B önizlemede gövde boş (siyah) kalmasın diye kafanın altına
 * sade bir gövde (gri tişört, koyu pantolon) eklenir. Tam skin'ler (yüklenen) olduğu gibi döner.
 */
export function withBody(url: string): Promise<string> {
  let p = based.get(url);
  if (p) return p;
  p = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext("2d");
      if (!ctx) return resolve(url);
      ctx.drawImage(img, 0, 0);
      const body = ctx.getImageData(16, 20, 8, 12).data;
      // Gövdesi çizilmiş skin'e dokunma.
      if (body.some((v, i) => i % 4 === 3 && v > 0)) return resolve(url);
      const fill = (x: number, y: number, w: number, h: number, color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
      };
      const skin = "#c9946a";
      // Gövde, kollar (sağ 40,16; sol 32,48), bacaklar (sağ 0,16; sol 16,48): üst bölge ve yanlar.
      fill(16, 16, 24, 16, "#5b6472");
      fill(40, 16, 16, 16, "#5b6472");
      fill(32, 48, 16, 16, "#5b6472");
      fill(40, 29, 16, 3, skin);
      fill(32, 61, 16, 3, skin);
      fill(44, 16, 4, 4, skin);
      fill(36, 48, 4, 4, skin);
      fill(0, 16, 16, 16, "#2e3440");
      fill(16, 48, 16, 16, "#2e3440");
      fill(0, 29, 16, 3, "#1c1f26");
      fill(16, 61, 16, 3, "#1c1f26");
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
  based.set(url, p);
  return p;
}
