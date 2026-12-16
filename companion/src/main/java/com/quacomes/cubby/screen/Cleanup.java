package com.quacomes.cubby.screen;

import com.quacomes.cubby.Link;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.SpriteIconButton;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.network.chat.contents.TranslatableContents;
import org.jspecify.annotations.Nullable;

/**
 * Cubby oturumunda işe yaramayan oyun ayarlarını kaldırır: çevrim içi ayarlar,
 * ölçüm verileri, emeği geçenler; duraklat menüsünde geri bildirim, hata bildirme, oyuncu bildirme,
 * Minecraft arkadaş listesi ve dünya ayarları. Kalan düğmeler boşluk kalmayacak şekilde dizilir.
 * "Kaynak Paketleri" Cubby panelinin kaynak paketleri sekmesini açar (oyunun ekranı Cubby'nin
 * kurduklarını bilmez; panel ikisini de yönetir).
 */
public final class Cleanup {
	private static final Set<String> OPTIONS = Set.of(
		"options.online",
		"options.telemetry",
		"options.credits_and_attribution");

	private static final Set<String> PAUSE = Set.of("options.worldOptions.button");

	private Cleanup() {
	}

	/** Tek yerden: ekran açıldığında (AFTER_INIT), Cubby oturumu varsa. */
	public static void apply(Screen screen) {
		if (!Link.present()) {
			return;
		}
		if (screen instanceof OptionsScreen) {
			options(screen);
		} else if (screen instanceof PauseScreen pause && pause.showsPauseMenu()) {
			pause(screen);
		} else if (screen instanceof DisconnectedScreen) {
			// "Sunucu listesine dön" artık ana menüye götürür (GuiMixin).
			for (AbstractWidget w : Screens.getWidgets(screen)) {
				if ("gui.toMenu".equals(key(w))) {
					w.setMessage(Component.translatable("gui.toTitle"));
				}
			}
		}
	}

	private static @Nullable String key(AbstractWidget w) {
		return w.getMessage().getContents() instanceof TranslatableContents t ? t.getKey() : null;
	}

	private static void options(Screen screen) {
		List<AbstractWidget> widgets = Screens.getWidgets(screen);
		int onlineY = Integer.MIN_VALUE;
		for (AbstractWidget w : widgets) {
			if ("options.online".equals(key(w))) {
				onlineY = w.getY();
			}
		}
		AbstractWidget fov = null;
		List<AbstractWidget> grid = new ArrayList<>();
		int top = Integer.MAX_VALUE;
		for (AbstractWidget w : List.copyOf(widgets)) {
			if (w instanceof StringWidget) {
				continue;
			}
			String key = key(w);
			boolean header = w.getY() == onlineY;
			if (key != null && OPTIONS.contains(key)) {
				if (!header) {
					top = Math.min(top, w.getY());
				}
				widgets.remove(w);
			} else if ("options.resourcepack".equals(key)) {
				AbstractWidget packs = Button.builder(w.getMessage(),
						b -> Minecraft.getInstance().gui.setScreen(new CubbyPanel(screen, CubbyPanel.Tab.PACKS)))
					.bounds(w.getX(), w.getY(), w.getWidth(), w.getHeight())
					.build();
				widgets.set(widgets.indexOf(w), packs);
				grid.add(packs);
				top = Math.min(top, w.getY());
			} else if (header) {
				// Görüş açısı kaydırıcısı: yanındaki çevrim içi düğmesi gitti, ortalanır.
				fov = w;
			} else if (w.getWidth() <= 160) {
				grid.add(w);
				top = Math.min(top, w.getY());
			}
		}
		if (fov != null) {
			fov.setX(screen.width / 2 - fov.getWidth() / 2);
			top = fov.getY() + fov.getHeight() + 8;
		}
		reflow(screen, grid, top);
		frame(screen, widgets, fov, grid);
	}

	/**
	 * Ayarların çevresine ana menüdeki kartlar gibi bir pencere: başlık şeridinde ekranın adı,
	 * altta opak koyu zemin. Oyunun kendi başlık yazısı gizlenir.
	 */
	private static void frame(Screen screen, List<AbstractWidget> widgets, @Nullable AbstractWidget fov, List<AbstractWidget> grid) {
		int x0 = Integer.MAX_VALUE, y0 = Integer.MAX_VALUE, x1 = 0, y1 = 0;
		List<AbstractWidget> inside = new ArrayList<>(grid);
		if (fov != null) {
			inside.add(fov);
		}
		for (AbstractWidget w : inside) {
			x0 = Math.min(x0, w.getX());
			y0 = Math.min(y0, w.getY());
			x1 = Math.max(x1, w.getX() + w.getWidth());
			y1 = Math.max(y1, w.getY() + w.getHeight());
		}
		if (x0 == Integer.MAX_VALUE) {
			return;
		}
		for (AbstractWidget w : widgets) {
			if (w instanceof StringWidget) {
				w.setVisible(false);
			}
		}
		int head = 20;
		int bw = x1 - x0 + 20;
		int bh = head + 10 + (y1 - y0) + 10;
		int bx = x0 - 10;
		// Kart ekranın ortasının biraz üstünde; düğmeler onunla birlikte kayar.
		int by = Math.max(8, (screen.height - bh) / 2 - 16);
		int shift = by + head + 10 - y0;
		for (AbstractWidget w : inside) {
			w.setY(w.getY() + shift);
		}
		net.minecraft.network.chat.Component title = screen.getTitle();
		net.fabricmc.fabric.api.client.screen.v1.ScreenEvents.afterBackground(screen).register((s, g) -> {
			com.quacomes.cubby.ui.Ui.card(g, bx, by, bw, bh, 0, 0xFF1C1C1E, 0xFF000000);
			com.quacomes.cubby.ui.Ui.rect(g, bx + 1, by + 1, bw - 2, head - 1, 0, 0xFF141416);
			com.quacomes.cubby.ui.Ui.rect(g, bx + 1, by + head, bw - 2, 1, 0, 0xFF2E2E32);
			com.quacomes.cubby.ui.Ui.icon(g, com.quacomes.cubby.ui.Ui.GEAR, bx + 8, by + (head - 9) / 2, com.quacomes.cubby.ui.Ui.ACCENT);
			com.quacomes.cubby.ui.Ui.draw(g, com.quacomes.cubby.ui.Ui.restyle(title, true), bx + 22, by + 6, com.quacomes.cubby.ui.Ui.TEXT);
		});
	}

	/** Izgarayı iki sütuna yeniden dizer; tek kalan ortalanır. */
	private static void reflow(Screen screen, List<AbstractWidget> grid, int top) {
		if (grid.isEmpty()) {
			return;
		}
		grid.sort(Comparator.comparingInt(AbstractWidget::getY).thenComparingInt(AbstractWidget::getX));
		int w = grid.getFirst().getWidth();
		int h = grid.getFirst().getHeight();
		int gap = 8;
		int left = screen.width / 2 - w - gap / 2;
		for (int i = 0; i < grid.size(); i++) {
			AbstractWidget b = grid.get(i);
			int row = i / 2;
			boolean alone = i == grid.size() - 1 && i % 2 == 0;
			b.setX(alone ? screen.width / 2 - w / 2 : left + (i % 2) * (w + gap));
			b.setY(top + row * (h + 4));
		}
	}

	private static void pause(Screen screen) {
		List<AbstractWidget> widgets = Screens.getWidgets(screen);
		List<AbstractWidget> keep = new ArrayList<>();
		int top = Integer.MAX_VALUE;
		int full = 0;
		for (AbstractWidget w : List.copyOf(widgets)) {
			if (w instanceof StringWidget) {
				continue;
			}
			top = Math.min(top, w.getY());
			full = Math.max(full, w.getWidth());
			String key = key(w);
			// Yalnız simgeli küçük düğmeler (arkadaşlar, oyuncu bildirimi, hata/geri bildirim). "Bağlantıyı
			// Kes" de bir SpriteIconButton (DraftIconButton) ama geniş; o kalır.
			boolean icon = w instanceof SpriteIconButton && w.getWidth() <= 24;
			if (icon || key != null && PAUSE.contains(key)) {
				widgets.remove(w);
				continue;
			}
			keep.add(w);
		}
		if (keep.isEmpty()) {
			return;
		}
		// Satırlara ayır (aynı y), boşlukları kapat; tek kalan yarım düğme tam genişlik olur.
		keep.sort(Comparator.comparingInt(AbstractWidget::getY).thenComparingInt(AbstractWidget::getX));
		int cx = screen.width / 2;
		int y = top;
		int i = 0;
		while (i < keep.size()) {
			int rowY = keep.get(i).getY();
			List<AbstractWidget> row = new ArrayList<>();
			while (i < keep.size() && keep.get(i).getY() == rowY) {
				row.add(keep.get(i++));
			}
			if (row.size() == 1 && row.getFirst().getWidth() < full) {
				row.getFirst().setWidth(full);
			}
			int total = -4;
			for (AbstractWidget b : row) {
				total += b.getWidth() + 4;
			}
			int x = cx - total / 2;
			int h = 0;
			for (AbstractWidget b : row) {
				b.setX(x);
				b.setY(y);
				x += b.getWidth() + 4;
				h = Math.max(h, b.getHeight());
			}
			y += h + 4;
		}
	}
}
