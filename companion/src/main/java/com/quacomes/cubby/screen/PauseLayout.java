package com.quacomes.cubby.screen;

import com.google.gson.JsonObject;
import com.quacomes.cubby.CubbyClient;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.Session;
import com.quacomes.cubby.ui.CubbyButton;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.contents.TranslatableContents;
import org.jspecify.annotations.Nullable;

/**
 * Duraklat menüsü, ana menünün ({@link CubbyTitleScreen}) düzeninde: solda dünyanın adı ve "Oyuna dön",
 * sağ altta menü kartı, sağ üstte dünya kartı (bu dünyadakiler, davet kodu, bugün).
 *
 * <p>Oyunun {@link PauseScreen}'i yerinde kalır: düğmeleri listeden alınır, yerlerine Cubby düğmeleri
 * konur ve basılınca asıl düğme basılmış olur ({@link CubbyButton#proxy}). Böylece kaydedip çıkma gibi
 * oyunun mantığı, sunucuların özel diyalog düğmeleri ve başka modların eklediği düğmeler çalışır;
 * tanınmayanlar menü kartında ek satır olur.
 */
public final class PauseLayout {
	/** Kartların genişliği: en az 150, en uzun menü satırı sığacak kadar (dil ve oyunun yazılarına göre). */
	private static int W = 150;
	private static final int ROW_H = 22;
	private static final int HEAD = 20;
	private static final Set<String> QUIT = Set.of("menu.disconnect", "menu.returnToMenu");

	private PauseLayout() {
	}

	public static void install() {
		ScreenEvents.AFTER_INIT.register((mc, screen, width, height) -> {
			if (screen instanceof PauseScreen pause && pause.showsPauseMenu() && Link.present()) {
				build(mc, screen, width, height);
			}
		});
	}

	private static @Nullable String key(AbstractWidget w) {
		return w.getMessage().getContents() instanceof TranslatableContents t ? t.getKey() : null;
	}

	/** Menü satırı: simge, etiket (sonundaki üç nokta atılır), asıl düğme. */
	private record Row(AbstractButton target, String @Nullable [] icon, boolean chevron, boolean warn) {
	}

	private static void build(Minecraft mc, Screen screen, int width, int height) {
		List<AbstractWidget> widgets = Screens.getWidgets(screen);
		AbstractButton resume = null;
		AbstractButton quit = null;
		List<Row> rows = new ArrayList<>();
		List<Row> extra = new ArrayList<>();
		List<AbstractWidget> taken = new ArrayList<>();
		for (AbstractWidget w : widgets) {
			if (!(w instanceof AbstractButton b) || !w.isVisible()) {
				continue;
			}
			String k = key(w);
			if ("menu.returnToGame".equals(k)) {
				resume = b;
			} else if ("gui.advancements".equals(k)) {
				rows.add(new Row(b, Ui.TROPHY, true, false));
			} else if ("gui.stats".equals(k)) {
				rows.add(new Row(b, Ui.CHART, true, false));
			} else if ("menu.options".equals(k)) {
				rows.add(new Row(b, Ui.GEAR, true, false));
			} else if (k != null && QUIT.contains(k)) {
				quit = b;
			} else {
				extra.add(new Row(b, null, false, false));
			}
			taken.add(w);
		}
		// Oyunun düzeni beklenmedik biçimdeyse (başka bir mod değiştirmiş) olduğu gibi bırakılır.
		if (resume == null || quit == null) {
			return;
		}
		for (AbstractWidget w : widgets) {
			if (w instanceof StringWidget) {
				w.setVisible(false);
			}
		}
		widgets.removeAll(taken);
		rows.addAll(extra);
		W = Math.max(150, Ui.width(Ui.restyle(quit.getMessage(), true)) + 46);
		for (Row r : rows) {
			W = Math.max(W, Ui.width(Ui.restyle(r.target().getMessage(), true)) + 46);
		}
		W = Math.min(W, 200);

		// Sağ alt: menü kartı
		int menuH = HEAD + 4 + (rows.size() + 1) * ROW_H + 5 + 4;
		int mx = width - 16 - W;
		int my = height - 16 - menuH;
		int y = my + HEAD + 4;
		for (Row r : rows) {
			widgets.add(row(mx, y, r));
			y += ROW_H;
		}
		int sepY = y + 2;
		widgets.add(row(mx, y + 5, new Row(quit, Ui.POWER, false, true)));

		// Sol alt: oyuna dön; kendi dünyanda arkadaş davet et, arkadaşının dünyasında Cubby paneli
		int left = 24;
		int playY = height - 22 - 26;
		Component back = Ui.restyle(resume.getMessage(), true);
		int bw = Math.max(72, Ui.width(back) + 24);
		widgets.add(CubbyButton.proxy(left, playY, bw, 22, back, CubbyButton.Style.PRIMARY, resume));
		JsonObject world0 = View.obj(View.root(), "world");
		if (Link.connected() && world0 != null) {
			boolean own = !View.bool(world0, "joined");
			Component label = Ui.trBold(own ? "cubby.invite_friend" : "cubby.open");
			CubbyButton b = new CubbyButton(left + bw + 6, playY, Ui.width(label) + 24, 22, label, CubbyButton.Style.GLASS,
				() -> mc.gui.setScreen(new CubbyPanel(screen, CubbyPanel.Tab.FRIENDS)));
			if (!own) {
				b.hint(CubbyClient.PANEL_KEY.getTranslatedKeyMessage().getString());
				b.setWidth(b.getWidth() + 20);
			}
			widgets.add(b);
		}

		// Sağ üst: dünya kartındaki "Kopyala" (yeri her karede karta göre ayarlanır)
		long[] copiedAt = {0L};
		CubbyButton copy = new CubbyButton(0, 0, 52, 14, Ui.trBold("cubby.copy"), CubbyButton.Style.SMALL, () -> {
			String code = View.str(View.obj(View.root(), "world"), "code");
			if (!code.isEmpty()) {
				mc.keyboardHandler.setClipboard(code);
				copiedAt[0] = System.currentTimeMillis();
			}
		});
		copy.setVisible(false);
		widgets.add(copy);

		int fMenuH = menuH;
		ScreenEvents.afterBackground(screen).register((s, g) -> {
			curtain(g, width, height);
			menuCard(g, mx, my, fMenuH, sepY);
			worldText(g, left, playY, mx - left - 16);
			boolean recent = System.currentTimeMillis() - copiedAt[0] < 2000;
			copy.setMessage(Ui.trBold(recent ? "cubby.copied" : "cubby.copy"));
			worldCard(g, width - 16 - W, 12, my - 8, copy);
		});
	}

	private static CubbyButton row(int mx, int y, Row r) {
		String label = r.target().getMessage().getString().replaceAll("(\\.\\.\\.|…)$", "");
		CubbyButton b = CubbyButton.proxy(mx + 1, y, W - 2, ROW_H, Component.literal(label), CubbyButton.Style.ROW, r.target());
		if (r.icon() != null) {
			b.icon(r.icon());
		}
		if (r.chevron()) {
			b.chevron();
		}
		if (r.warn()) {
			b.warn();
		}
		return b;
	}

	/** Soldan sağa kararan perde (ana menüdeki gibi, oyun arkada görünsün diye biraz daha hafif). */
	private static void curtain(GuiGraphicsExtractor g, int width, int height) {
		int bands = Math.max(24, width / 2);
		for (int i = 0; i < bands; i++) {
			int a = (int) (0x90 * (1.0F - (float) i / bands));
			g.fill(width * i / bands, 0, width * (i + 1) / bands, height, a << 24 | 0x0C0C0E);
		}
		g.fillGradient(0, height / 2, width, height, 0x00000000, 0x88000000);
	}

	private static void menuCard(GuiGraphicsExtractor g, int x, int y, int h, int sepY) {
		Ui.card(g, x, y, W, h, 0, 0xFF1C1C1E, 0xFF000000);
		Ui.rect(g, x + 1, y + 1, W - 2, HEAD - 1, 0, 0xFF141416);
		Ui.rect(g, x + 1, y + HEAD, W - 2, 1, 0, 0xFF2E2E32);
		Ui.icon(g, Ui.GRASS, x + 8, y + (HEAD - Ui.GRASS.length) / 2, Ui.ACCENT);
		Ui.draw(g, Ui.tr("cubby.minecraft", SharedConstants.getCurrentVersion().name()), x + 20, y + 6, Ui.TEXT_2);
		Ui.rect(g, x + 1, sepY, W - 2, 1, 0, 0xFF2E2E32);
	}

	/** Sol alt: "Oyun durdu", dünyanın adı (sığarsa büyük), altında türü ve sürümü. */
	private static void worldText(GuiGraphicsExtractor g, int left, int playY, int maxW) {
		JsonObject world = View.obj(View.root(), "world");
		String name = View.str(world, "name");
		Session s = Link.session();
		if (name.isEmpty() && s != null) {
			name = s.world();
		}
		String meta = View.str(world, "meta");
		int metaY = playY - 16;
		if (!meta.isEmpty()) {
			Ui.draw(g, Ui.fit(Ui.text(meta), maxW), left, metaY, Ui.TEXT_2);
		} else {
			metaY += 10;
		}
		Component title = Ui.display(name);
		int titleH = 24;
		if (Ui.width(title) > maxW) {
			title = Ui.fit(Ui.heading(name), maxW);
			titleH = 13;
		}
		int titleY = metaY - 8 - titleH;
		Ui.draw(g, title, left, titleY, Ui.TEXT);
		Ui.draw(g, Ui.trBold("cubby.paused"), left, titleY - 13, Ui.ACCENT);
	}

	/**
	 * Sağ üst dünya kartı: kapak, bu dünyadakiler, davet kodu ve bugün. Menü kartına kadar sığmazsa önce
	 * kapak, sonra "bugün" düşer; yine sığmazsa kart çizilmez.
	 */
	private static void worldCard(GuiGraphicsExtractor g, int x, int y, int bottom, CubbyButton copy) {
		copy.setVisible(false);
		JsonObject root = View.root();
		JsonObject world = View.obj(root, "world");
		if (world == null || !Link.connected()) {
			return;
		}
		List<JsonObject> online = View.list(world, "online");
		int more = View.num(world, "more");
		String players = View.str(world, "players");
		String code = View.str(world, "code");
		JsonObject today = View.obj(root, "today");
		JsonObject quest = View.obj(today, "quest");

		int coverH = 62;
		int peopleH = online.isEmpty() ? (players.isEmpty() ? 0 : 22) : 22 + online.size() * 13 + (more > 0 ? 10 : 0);
		int codeH = code.isEmpty() ? 0 : 36;
		List<String> questName = quest == null ? List.of() : wrap(View.str(quest, "name"), W - 20);
		int todayH = today == null ? 0 : 22 + 11 + (quest != null ? 18 + questName.size() * 10 : 0);
		boolean withCover = true;
		boolean withToday = todayH > 0;
		int h = height(true, peopleH, codeH, withToday ? todayH : 0, coverH);
		if (y + h > bottom) {
			withCover = false;
			h = height(false, peopleH, codeH, withToday ? todayH : 0, coverH);
		}
		if (y + h > bottom && withToday) {
			withToday = false;
			h = height(false, peopleH, codeH, 0, coverH);
		}
		if (y + h > bottom) {
			return;
		}

		Ui.card(g, x, y, W, h, 0, 0xFF1C1C1E, 0xFF000000);
		Ui.rect(g, x + 1, y + 1, W - 2, HEAD - 1, 0, 0xFF141416);
		Ui.rect(g, x + 1, y + HEAD, W - 2, 1, 0, 0xFF2E2E32);
		g.blit(GuiPipeline.TEXTURED, CubbyTitleScreen.MARK, x + 8, y + 5, 0.0F, 0.0F, 12, 10, 12, 10);
		Ui.draw(g, Ui.bold("Cubby"), x + 25, y + 6, Ui.TEXT);
		int cy = y + HEAD + 1;
		int inner = W - 20;
		if (withCover) {
			Ui.rect(g, x + 9, cy + 7, inner + 2, coverH - 8, 0, 0xFF000000);
			Ui.cover(g, View.opt(world, "cover"), x + 10, cy + 8, inner, coverH - 10);
			cy += coverH;
		}

		// Şu an dünyada
		if (peopleH > 0) {
			cy = section(g, x, cy, "cubby.in_world");
			if (online.isEmpty()) {
				Ui.draw(g, Ui.fit(Ui.text(players), inner), x + 10, cy, Ui.TEXT_2);
				cy += 10;
			} else {
				for (JsonObject p : online) {
					Ui.rect(g, x + 10, cy - 1, 10, 10, 0, 0xFF000000);
					Ui.image(g, View.opt(p, "avatar"), x + 10, cy - 1, 10, 10);
					Ui.frame(g, View.opt(p, "frame"), x + 10, cy - 1, 10);
					Ui.draw(g, Ui.fit(Ui.bold(View.str(p, "name")), inner - 16), x + 26, cy, Ui.color(View.opt(p, "color"), Ui.TEXT));
					cy += 13;
				}
				if (more > 0) {
					Ui.draw(g, Ui.tr("cubby.list.more", more), x + 26, cy, Ui.TEXT_2);
					cy += 10;
				}
			}
			cy += 4;
		}

		// Davet kodu ve kopyala
		if (codeH > 0) {
			cy = section(g, x, cy, "cubby.invite_code");
			Ui.draw(g, Ui.bold(code), x + 10, cy + 3, Ui.TEXT);
			copy.setWidth(Math.max(44, Ui.width(Ui.restyle(copy.getMessage(), true)) + 20));
			copy.setX(x + W - 10 - copy.getWidth());
			copy.setY(cy);
			copy.setVisible(true);
			cy += 18;
		}

		// Bugün: arkadaşla oynanan dakika, günlük görev
		if (withToday) {
			cy = section(g, x, cy, "cubby.today");
			Ui.draw(g, Ui.fit(Ui.text(View.str(today, "line")), inner), x + 10, cy, Ui.TEXT_2);
			cy += 11;
			if (quest != null) {
				boolean done = View.bool(quest, "done");
				for (String line : questName) {
					Ui.draw(g, Ui.text(line), x + 10, cy, Ui.TEXT);
					cy += 10;
				}
				cy += 2;
				Ui.rect(g, x + 10, cy, inner, 4, 0, 0xFF2E2E32);
				int fill = Math.round(inner * View.frac(quest, "progress"));
				if (fill > 0) {
					Ui.rect(g, x + 10, cy, fill, 4, 0, Ui.ACCENT);
				}
				cy += 7;
				Component label = done ? Ui.text("✓ " + View.str(quest, "label")) : Ui.text(View.str(quest, "label"));
				Ui.draw(g, label, x + 10, cy, done ? Ui.ACCENT : Ui.TEXT_2);
				Component cc = Ui.bold(View.str(quest, "cc"));
				Ui.draw(g, cc, x + W - 10 - Ui.width(cc), cy, done ? Ui.ACCENT : Ui.TEXT_2);
			}
		}
	}

	/** Yazıyı kelimelerden en çok iki satıra böler; ikinci satır sığmazsa kısaltılır. */
	private static List<String> wrap(String text, int max) {
		if (Ui.width(Ui.text(text)) <= max) {
			return List.of(text);
		}
		String[] words = text.split(" ");
		StringBuilder first = new StringBuilder();
		int i = 0;
		while (i < words.length) {
			String next = first.isEmpty() ? words[i] : first + " " + words[i];
			if (!first.isEmpty() && Ui.width(Ui.text(next)) > max) {
				break;
			}
			first.setLength(0);
			first.append(next);
			i++;
		}
		if (i >= words.length) {
			return List.of(Ui.fit(Ui.text(text), max).getString());
		}
		String rest = String.join(" ", java.util.Arrays.copyOfRange(words, i, words.length));
		return List.of(first.toString(), Ui.fit(Ui.text(rest), max).getString());
	}

	private static int height(boolean cover, int people, int code, int today, int coverH) {
		return HEAD + 1 + (cover ? coverH : 0) + (people > 0 ? people + 4 : 0) + code + today + 6;
	}

	/** Kart içi bölüm: ince ayırıcı ve küçük başlık; içeriğin başladığı y'yi döndürür. */
	private static int section(GuiGraphicsExtractor g, int x, int y, String key) {
		Ui.rect(g, x + 1, y + 4, W - 2, 1, 0, 0xFF2E2E32);
		Ui.draw(g, Ui.trBold(key), x + 10, y + 9, Ui.TEXT_3);
		return y + 22;
	}
}
