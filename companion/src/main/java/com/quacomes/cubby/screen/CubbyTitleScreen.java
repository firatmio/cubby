package com.quacomes.cubby.screen;

import com.google.gson.JsonObject;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.Session;
import com.quacomes.cubby.ui.CubbyButton;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import java.util.List;
import net.minecraft.SharedConstants;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** Cubby'nin ana menüsü: dünyanın kendisi önde, oyunun menüsü sağda. */
public final class CubbyTitleScreen extends Screen {
	public static final Identifier MARK = Identifier.fromNamespaceAndPath("cubby", "textures/gui/mark.png");
	private static final int MENU_W = 132;
	private static final int ROW_H = 22;
	/** Sağdaki menü kartı: ayarlar, ayırıcı, çıkış. */
	/** Sağdaki menü kartının başlık şeridi. */
	private static final int MENU_HEAD = 20;
	/** Hesap kartında profil bölümünün yüksekliği. */
	private static final int PROFILE_H = 34;
	/** Sağ üstteki hesap kartı: CC şeridi, profil, arkadaşlar satırı. */
	private static final int CHIP_H = 20 + 1 + PROFILE_H + 4 + 22 + 4;
	/** Sağdaki menü kartı: başlık şeridi, ayarlar, çıkış. */
	private static final int MENU_H = MENU_HEAD + 4 + 2 * ROW_H + 4;

	private int chipX;
	private int chipY;
	private int chipW;

	public CubbyTitleScreen() {
		super(Component.translatable("narrator.screen.title"));
	}

	@Override
	protected void init() {
		Session s = Link.session();
		int left = 24;
		int bottom = this.height - 22;
		int playY = bottom - 26;
		CubbyButton play = new CubbyButton(left, playY, 72, 22, Ui.trBold("cubby.play"), CubbyButton.Style.PRIMARY, this::play);
		play.active = s != null && !s.address().isEmpty();
		this.addRenderableWidget(play);
		this.addRenderableWidget(new CubbyButton(left + 78, playY, 96, 22, Ui.trBold("cubby.other_world"), CubbyButton.Style.GLASS, this::otherWorld));

		// Sağdaki menü yalnız ayarlar ve çıkış: Cubby oturumu tek bir dünya için açılır, dünya
		// değiştirmek Cubby'den yapılır (tek oyunculu, sunucu listesi ve Realms burada yok).
		int x = this.width - 16 - MENU_W + 1;
		int y = this.height - 16 - MENU_H + MENU_HEAD + 4;
		this.addRenderableWidget(this.row(x, y, "menu.options", () -> this.minecraft.gui.setScreen(new OptionsScreen(this, this.minecraft.options)))
			.icon(Ui.GEAR).chevron());
		this.addRenderableWidget(this.row(x, y + ROW_H, "menu.quit", this.minecraft::stop).icon(Ui.POWER).warn());
	}

	private CubbyButton row(int x, int y, String key, Runnable action) {
		// Oyunun "Ayarlar..." gibi sonundaki üç noktası satırda gereksiz: yanında ok var.
		String label = Component.translatable(key).getString().replaceAll("(\\.\\.\\.|…)$", "");
		return new CubbyButton(x, y, MENU_W - 2, ROW_H, Component.literal(label), CubbyButton.Style.ROW, action);
	}

	/** Oyun açılınca dünyaya kendiliğinden giriş (bkz. {@link Session#wantsJoin()}). */
	public void autoJoin() {
		Session s = Link.session();
		if (s != null && s.wantsJoin()) {
			this.play();
		}
	}

	private void play() {
		Session s = Link.session();
		if (s == null || s.address().isEmpty()) {
			return;
		}
		// Tek başına oyna: dünya oyunun kendi kayıtlarında (klasör adıyla) tek oyunculu açılır.
		if (s.address().startsWith("solo:")) {
			String folder = s.address().substring("solo:".length());
			this.minecraft.createWorldOpenFlows().openWorld(folder, () -> this.minecraft.gui.setScreen(this));
			return;
		}
		ServerData data = new ServerData(s.world().isEmpty() ? "Cubby" : s.world(), s.address(), ServerData.Type.OTHER);
		ConnectScreen.startConnecting(this, this.minecraft, ServerAddress.parseString(s.address()), data, false, null);
	}

	/** Başka dünyaya geçmek: Cubby'yi Dünyalar'da açar. */
	private void otherWorld() {
		JsonObject a = new JsonObject();
		a.addProperty("type", "open");
		a.addProperty("tab", "worlds");
		Link.action(a);
	}

	@Override
	public boolean shouldCloseOnEsc() {
		return false;
	}

	@Override
	public void extractBackground(GuiGraphicsExtractor g) {
		JsonObject world = View.obj(View.root(), "world");
		String cover = View.opt(world, "cover");
		this.extractPanorama(g);
		if (cover != null) {
			Ui.cover(g, cover, 0, 0, this.width, this.height);
		}
		this.extractBlurredBackground(g);
		g.nextStratum();
		// Soldan sağa kararan perde: yazı okunsun, sağdaki dünya görünsün.
		int bands = Math.max(24, this.width / 2);
		for (int i = 0; i < bands; i++) {
			int a = (int) (0xB0 * (1.0F - (float) i / bands));
			int x0 = this.width * i / bands;
			int x1 = this.width * (i + 1) / bands;
			g.fill(x0, 0, x1, this.height, a << 24 | 0x0C0C0E);
		}
		g.fillGradient(0, this.height / 2, this.width, this.height, 0x00000000, 0x99000000);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g) {
		JsonObject root = View.root();
		JsonObject world = View.obj(root, "world");
		JsonObject me = View.obj(root, "me");
		Session s = Link.session();

		// Sol üst: Cubby
		g.blit(GuiPipeline.TEXTURED, MARK, 18, 15, 0.0F, 0.0F, 14, 12, 14, 12);
		Ui.draw(g, Ui.bold("Cubby"), 37, 17, Ui.TEXT);

		// Sağdaki menü kartı (düğmelerin altında)
		int mx = this.width - 16 - MENU_W;
		int my = this.height - 16 - MENU_H;
		Ui.card(g, mx, my, MENU_W, MENU_H, 0, 0xFF1C1C1E, 0xFF000000);
		Ui.rect(g, mx + 1, my + 1, MENU_W - 2, MENU_HEAD - 1, 0, 0xFF141416);
		Ui.rect(g, mx + 1, my + MENU_HEAD, MENU_W - 2, 1, 0, 0xFF2E2E32);
		Ui.icon(g, Ui.GRASS, mx + 8, my + (MENU_HEAD - Ui.GRASS.length) / 2, Ui.ACCENT);
		Ui.draw(g, Ui.tr("cubby.minecraft", SharedConstants.getCurrentVersion().name()), mx + 20, my + 6, Ui.TEXT_2);

		// Sol alt: dünya
		int left = 24;
		int bottom = this.height - 22;
		int metaY = bottom - 26 - 16;
		String meta = View.str(world, "meta");
		int mxText = left;
		List<String> faces = View.strings(world, "faces");
		if (!meta.isEmpty()) {
			Component m = Ui.text(meta);
			Ui.draw(g, m, left, metaY, Ui.TEXT_2);
			mxText += Ui.width(m) + 8;
		}
		for (int i = 0; i < Math.min(faces.size(), 4); i++) {
			Ui.image(g, faces.get(i), mxText + i * 9, metaY - 1, 10, 10);
		}
		String here = View.str(world, "here");
		if (!here.isEmpty()) {
			Ui.draw(g, Ui.text(here), mxText + Math.min(faces.size(), 4) * 9 + (faces.isEmpty() ? 0 : 5), metaY, Ui.TEXT_2);
		}
		String name = View.str(world, "name");
		if (name.isEmpty() && s != null) {
			name = s.world();
		}
		int maxTitle = this.width - MENU_W - 72;
		// Sığarsa büyük başlık, sığmazsa panel başlığı boyu (ölçeklenmez: harfler keskin kalsın).
		Component title = Ui.display(name);
		int titleH = 24;
		if (Ui.width(title) > maxTitle) {
			title = Ui.fit(Ui.heading(name), maxTitle);
			titleH = 13;
		}
		int titleY = metaY - 8 - titleH;
		Ui.draw(g, title, left, titleY, Ui.TEXT);
		boolean own = !View.bool(world, "joined");
		Ui.draw(g, Ui.trBold(own ? "cubby.kicker.own" : "cubby.kicker.joined"), left, titleY - 13, Ui.ACCENT);

		// Sağ üst: hesap kartı (sağ alttaki menüyle aynı dil: başlık şeridi, satır, ok)
		this.chipW = 0;
		if (me != null) {
			Component n = Ui.fit(Ui.bold(View.str(me, "name")), MENU_W - 44);
			Component sub = Ui.fit(Ui.text(View.str(me, "title")), MENU_W - 44);
			Component cc = Ui.bold(View.str(me, "cc"));
			int badge = View.num(View.obj(root, "friends"), "badge");
			this.chipW = MENU_W;
			this.chipX = this.width - 16 - MENU_W;
			this.chipY = 12;
			int x = this.chipX;
			int y = this.chipY;
			Ui.card(g, x, y, MENU_W, CHIP_H, 0, 0xFF1C1C1E, 0xFF000000);
			// Başlık şeridi: CC bakiyesi
			Ui.rect(g, x + 1, y + 1, MENU_W - 2, MENU_HEAD - 1, 0, 0xFF141416);
			Ui.rect(g, x + 1, y + MENU_HEAD, MENU_W - 2, 1, 0, 0xFF2E2E32);
			Ui.icon(g, Ui.COIN, x + 8, y + (MENU_HEAD - Ui.COIN.length) / 2, Ui.ACCENT);
			Ui.draw(g, cc, x + 20, y + 6, Ui.TEXT);
			Ui.draw(g, Ui.bold("CC"), x + 20 + Ui.width(cc) + 4, y + 6, Ui.ACCENT);
			// Profil: avatar, ad, unvan
			int py = y + MENU_HEAD + 1;
			Ui.rect(g, x + 8, py + 6, 22, 22, 0, 0xFF000000);
			Ui.image(g, View.opt(me, "avatar"), x + 9, py + 7, 20, 20);
			Ui.frame(g, View.opt(me, "frame"), x + 9, py + 7, 20);
			Ui.draw(g, n, x + 36, py + 8, Ui.color(View.opt(me, "color"), Ui.TEXT));
			Ui.draw(g, sub, x + 36, py + 19, Ui.TEXT_2);
			// Satır: arkadaşlar
			int ry = py + PROFILE_H;
			Ui.rect(g, x + 1, ry, MENU_W - 2, 1, 0, 0xFF2E2E32);
			ry += 4;
			int rx = x + 1;
			int rw = MENU_W - 2;
			boolean hot = Ui.over(g.mouseX(), g.mouseY(), rx, ry, rw, ROW_H);
			if (hot) {
				Ui.rect(g, rx, ry, rw, ROW_H, 0, 0xFF2C2C30);
				Ui.rect(g, rx, ry, 2, ROW_H, 0, Ui.ACCENT);
				g.requestCursor(com.mojang.blaze3d.platform.cursor.CursorTypes.POINTING_HAND);
			}
			Ui.icon(g, Ui.FRIENDS, rx + 9, ry + (ROW_H - Ui.FRIENDS.length) / 2, Ui.TEXT);
			Ui.draw(g, Ui.trBold("cubby.tab.friends"), rx + 9 + Ui.FRIENDS[0].length() + 6, ry + (ROW_H - 8) / 2, Ui.TEXT);
			int chev = rx + rw - 12;
			Ui.icon(g, Ui.CHEVRON, chev, ry + (ROW_H - Ui.CHEVRON.length) / 2, hot ? Ui.TEXT : Ui.TEXT_3);
			if (badge > 0) {
				Component b = Ui.bold(String.valueOf(Math.min(badge, 99)));
				int bw = Math.max(12, Ui.width(b) + 6);
				int bx = chev - 6 - bw;
				Ui.rect(g, bx, ry + 5, bw, 12, 0, Ui.ACCENT);
				Ui.bevel(g, bx, ry + 5, bw, 12, Ui.ACCENT);
				Ui.drawCentered(g, b, bx + bw / 2, ry + 7, 0xFF102010);
			}
		} else if (!Link.reachable()) {
			Component off = Ui.tr("cubby.offline");
			Ui.draw(g, off, this.width - 16 - Ui.width(off), 18, Ui.TEXT_2);
		}

		super.extractRenderState(g);
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		if (this.chipW > 0 && Ui.over((int) event.x(), (int) event.y(), this.chipX, this.chipY, this.chipW, CHIP_H)) {
			this.minecraft.gui.setScreen(new CubbyPanel(this, CubbyPanel.Tab.FRIENDS));
			return true;
		}
		return super.mouseClicked(event, doubleClick);
	}
}
