package com.quacomes.cubby.screen;

import com.google.gson.JsonObject;
import com.quacomes.cubby.CubbyClient;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.CubbyButton;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import java.util.List;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.screens.PauseScreen;

/**
 * Duraklat menüsü: oyunun kendi düğmeleri yerinde kalır (sunucuların eklediği düğmeler kaybolmasın),
 * etraflarına Cubby kartı çizilir; Cubby'ye bağlıysa sağda dünyanın kartı.
 */
public final class PauseDecor {
	private PauseDecor() {
	}

	public static void install() {
		ScreenEvents.AFTER_INIT.register((mc, screen, width, height) -> {
			if (!(screen instanceof PauseScreen pause) || !pause.showsPauseMenu() || !Link.present()) {
				return;
			}
			List<AbstractWidget> widgets = Screens.getWidgets(screen);
			int x0 = Integer.MAX_VALUE, y0 = Integer.MAX_VALUE, x1 = 0, y1 = 0;
			for (AbstractWidget w : widgets) {
				if (w instanceof StringWidget) {
					// Oyunun "Oyun Menüsü" başlığı yerine kartın kendi başlığı.
					w.setVisible(false);
					continue;
				}
				x0 = Math.min(x0, w.getX());
				y0 = Math.min(y0, w.getY());
				x1 = Math.max(x1, w.getX() + w.getWidth());
				y1 = Math.max(y1, w.getY() + w.getHeight());
			}
			if (x0 == Integer.MAX_VALUE) {
				return;
			}
			int bx = x0 - 14, by = Math.max(4, y0 - 38), bw = x1 - x0 + 28, bh = y1 + 14 - by;
			JsonObject world = View.obj(View.root(), "world");
			boolean connected = Link.connected();
			int cw = 140;
			int cx = bx + bw + 16;
			boolean side = connected && cx + cw <= width - 8;
			int ch = 0;
			if (side) {
				boolean own = !View.bool(world, "joined");
				int cy = by + 8;
				int y = cy + 104;
				if (own) {
					widgets.add(new CubbyButton(cx + 10, y, cw - 20, 18, Ui.trBold("cubby.invite_friend"), CubbyButton.Style.PRIMARY,
						() -> mc.gui.setScreen(new CubbyPanel(screen, CubbyPanel.Tab.FRIENDS))));
					y += 22;
				}
				widgets.add(new CubbyButton(cx + 10, y, cw - 20, 18, Ui.trBold("cubby.open"), CubbyButton.Style.GLASS,
					() -> mc.gui.setScreen(new CubbyPanel(screen, CubbyPanel.Tab.FRIENDS))).hint(CubbyClient.PANEL_KEY.getTranslatedKeyMessage().getString()));
				ch = y + 18 + 10 - cy;
			}
			int fcy = by + 8;
			int fch = ch;
			ScreenEvents.afterBackground(screen).register((s, g) -> {
				draw(g, bx, by, bw, bh);
				if (side) {
					sideCard(g, cx, fcy, cw, fch);
				}
			});
		});
	}

	private static void draw(GuiGraphicsExtractor g, int x, int y, int w, int h) {
		Ui.card(g, x, y, w, h, 0, 0xFF1C1C1E, 0xFF000000);
		// Başlık şeridi (ana menüdeki kartlar gibi)
		Ui.rect(g, x + 1, y + 1, w - 2, 33, 0, 0xFF141416);
		Ui.rect(g, x + 1, y + 34, w - 2, 1, 0, 0xFF2E2E32);
		Ui.draw(g, Ui.trBold("cubby.paused"), x + 14, y + 6, Ui.ACCENT);
		JsonObject world = View.obj(View.root(), "world");
		String name = View.str(world, "name");
		if (name.isEmpty() && Link.session() != null) {
			name = Link.session().world();
		}
		Ui.draw(g, Ui.fit(Ui.heading(name), w - 28), x + 14, y + 18, Ui.TEXT);
	}

	private static void sideCard(GuiGraphicsExtractor g, int x, int y, int w, int h) {
		JsonObject world = View.obj(View.root(), "world");
		Ui.card(g, x, y, w, h, 0, 0xFF1C1C1E, 0xFF000000);
		Ui.rect(g, x + 1, y + 1, w - 2, 19, 0, 0xFF141416);
		Ui.rect(g, x + 1, y + 20, w - 2, 1, 0, 0xFF2E2E32);
		g.blit(GuiPipeline.TEXTURED, CubbyTitleScreen.MARK, x + 10, y + 5, 0.0F, 0.0F, 12, 10, 12, 10);
		Ui.draw(g, Ui.bold("Cubby"), x + 27, y + 6, Ui.TEXT);
		Ui.rect(g, x + 9, y + 27, w - 18, 58, 0, 0xFF000000);
		Ui.cover(g, View.opt(world, "cover"), x + 10, y + 28, w - 20, 56);
		List<String> faces = View.strings(world, "faces");
		int fx = x + 10;
		for (int i = 0; i < Math.min(faces.size(), 4); i++) {
			Ui.image(g, faces.get(i), fx, y + 89, 10, 10);
			fx += 9;
		}
		String players = View.str(world, "players");
		Ui.draw(g, Ui.fit(Ui.text(players), w - 20 - (fx - x - 10)), fx + (faces.isEmpty() ? 0 : 4), y + 90, Ui.TEXT_2);
	}
}
