package com.quacomes.cubby.ui;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;
import org.jspecify.annotations.Nullable;

/** Ekranın üstünde kısa bir satır ("Selin çevrimiçi oldu", "Dünya 5 dk sonra kapanacak"). */
public final class Notice {
	private static final long SHOW_MS = 6000L;
	private static @Nullable Component text;
	private static long since;

	private Notice() {
	}

	public static void show(String s) {
		text = Ui.bold(s);
		since = System.currentTimeMillis();
	}

	public static void extract(GuiGraphicsExtractor g) {
		Component t = text;
		if (t == null) {
			return;
		}
		long age = System.currentTimeMillis() - since;
		if (age > SHOW_MS) {
			text = null;
			return;
		}
		float a = Math.min(1.0F, Math.min(age / 200.0F, (SHOW_MS - age) / 400.0F));
		int w = Ui.width(t) + 24;
		int x = (g.guiWidth() - w) / 2;
		int y = 8;
		Ui.pill(g, x, y, w, 18, (int) (0xE0 * a) << 24 | 0x1E1E20);
		Ui.rect(g, x + 8, y + 7, 4, 4, 2, (int) (0xFF * a) << 24 | 0x6CC04A);
		Ui.draw(g, t, x + 16, y + 5, (int) (0xFF * a) << 24 | 0xF2F2F2);
	}
}
