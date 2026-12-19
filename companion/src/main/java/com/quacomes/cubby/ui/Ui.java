package com.quacomes.cubby.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.resources.Identifier;
import org.jspecify.annotations.Nullable;

/** Cubby'nin görünümü: renkler, yazı tipi ve yuvarlak köşeli şekiller. */
public final class Ui {
	// tokens.css ile aynı
	public static final int BG = 0xF0202020;
	public static final int SURFACE = 0xFF2B2B2B;
	public static final int SURFACE_2 = 0xFF333333;
	public static final int SURFACE_3 = 0xFF3D3D3D;
	public static final int TEXT = 0xFFF2F2F2;
	public static final int TEXT_2 = 0xFFA0A0A0;
	public static final int TEXT_3 = 0xFF6B6B6B;
	public static final int ACCENT = 0xFF6CC04A;
	public static final int DANGER = 0xFFFF6B6B;
	public static final int DANGER_SOFT = 0x40E5484D;
	public static final int GLASS = solid(0xB81C1C1E);
	public static final int GLASS_HOVER = solid(0xD0343436);
	public static final int LINE = solid(0x1FFFFFFF);

	/**
	 * Yazı türleri. Minecraft TTF harflerini bir kez belirli bir çözünürlükte çizip en yakın piksel
	 * yöntemiyle ölçekler; çözünürlük arayüz ölçeğine birebir denk gelmezse harfler kırılır. Bu yüzden
	 * her tür için 1–6 ölçekli ayrı tanım var ({@code font/<tür>-<ölçek>.json}) ve o anki ölçek seçilir.
	 */
	/**
	 * Oyunun kendi yazısını kullan (deneme: Cubby görünümü Minecraft'la harmanlanıyor).
	 * {@code CUBBY_FONT=inter} ile Inter'e dönülür.
	 */
	private static final boolean MC_FONT = !"inter".equals(System.getenv("CUBBY_FONT"));
	private static final String REGULAR = "ui";
	private static final String BOLD = "bold";
	/** 12 piksel kalın: panel başlıkları. */
	private static final String HEADING = "heading";
	/** 24 piksel kalın: ana menüdeki dünya adı. */
	private static final String DISPLAY = "display";

	private Ui() {
	}

	public static Font font() {
		return Minecraft.getInstance().font;
	}

	private static FontDescription face(String kind) {
		return new FontDescription.Resource(Identifier.fromNamespaceAndPath("cubby", kind + "-" + Math.min(6, scale())));
	}

	private static MutableComponent styled(MutableComponent c, String kind) {
		return c.withStyle(st -> st.withFont(face(kind)));
	}

	public static MutableComponent text(String s) {
		return styled(Component.literal(s), REGULAR);
	}

	public static MutableComponent bold(String s) {
		return styled(Component.literal(s), BOLD);
	}

	/** Panel başlığı (12 piksel). */
	public static MutableComponent heading(String s) {
		return styled(Component.literal(s), HEADING);
	}

	public static MutableComponent trHeading(String key) {
		return styled(Component.translatable(key), HEADING);
	}

	/** Büyük başlık (24 piksel). */
	public static MutableComponent display(String s) {
		return styled(Component.literal(s), DISPLAY);
	}

	/** Oyunun çeviri dosyasından (assets/cubby/lang). */
	public static MutableComponent tr(String key, Object... args) {
		return styled(Component.translatable(key, args), REGULAR);
	}

	public static MutableComponent trBold(String key, Object... args) {
		return styled(Component.translatable(key, args), BOLD);
	}

	/**
	 * Yazıyı o anki ölçeğin yazı tipine getirir. Oyunun kendi yazısıyla gelen (düğme etiketleri)
	 * Cubby yazısına çevrilir; daha önce başka ölçekte hazırlanmış Cubby yazısı da güncellenir
	 * (pencere boyutu değişince).
	 */
	public static MutableComponent restyle(Component c, boolean bold) {
		return c.copy().withStyle(st -> {
			FontDescription f = st.getFont();
			String kind = f == FontDescription.DEFAULT ? (bold ? BOLD : null) : kindOf(f);
			if (kind == null) {
				return st;
			}
			if (MC_FONT) {
				// Oyunun kendi yazısı; kalın türler oyunun kalın biçimiyle.
				return st.withFont(FontDescription.DEFAULT).withBold(!kind.equals(REGULAR));
			}
			return st.withFont(face(kind));
		});
	}

	/** {@code cubby:<tür>-<ölçek>} yazı tipinin türü; Cubby'nin değilse null. */
	private static @Nullable String kindOf(FontDescription f) {
		if (f instanceof FontDescription.Resource(Identifier id) && id.getNamespace().equals("cubby")) {
			String path = id.getPath();
			int dash = path.lastIndexOf('-');
			return dash > 0 ? path.substring(0, dash) : path;
		}
		return null;
	}

	/**
	 * Oyunun yazısı 8 piksellik tek boy: başlıklar büyütülerek çizilir. Büyütme ekran pikseline
	 * tam oturacak şekilde yuvarlanır ki harfler keskin kalsın.
	 */
	private static float mcScale(Component c) {
		if (!MC_FONT) {
			return 1.0F;
		}
		String kind = kindOf(c.getStyle().getFont());
		float want = HEADING.equals(kind) ? 1.5F : DISPLAY.equals(kind) ? 3.0F : 1.0F;
		if (want == 1.0F) {
			return 1.0F;
		}
		int s = scale();
		return Math.max(1, Math.round(want * s)) / (float) s;
	}

	/** Oyunun yazısında açık renkli yazıya oyundaki gibi gölge; koyu yazıya (açık zeminde) gölge yok. */
	private static boolean shadow(int color) {
		if (!MC_FONT) {
			return false;
		}
		int r = color >> 16 & 0xFF;
		int gr = color >> 8 & 0xFF;
		int b = color & 0xFF;
		return r * 3 + gr * 6 + b > 0x50 * 10;
	}

	private static Component current(Component c) {
		return restyle(c, false);
	}

	public static int width(Component c) {
		return (int) Math.ceil(font().width(current(c)) * mcScale(c));
	}

	public static void draw(GuiGraphicsExtractor g, Component c, int x, int y, int color) {
		float k = mcScale(c);
		if (k != 1.0F) {
			drawScaled(g, current(c), x, y, k, color);
			return;
		}
		g.text(font(), current(c), x, y, color, shadow(color));
	}

	public static void drawCentered(GuiGraphicsExtractor g, Component c, int cx, int y, int color) {
		draw(g, c, cx - width(c) / 2, y, color);
	}

	/** Ölçekli yazı (başlıklar). */
	public static void drawScaled(GuiGraphicsExtractor g, Component c, int x, int y, float scale, int color) {
		g.pose().pushMatrix();
		g.pose().translate(x, y);
		g.pose().scale(scale, scale);
		g.text(font(), c, 0, 0, color, shadow(color));
		g.pose().popMatrix();
	}

	/** Sığmazsa sonu "…" ile kısaltılır. */
	public static Component fit(Component c, int max) {
		if (width(c) <= max) {
			return c;
		}
		String s = c.getString();
		while (!s.isEmpty() && width(Component.literal(s + "…").withStyle(c.getStyle())) > max) {
			s = s.substring(0, s.length() - 1);
		}
		return Component.literal(s + "…").withStyle(c.getStyle());
	}

	private static int scale() {
		return Math.max(1, Minecraft.getInstance().getWindow().getGuiScale());
	}

	/**
	 * Yuvarlak köşeli dikdörtgen. Köşeler ekran pikseliyle çizilir (arayüz ölçeğinden bağımsız
	 * yumuşak görünsün diye).
	 */
	public static void rect(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int color) {
		if (w <= 0 || h <= 0) {
			return;
		}
		int s = scale();
		rectPx(g, x * s, y * s, w * s, h * s, r * s, color);
	}

	/** Hap biçimi (yükseklik kadar yuvarlak). */
	public static void pill(GuiGraphicsExtractor g, int x, int y, int w, int h, int color) {
		rect(g, x, y, w, h, (h + 1) / 2, color);
	}

	/** Düğme rengi: düz koyu, ana eylem (yeşil) ya da tehlikeli (kırmızı). */
	public enum Tone {
		PLAIN(0xFF2A2A2E),
		PRIMARY(0xFF4E9A35),
		DANGER(0xFFB0383C);

		final int fill;

		Tone(int fill) {
			this.fill = fill;
		}
	}

	/**
	 * Bütün düğmelerin ortak çizimi, Minecraft düğmeleri gibi yüksekliği olan: siyah kenar, üstte
	 * açık bir çizgi, altta kalın koyu bir taban. Üstüne gelince açılır ve kenar beyazlaşır.
	 */
	public static void button(GuiGraphicsExtractor g, int x, int y, int w, int h, boolean hot, boolean active, Tone tone) {
		int fill = !active ? 0xFF1E1E20 : hot ? shade(tone.fill, 1.2F, 0x10) : tone.fill;
		int border = active && hot ? 0xFFFFFFFF : 0xFF000000;
		rect(g, x, y, w, h, 0, border);
		rect(g, x + 1, y + 1, w - 2, h - 2, 0, fill);
		if (h >= 6) {
			// Üst ışık, alt taban (2 piksel): düğme yüzeyden yükselmiş görünür.
			rect(g, x + 1, y + 1, w - 2, 1, 0, shade(fill, 1.3F, 0x20));
			rect(g, x + 1, y + h - 3, w - 2, 2, 0, shade(fill, 0.55F, 0));
		}
	}

	/** Minecraft düğmeleri gibi kabartma: üstte açık, altta koyu bir çizgi. */
	public static void bevel(GuiGraphicsExtractor g, int x, int y, int w, int h, int fill) {
		fill = solid(fill);
		rect(g, x, y, w, 1, 0, shade(fill, 1.25F, 0x18));
		rect(g, x, y + h - 1, w, 1, 0, shade(fill, 0.6F, 0));
	}

	private static int shade(int c, float k, int add) {
		int out = 0xFF000000;
		for (int sh = 0; sh <= 16; sh += 8) {
			int v = (int) ((c >> sh & 0xFF) * k) + add;
			out |= Math.max(0, Math.min(255, v)) << sh;
		}
		return out;
	}

	/** Dişli (ayarlar), 9×9. */
	public static final String[] GEAR = {
		"...#.#...",
		"..#####..",
		".##...##.",
		"##.....##",
		".#..#..#.",
		"##.....##",
		".##...##.",
		"..#####..",
		"...#.#...",
	};

	/** Açma/kapama (çıkış), 9×9. */
	public static final String[] POWER = {
		"....#....",
		"..#.#.#..",
		".#..#..#.",
		"#...#...#",
		"#.......#",
		"#.......#",
		".#.....#.",
		"..#####..",
		".........",
	};

	/** Küçük blok (Minecraft), 7×7. */
	public static final String[] GRASS = {
		"#######",
		"#######",
		"#.#.#.#",
		"#######",
		"#.#.#.#",
		"#######",
		"#######",
	};

	/** CC jetonu, 7×7. */
	public static final String[] COIN = {
		"..###..",
		".#...#.",
		"#..#..#",
		"#.###.#",
		"#..#..#",
		".#...#.",
		"..###..",
	};

	/** İki kişi (arkadaşlar), 11×9. */
	public static final String[] FRIENDS = {
		"..###......",
		".#####.###.",
		".#####.###.",
		"..###..###.",
		"...........",
		".#####.....",
		"#######.###",
		"###########",
		"###########",
	};

	/** Kupa (başarımlar), 9×9. */
	public static final String[] TROPHY = {
		"#########",
		"#.#####.#",
		"#.#####.#",
		".#.###.#.",
		"...###...",
		"....#....",
		"....#....",
		"..#####..",
		"..#####..",
	};

	/** Çubuk grafik (istatistikler), 9×9. */
	public static final String[] CHART = {
		".......##",
		".......##",
		"....##.##",
		"....##.##",
		".##.##.##",
		".##.##.##",
		".##.##.##",
		".........",
		"#########",
	};

	/** Sağ ok, 4×7. */
	public static final String[] CHEVRON = {
		"#...",
		"##..",
		".##.",
		"..##",
		".##.",
		"##..",
		"#...",
	};

	/** Piksel simge: her '#' bir arayüz pikseli. */
	public static void icon(GuiGraphicsExtractor g, String[] rows, int x, int y, int color) {
		for (int j = 0; j < rows.length; j++) {
			String row = rows[j];
			for (int i = 0; i < row.length(); i++) {
				if (row.charAt(i) == '#') {
					g.fill(x + i, y + j, x + i + 1, y + j + 1, color);
				}
			}
		}
	}

	/** Şekillerin altında varsayılan koyu zemin; yarı saydam renkler bunun üstüne katılıp opak olur. */
	private static final int BASE = 0xFF1C1C1E;

	/** Yarı saydam rengi {@link #BASE} üstüne katıp opak yapar. */
	public static int solid(int color) {
		int a = color >>> 24;
		if (a == 0xFF) {
			return color;
		}
		int out = 0xFF000000;
		for (int sh = 0; sh <= 16; sh += 8) {
			int c = color >> sh & 0xFF;
			int b = BASE >> sh & 0xFF;
			out |= (b + (c - b) * a / 255) << sh;
		}
		return out;
	}

	/** Bir ekran pikseli kenarlı kart. */
	public static void card(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int fill, int border) {
		int s = scale();
		rectPx(g, x * s, y * s, w * s, h * s, r * s, border);
		rectPx(g, x * s + 1, y * s + 1, w * s - 2, h * s - 2, Math.max(0, r * s - 1), fill);
	}

	/** Ekran pikselleriyle yuvarlak dikdörtgen; köşelerin kenar pikselleri kısmi saydamlıkla yumuşar. */
	private static void rectPx(GuiGraphicsExtractor g, int X, int Y, int W, int H, int R, int color) {
		int s = scale();
		// Minecraft'la harmanlı görünüm: köşeler keskin, şekiller saydam değil.
		R = 0;
		if (color >>> 24 == 0) {
			return;
		}
		color = solid(color);
		g.pose().pushMatrix();
		g.pose().scale(1.0F / s, 1.0F / s);
		g.fill(X, Y + R, X + W, Y + H - R, color);
		int alpha = color >>> 24;
		for (int i = 0; i < R; i++) {
			double dy = R - i - 0.5;
			double inset = R - Math.sqrt((double) R * R - dy * dy);
			int full = (int) Math.ceil(inset);
			g.fill(X + full, Y + i, X + W - full, Y + i + 1, color);
			g.fill(X + full, Y + H - 1 - i, X + W - full, Y + H - i, color);
			double cover = full - inset;
			if (full > 0 && cover > 0.02) {
				int edge = (int) Math.round(alpha * cover) << 24 | (color & 0xFFFFFF);
				int px = X + full - 1;
				int qx = X + W - full;
				g.fill(px, Y + i, px + 1, Y + i + 1, edge);
				g.fill(qx, Y + i, qx + 1, Y + i + 1, edge);
				g.fill(px, Y + H - 1 - i, px + 1, Y + H - i, edge);
				g.fill(qx, Y + H - 1 - i, qx + 1, Y + H - i, edge);
			}
		}
		g.pose().popMatrix();
	}

	public static boolean over(int mx, int my, int x, int y, int w, int h) {
		return mx >= x && my >= y && mx < x + w && my < y + h;
	}

	/** Görsel; hazır değilse yerine boş bir kutu. */
	public static void image(GuiGraphicsExtractor g, @Nullable String key, int x, int y, int w, int h) {
		Assets.Image img = Assets.get(key);
		if (img == null) {
			rect(g, x, y, w, h, 3, SURFACE_3);
			return;
		}
		if (img.width() == 64 && (img.height() == 64 || img.height() == 32)) {
			// Minecraft skin'i: yüz (8,8) ve üstündeki şapka katmanı (40,8) kesilir.
			float vh = img.height();
			g.blit(img.id(), x, y, x + w, y + h, 8 / 64.0F, 16 / 64.0F, 8 / vh, 16 / vh);
			g.blit(img.id(), x, y, x + w, y + h, 40 / 64.0F, 48 / 64.0F, 8 / vh, 16 / vh);
			return;
		}
		g.blit(img.id(), x, y, x + w, y + h, 0.0F, 1.0F, 0.0F, 1.0F);
	}

	/**
	 * Avatarın etrafındaki çerçeve (Cubby'nin çerçeve çizimi, kare PNG). Çizimin ortadaki %84'ü
	 * avatarın yeri; çerçeve dışa taşar, yerleşimi değiştirmez.
	 */
	public static void frame(GuiGraphicsExtractor g, @Nullable String key, int x, int y, int size) {
		Assets.Image img = Assets.get(key);
		if (img == null) {
			return;
		}
		int full = Math.round(size / 0.84F);
		int off = (full - size) / 2;
		g.blit(img.id(), x - off, y - off, x - off + full, y - off + full, 0.0F, 1.0F, 0.0F, 1.0F);
	}

	/** Kutuyu dolduracak biçimde ortadan kırpılmış görsel (kapaklar). */
	public static void cover(GuiGraphicsExtractor g, @Nullable String key, int x, int y, int w, int h) {
		Assets.Image img = Assets.get(key);
		if (img == null || img.width() <= 0 || img.height() <= 0) {
			rect(g, x, y, w, h, 6, SURFACE_2);
			return;
		}
		float boxRatio = (float) w / h;
		float imgRatio = (float) img.width() / img.height();
		float u0 = 0.0F, u1 = 1.0F, v0 = 0.0F, v1 = 1.0F;
		if (imgRatio > boxRatio) {
			float keep = boxRatio / imgRatio;
			u0 = (1.0F - keep) / 2.0F;
			u1 = u0 + keep;
		} else {
			float keep = imgRatio / boxRatio;
			v0 = (1.0F - keep) / 2.0F;
			v1 = v0 + keep;
		}
		g.blit(img.id(), x, y, x + w, y + h, u0, u1, v0, v1);
	}

	/** "#rrggbb" → ARGB; geçersizse varsayılan. */
	public static int color(@Nullable String hex, int fallback) {
		if (hex == null || !hex.matches("#[0-9a-fA-F]{6}")) {
			return fallback;
		}
		return 0xFF000000 | Integer.parseInt(hex.substring(1), 16);
	}
}
