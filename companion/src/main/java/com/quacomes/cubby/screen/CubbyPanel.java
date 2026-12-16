package com.quacomes.cubby.screen;

import com.google.gson.JsonObject;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.jspecify.annotations.Nullable;

/** Oyunun üstünde Cubby: arkadaşlar, başarımlar, kozmetikler, kaynak paketleri. */
public final class CubbyPanel extends Screen {
	public enum Tab {
		FRIENDS("cubby.tab.friends"),
		TROPHIES("cubby.tab.trophies"),
		COSMETICS("cubby.tab.cosmetics"),
		PACKS("cubby.tab.packs");

		final String key;

		Tab(String key) {
			this.key = key;
		}
	}

	private record Hit(int x, int y, int w, int h, Runnable action) {
	}

	private static final int SIDE_W = 118;
	private static final Map<Tab, Integer> SCROLL = new HashMap<>();
	/** Bu oturumda davet gönderilenler (Cubby'nin görünümü gelene kadar). */
	private static final Set<String> INVITED = new HashSet<>();

	private final @Nullable Screen parent;
	private Tab tab;
	private int slot;
	private final List<Hit> hits = new ArrayList<>();
	private @Nullable Component flash;
	private long flashUntil;
	private boolean busy;

	private int px;
	private int py;
	private int pw;
	private int ph;
	private int listTop;
	private int listBottom;
	private int contentH;
	private final PacksView packs = new PacksView(this);

	public CubbyPanel(@Nullable Screen parent, Tab tab) {
		super(Component.literal("Cubby"));
		this.parent = parent;
		this.tab = tab;
	}

	@Override
	public void onClose() {
		this.minecraft.gui.setScreen(this.parent);
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		// Arama kutusuna yazarken panel tuşu harf olarak gider.
		boolean typing = this.getFocused() instanceof net.minecraft.client.gui.components.EditBox box && box.isFocused();
		if (!typing && com.quacomes.cubby.CubbyClient.PANEL_KEY.matches(event)) {
			this.onClose();
			return true;
		}
		return super.keyPressed(event);
	}

	@Override
	protected void init() {
		this.pw = Math.min(this.width - 32, 470);
		this.ph = Math.min(this.height - 32, 300);
		this.px = (this.width - this.pw) / 2;
		this.py = (this.height - this.ph) / 2;
		this.addRenderableWidget(this.packs.searchBox(this.px + SIDE_W + 14, this.py + 62, this.pw - SIDE_W - 28));
		this.packs.syncBox(this.tab == Tab.PACKS);
	}

	void resetScroll() {
		SCROLL.put(this.tab, 0);
	}

	void hit(int x, int y, int w, int h, Runnable action) {
		this.hits.add(new Hit(x, y, w, h, action));
	}

	boolean hot(GuiGraphicsExtractor g, int x, int y, int w, int h) {
		boolean over = Ui.over(g.mouseX(), g.mouseY(), x, y, w, h);
		if (over) {
			g.requestCursor(com.mojang.blaze3d.platform.cursor.CursorTypes.POINTING_HAND);
		}
		return over;
	}

	/** Küçük hap düğme; genişliğini döner. */
	int button(GuiGraphicsExtractor g, int x, int y, Component label, boolean primary, Runnable action) {
		int w = Ui.width(label) + 16;
		boolean over = this.hot(g, x, y, w, 16);
		Ui.button(g, x, y, w, 16, over, true, primary ? Ui.Tone.PRIMARY : Ui.Tone.PLAIN);
		Ui.draw(g, label, x + 8, y + 4, Ui.TEXT);
		this.hit(x, y, w, 16, action);
		return w;
	}

	void say(Component c) {
		this.flash = c;
		this.flashUntil = System.currentTimeMillis() + 4000;
	}

	private void act(JsonObject a, Runnable onOk) {
		if (this.busy) {
			return;
		}
		this.busy = true;
		Link.action(a).thenAccept(r -> this.minecraft.execute(() -> {
			this.busy = false;
			if (r != null && View.bool(r, "ok")) {
				onOk.run();
			} else {
				String err = View.str(r, "error");
				this.say(Ui.tr("cubby.error", err.isEmpty() || err.equals("not_owner") ? "—" : err));
			}
		}));
	}

	@Override
	public void extractBackground(GuiGraphicsExtractor g) {
		if (this.minecraft.level == null) {
			this.extractPanorama(g);
		}
		this.extractBlurredBackground(g);
		g.nextStratum();
		g.fill(0, 0, this.width, this.height, 0x66000000);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g) {
		this.hits.clear();
		JsonObject root = View.root();
		Ui.card(g, this.px, this.py, this.pw, this.ph, 0, 0xFF1C1C1E, 0xFF000000);
		// Sol şerit ve başlık şeridi: ana menüdeki kartlarla aynı koyu ton.
		Ui.rect(g, this.px + 1, this.py + 1, SIDE_W - 1, this.ph - 2, 0, 0xFF141416);
		Ui.rect(g, this.px + SIDE_W + 1, this.py + 34, this.pw - SIDE_W - 2, 1, 0, 0xFF2E2E32);
		this.side(g, root);
		int cx = this.px + SIDE_W + 14;
		int cw = this.pw - SIDE_W - 28;
		// Başlık ve kapat
		Ui.draw(g, Ui.trHeading(this.tab.key), cx, this.py + 15, Ui.TEXT);
		int closeX = this.px + this.pw - 26;
		boolean overClose = this.hot(g, closeX, this.py + 10, 16, 16);
		Ui.button(g, closeX, this.py + 10, 16, 16, overClose, true, Ui.Tone.PLAIN);
		Ui.drawCentered(g, Ui.bold("×"), closeX + 8, this.py + 14, Ui.TEXT);
		this.hit(closeX, this.py + 10, 16, 16, this::onClose);

		this.listTop = this.py + 40;
		this.listBottom = this.py + this.ph - 12;
		// Kaynak paketleri Cubby'siz de yönetilir (Keşfet kendi uyarısını gösterir).
		boolean packs = this.tab == Tab.PACKS;
		if (root == null && !packs) {
			Component msg = Ui.tr(Link.reachable() ? "cubby.loading" : "cubby.offline");
			g.textWithWordWrap(this.font, msg, cx, this.listTop + 4, cw, Ui.TEXT_2, false);
		} else if (!packs && !View.bool(root, "account")) {
			g.textWithWordWrap(this.font, Ui.tr("cubby.no_account"), cx, this.listTop + 4, cw, Ui.TEXT_2, false);
		} else {
			if (this.tab == Tab.PACKS) {
				// Alt sekmeler ve arama kutusu kaymaz.
				this.listTop += this.packs.header(g, cx, this.listTop, cw);
			}
			int fixed = this.hits.size();
			int scroll = SCROLL.getOrDefault(this.tab, 0);
			g.enableScissor(cx - 4, this.listTop, cx + cw + 4, this.listBottom);
			int y = this.listTop - scroll;
			int end = switch (this.tab) {
				case FRIENDS -> this.friends(g, root, cx, y, cw, closeX);
				case TROPHIES -> this.trophies(g, root, cx, y, cw);
				case COSMETICS -> this.cosmetics(g, root, cx, y, cw);
				case PACKS -> this.packs.body(g, cx, y, cw);
			};
			g.disableScissor();
			this.contentH = end - y;
			// Görünür alanın dışındaki tıklamalar sayılmaz.
			List<Hit> scrolled = this.hits.subList(fixed, this.hits.size());
			// (Başlık şeridindeki düğmeler, ör. davet kodu, listeden sayılmaz.)
			scrolled.removeIf(h -> h.y() > this.py + 30 && (h.y() + h.h() <= this.listTop || h.y() >= this.listBottom));
		}
		if (this.flash != null && System.currentTimeMillis() < this.flashUntil) {
			int fw = Ui.width(this.flash) + 20;
			Ui.pill(g, this.px + this.pw / 2 - fw / 2 + SIDE_W / 2, this.py + this.ph - 26, fw, 18, 0xF0303032);
			Ui.draw(g, this.flash, this.px + this.pw / 2 - fw / 2 + SIDE_W / 2 + 10, this.py + this.ph - 21, Ui.TEXT);
		}
		super.extractRenderState(g);
	}

	private void side(GuiGraphicsExtractor g, @Nullable JsonObject root) {
		int x = this.px;
		int y = this.py;
		g.fill(x + SIDE_W, y + 1, x + SIDE_W + 1, y + this.ph - 1, 0xFF2E2E32);
		g.blit(GuiPipeline.TEXTURED, CubbyTitleScreen.MARK, x + 14, y + 15, 0.0F, 0.0F, 12, 10, 12, 10);
		Ui.draw(g, Ui.bold("Cubby"), x + 31, y + 16, Ui.TEXT);
		JsonObject me = View.obj(root, "me");
		int ty = y + 38;
		if (me != null) {
			Ui.rect(g, x + 11, ty - 1, 26, 26, 0, 0xFF000000);
			Ui.image(g, View.opt(me, "avatar"), x + 12, ty, 24, 24);
			Ui.frame(g, View.opt(me, "frame"), x + 12, ty, 24);
			Ui.draw(g, Ui.fit(Ui.bold(View.str(me, "name")), SIDE_W - 50), x + 42, ty + 4, Ui.color(View.opt(me, "color"), Ui.TEXT));
			Ui.draw(g, Ui.fit(Ui.text(View.str(me, "title")), SIDE_W - 50), x + 42, ty + 15, Ui.TEXT_2);
			ty += 32;
			Ui.rect(g, x + 10, ty, SIDE_W - 20, 18, 0, 0xFF1C1C1E);
			Ui.icon(g, Ui.COIN, x + 16, ty + 5, Ui.ACCENT);
			Component cc = Ui.bold(View.str(me, "cc"));
			Ui.draw(g, cc, x + 28, ty + 5, Ui.TEXT);
			Ui.draw(g, Ui.bold("CC"), x + 28 + Ui.width(cc) + 4, ty + 5, Ui.ACCENT);
			ty += 28;
		} else {
			ty += 8;
		}
		int badge = View.num(View.obj(root, "friends"), "badge");
		for (Tab t : Tab.values()) {
			boolean on = t == this.tab;
			boolean over = this.hot(g, x + 8, ty, SIDE_W - 16, 20);
			if (on || over) {
				Ui.rect(g, x + 1, ty, SIDE_W - 1, 20, 0, on ? 0xFF2C2C30 : 0xFF222226);
				if (on) {
					Ui.rect(g, x + 1, ty, 2, 20, 0, Ui.ACCENT);
				}
			}
			Ui.draw(g, Ui.trBold(t.key), x + 16, ty + 6, on ? Ui.TEXT : Ui.TEXT_2);
			if (t == Tab.FRIENDS && badge > 0) {
				Component b = Ui.bold(String.valueOf(badge));
				Ui.rect(g, x + SIDE_W - 28, ty + 4, 12, 12, 0, Ui.ACCENT);
				Ui.bevel(g, x + SIDE_W - 28, ty + 4, 12, 12, Ui.ACCENT);
				Ui.drawCentered(g, b, x + SIDE_W - 22, ty + 6, 0xFF102010);
			}
			this.hit(x + 8, ty, SIDE_W - 16, 20, () -> {
				this.tab = t;
				this.slot = 0;
				this.packs.syncBox(t == Tab.PACKS);
			});
			ty += 22;
		}
		Component open = Ui.trBold("cubby.open_in_app");
		int oy = y + this.ph - 24;
		boolean over = this.hot(g, x + 8, oy - 4, SIDE_W - 16, 16);
		Ui.draw(g, open, x + 16, oy, over ? Ui.TEXT : Ui.TEXT_2);
		this.hit(x + 8, oy - 4, SIDE_W - 16, 16, () -> {
			JsonObject a = new JsonObject();
			a.addProperty("type", "open");
			a.addProperty("tab", this.tab.name().toLowerCase());
			Link.action(a);
		});
	}

	private int friends(GuiGraphicsExtractor g, JsonObject root, int x, int y, int w, int closeX) {
		JsonObject fr = View.obj(root, "friends");
		// Davet kodu (başlığın yanında)
		String code = View.str(View.obj(root, "world"), "code");
		if (!code.isEmpty()) {
			Component label = Ui.tr("cubby.invite_code");
			Component c = Ui.bold(code);
			Component copy = Ui.trBold("cubby.copy");
			int bw = Ui.width(copy) + 16;
			int total = 8 + Ui.width(label) + 6 + Ui.width(c) + 6 + bw + 3;
			int bx = closeX - 8 - total;
			Ui.pill(g, bx, this.py + 9, total, 18, 0x14FFFFFF);
			Ui.draw(g, label, bx + 8, this.py + 14, Ui.TEXT_2);
			Ui.draw(g, c, bx + 14 + Ui.width(label), this.py + 14, Ui.TEXT);
			int cbx = bx + total - bw - 2;
			boolean over = this.hot(g, cbx, this.py + 10, bw, 16);
			Ui.button(g, cbx, this.py + 10, bw, 16, over, true, Ui.Tone.PLAIN);
			Ui.draw(g, copy, cbx + 8, this.py + 14, Ui.TEXT);
			this.hit(cbx, this.py + 10, bw, 16, () -> {
				this.minecraft.keyboardHandler.setClipboard(code);
				this.say(Ui.tr("cubby.copied"));
			});
		}
		List<JsonObject> sections = View.list(fr, "sections");
		if (sections.isEmpty()) {
			g.textWithWordWrap(this.font, Ui.tr("cubby.empty.friends"), x, y + 4, w, Ui.TEXT_2, false);
			return y + 20;
		}
		for (JsonObject sec : sections) {
			List<JsonObject> rows = View.list(sec, "rows");
			Component t = Ui.bold(View.str(sec, "title"));
			Ui.draw(g, t, x, y + 2, Ui.TEXT_2);
			Ui.draw(g, Ui.bold(String.valueOf(rows.size())), x + Ui.width(t) + 5, y + 2, Ui.TEXT_3);
			y += 14;
			for (JsonObject row : rows) {
				y = this.friendRow(g, row, x, y, w);
			}
			y += 6;
		}
		return y;
	}

	private int friendRow(GuiGraphicsExtractor g, JsonObject row, int x, int y, int w) {
		int h = 28;
		if (Ui.over(g.mouseX(), g.mouseY(), x - 4, y, w + 8, h)) {
			Ui.rect(g, x - 4, y, w + 8, h, 6, 0x0FFFFFFF);
		}
		String dot = View.str(row, "dot");
		boolean off = dot.equals("off");
		Ui.image(g, View.opt(row, "avatar"), x + 2, y + 4, 20, 20);
		Ui.frame(g, View.opt(row, "frame"), x + 2, y + 4, 20);
		Component name = Ui.bold(View.str(row, "name"));
		Ui.draw(g, name, x + 30, y + 5, off ? Ui.TEXT_2 : Ui.color(View.opt(row, "color"), Ui.TEXT));
		String title = View.str(row, "title");
		if (!title.isEmpty() && !off) {
			Ui.draw(g, Ui.fit(Ui.text(title), 80), x + 34 + Ui.width(name), y + 5, 0xFFE0B84A);
		}
		int sx = x + 30;
		if (!off) {
			Ui.rect(g, sx, y + 17, 4, 4, 2, Ui.ACCENT);
			sx += 7;
		}
		Ui.draw(g, Ui.fit(Ui.text(View.str(row, "status")), w - 140), sx, y + 15, off ? Ui.TEXT_3 : Ui.TEXT_2);
		String id = View.str(row, "id");
		String invite = View.str(row, "invite");
		if (INVITED.contains(id) || invite.equals("sent")) {
			Component sent = Ui.trBold("cubby.invited");
			Ui.draw(g, sent, x + w - Ui.width(sent) - 4, y + 10, Ui.ACCENT);
		} else if (invite.equals("can") && Link.connected()) {
			Component inv = Ui.trBold("cubby.invite");
			int bw = Ui.width(inv) + 16;
			this.button(g, x + w - bw, y + 6, inv, true, () -> {
				JsonObject a = new JsonObject();
				a.addProperty("type", "invite");
				a.addProperty("friend", id);
				this.act(a, () -> INVITED.add(id));
			});
		}
		return y + h + 2;
	}

	private int trophies(GuiGraphicsExtractor g, JsonObject root, int x, int y, int w) {
		JsonObject tr = View.obj(root, "trophies");
		String summary = View.str(tr, "summary");
		if (!summary.isEmpty()) {
			Ui.draw(g, Ui.text(summary), x, y + 2, Ui.TEXT_2);
			y += 16;
		}
		List<JsonObject> items = View.list(tr, "items");
		if (items.isEmpty()) {
			g.textWithWordWrap(this.font, Ui.tr("cubby.empty.trophies"), x, y + 4, w, Ui.TEXT_2, false);
			return y + 20;
		}
		int colW = (w - 8) / 2;
		int cardH = 44;
		for (int i = 0; i < items.size(); i++) {
			JsonObject it = items.get(i);
			int cx = x + (i % 2) * (colW + 8);
			int cy = y + (i / 2) * (cardH + 8);
			Ui.rect(g, cx, cy, colW, cardH, 8, 0x14FFFFFF);
			Ui.image(g, View.opt(it, "icon"), cx + 8, cy + 8, 28, 28);
			Ui.draw(g, Ui.fit(Ui.bold(View.str(it, "name")), colW - 52), cx + 44, cy + 8, Ui.TEXT);
			Ui.draw(g, Ui.fit(Ui.text(View.str(it, "tier")), colW - 52), cx + 44, cy + 19, Ui.color(View.opt(it, "color"), Ui.TEXT_2));
			int barW = colW - 52;
			Ui.pill(g, cx + 44, cy + 32, barW, 4, 0x26FFFFFF);
			int fill = (int) (barW * View.frac(it, "progress"));
			if (fill > 0) {
				Ui.pill(g, cx + 44, cy + 32, Math.max(fill, 4), 4, Ui.ACCENT);
			}
			String detail = View.str(it, "detail");
			if (!detail.isEmpty() && Ui.over(g.mouseX(), g.mouseY(), cx, cy, colW, cardH)) {
				g.setTooltipForNextFrame(this.font, Ui.text(detail), g.mouseX(), g.mouseY());
			}
		}
		return y + ((items.size() + 1) / 2) * (cardH + 8);
	}

	private int cosmetics(GuiGraphicsExtractor g, JsonObject root, int x, int y, int w) {
		List<JsonObject> slots = View.list(View.obj(root, "cosmetics"), "slots");
		if (slots.isEmpty()) {
			return y;
		}
		this.slot = Math.min(this.slot, slots.size() - 1);
		int sx = x;
		for (int i = 0; i < slots.size(); i++) {
			int idx = i;
			Component t = Ui.bold(View.str(slots.get(i), "title"));
			int tw = Ui.width(t) + 16;
			boolean on = i == this.slot;
			boolean over = this.hot(g, sx, y, tw, 16);
			Ui.button(g, sx, y, tw, 16, over, true, on ? Ui.Tone.PRIMARY : Ui.Tone.PLAIN);
			Ui.draw(g, t, sx + 8, y + 4, Ui.TEXT);
			this.hit(sx, y, tw, 16, () -> this.slot = idx);
			sx += tw + 6;
		}
		y += 24;
		JsonObject slot = slots.get(this.slot);
		String slotId = View.str(slot, "slot");
		List<JsonObject> items = View.list(slot, "items");
		int cols = 3;
		int colW = (w - (cols - 1) * 8) / cols;
		int cardH = 74;
		for (int i = 0; i < items.size(); i++) {
			JsonObject it = items.get(i);
			int cx = x + (i % cols) * (colW + 8);
			int cy = y + (i / cols) * (cardH + 8);
			boolean equipped = View.bool(it, "equipped");
			Ui.card(g, cx, cy, colW, cardH, 8, 0x14FFFFFF, equipped ? 0xFF6CC04A : 0x00000000);
			Ui.image(g, View.opt(it, "icon"), cx + colW / 2 - 14, cy + 7, 28, 28);
			Ui.drawCentered(g, Ui.fit(Ui.bold(View.str(it, "name")), colW - 8), cx + colW / 2, cy + 39, Ui.TEXT);
			String id = View.str(it, "id");
			int by = cy + cardH - 22;
			if (!View.bool(it, "owned")) {
				Component p = Ui.text(View.str(it, "price"));
				Ui.drawCentered(g, p, cx + colW / 2, by + 4, Ui.TEXT_2);
			} else if (equipped) {
				Component lab = Ui.trBold("cubby.unequip");
				int bw = Ui.width(lab) + 16;
				this.button(g, cx + colW / 2 - bw / 2, by, lab, false, () -> this.equip(slotId, null));
			} else {
				Component lab = Ui.trBold("cubby.equip");
				int bw = Ui.width(lab) + 16;
				this.button(g, cx + colW / 2 - bw / 2, by, lab, true, () -> this.equip(slotId, id));
			}
		}
		return y + ((items.size() + cols - 1) / cols) * (cardH + 8);
	}

	private void equip(String slot, @Nullable String id) {
		JsonObject a = new JsonObject();
		a.addProperty("type", "equip");
		a.addProperty("slot", slot);
		if (id != null) {
			a.addProperty("id", id);
		}
		// Yeni görünüm Cubby'den olayla gelir.
		this.act(a, () -> {
		});
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		int mx = (int) event.x();
		int my = (int) event.y();
		for (Hit h : List.copyOf(this.hits)) {
			if (Ui.over(mx, my, h.x(), h.y(), h.w(), h.h())) {
				net.minecraft.client.gui.components.AbstractWidget.playButtonClickSound(this.minecraft.getSoundManager());
				h.action().run();
				return true;
			}
		}
		if (!Ui.over(mx, my, this.px, this.py, this.pw, this.ph)) {
			this.onClose();
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}

	@Override
	public boolean mouseScrolled(double x, double y, double scrollX, double scrollY) {
		int max = Math.max(0, this.contentH - (this.listBottom - this.listTop));
		int cur = SCROLL.getOrDefault(this.tab, 0);
		SCROLL.put(this.tab, Math.clamp(cur - (int) (scrollY * 16), 0, max));
		return true;
	}
}
