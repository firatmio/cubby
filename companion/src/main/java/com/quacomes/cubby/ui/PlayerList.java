package com.quacomes.cubby.ui;

import com.google.gson.JsonObject;
import com.quacomes.cubby.mixin.PlayerTabOverlayAccessor;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.PlayerFaceExtractor;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.GameType;
import net.minecraft.world.scores.DisplaySlot;
import net.minecraft.world.scores.Objective;
import net.minecraft.world.scores.ReadOnlyScoreInfo;
import net.minecraft.world.scores.ScoreHolder;
import net.minecraft.world.scores.Scoreboard;
import net.minecraft.world.scores.criteria.ObjectiveCriteria;
import org.jspecify.annotations.Nullable;

/**
 * Tab'a basılınca oyunun oyuncu listesinin yerine Cubby'nin listesi: üstte dünya, satırlarda kafa,
 * Cubby rengi ve unvanı, arkadaş işareti, oyun modu, skor ve ping. Her yerde (tek başına da;
 * oyun tek oyunculuda listeyi göstermez). Sunucunun Tab başlığı ve alt yazısı korunur.
 */
public final class PlayerList {
	private static final int ROW_H = 20;
	private static final int PER_COL = 20;
	private static final int MAX_COLS = 2;
	private static final int COL_W = 220;
	private static final int FRIEND = 0xFF6CC04A;

	private PlayerList() {
	}

	private record Row(PlayerInfo info, Names.@Nullable Plate plate, boolean me) {
	}

	public static void extract(GuiGraphicsExtractor g) {
		Minecraft mc = Minecraft.getInstance();
		ClientPacketListener conn = mc.getConnection();
		if (conn == null || mc.level == null || mc.gui.screen() != null || !mc.options.keyPlayerList.isDown()) {
			return;
		}
		boolean solo = mc.isLocalServer();
		boolean cubby = com.quacomes.cubby.Link.connected();
		List<Row> rows = new ArrayList<>();
		for (PlayerInfo info : conn.getListedOnlinePlayers()) {
			boolean me = mc.player != null && info.getProfile().id().equals(mc.player.getUUID());
			rows.add(new Row(info, cubby ? Names.of(info.getProfile()) : null, me));
		}
		// Sen en üstte, sonra arkadaşların, sonra ada göre.
		rows.sort(Comparator.<Row>comparingInt(r -> r.me() ? 0 : r.plate() != null && r.plate().friend() ? 1 : 2)
			.thenComparing(r -> r.info().getProfile().name().toLowerCase(Locale.ROOT)));

		Scoreboard board = mc.level.getScoreboard();
		Objective objective = board.getDisplayObjective(DisplaySlot.LIST);

		int shown = Math.min(rows.size(), PER_COL * MAX_COLS);
		int cols = shown > PER_COL ? 2 : 1;
		int perCol = cols == 1 ? shown : (shown + 1) / 2;
		int w = Math.min(g.guiWidth() - 16, cols * COL_W + (cols - 1) * 8 + 20);
		int colW = (w - 20 - (cols - 1) * 8) / cols;

		// Başlık: dünyanın adı, meta, davet kodu.
		JsonObject world = cubby ? View.obj(View.root(), "world") : null;
		String title = View.str(world, "name");
		String meta = View.str(world, "meta");
		if (title.isEmpty()) {
			ServerData server = mc.getCurrentServer();
			if (solo && mc.getSingleplayerServer() != null) {
				title = mc.getSingleplayerServer().getWorldData().getLevelName();
			} else if (server != null) {
				title = server.name.isEmpty() ? server.ip : server.name;
			}
		}
		String count = Ui.tr("cubby.list.players", rows.size()).getString();
		Component metaLine = Ui.text(meta.isEmpty() ? count : meta + " · " + count);
		String code = View.str(world, "code");

		PlayerTabOverlayAccessor tab = (PlayerTabOverlayAccessor) mc.gui.hud.getTabList();
		Component header = tab.cubby$header();
		Component footer = tab.cubby$footer();
		List<net.minecraft.util.FormattedCharSequence> headLines = header == null ? List.of() : Ui.font().split(header, w - 20);
		List<net.minecraft.util.FormattedCharSequence> footLines = footer == null ? List.of() : Ui.font().split(footer, w - 20);

		int more = rows.size() - shown;
		int h = 12 + 12 + 12 + (headLines.isEmpty() ? 0 : headLines.size() * 10 + 4) + 6
			+ perCol * ROW_H + (more > 0 ? 14 : 0) + (footLines.isEmpty() ? 0 : footLines.size() * 10 + 6) + 8;
		int x = (g.guiWidth() - w) / 2;
		int y = 10;
		Ui.card(g, x, y, w, h, 0, 0xF01C1C1E, 0xFF000000);

		int cy = y + 10;
		Ui.draw(g, Ui.fit(Ui.bold(title.isEmpty() ? "Minecraft" : title), w - 40 - (code.isEmpty() ? 0 : 90)), x + 10, cy, Ui.TEXT);
		if (!code.isEmpty()) {
			Component c = Ui.bold(code);
			Ui.draw(g, c, x + w - 10 - Ui.width(c), cy, Ui.ACCENT);
		}
		cy += 12;
		Ui.draw(g, Ui.fit(metaLine, w - 20), x + 10, cy, Ui.TEXT_2);
		cy += 14;
		for (var line : headLines) {
			g.text(Ui.font(), line, x + (w - Ui.font().width(line)) / 2, cy, Ui.TEXT, true);
			cy += 10;
		}
		if (!headLines.isEmpty()) {
			cy += 4;
		}
		Ui.rect(g, x + 1, cy, w - 2, 1, 0, 0xFF2E2E32);
		cy += 6;

		for (int i = 0; i < shown; i++) {
			int col = i / perCol;
			int rx = x + 10 + col * (colW + 8);
			int ry = cy + (i % perCol) * ROW_H;
			row(g, rows.get(i), rx, ry, colW, solo, board, objective);
		}
		cy += perCol * ROW_H;
		if (more > 0) {
			Ui.drawCentered(g, Ui.tr("cubby.list.more", more), x + w / 2, cy + 2, Ui.TEXT_3);
			cy += 14;
		}
		if (!footLines.isEmpty()) {
			cy += 4;
			for (var line : footLines) {
				g.text(Ui.font(), line, x + (w - Ui.font().width(line)) / 2, cy, Ui.TEXT_2, true);
				cy += 10;
			}
		}
	}

	private static void row(GuiGraphicsExtractor g, Row r, int x, int y, int w, boolean solo, Scoreboard board, @Nullable Objective objective) {
		PlayerInfo info = r.info();
		if (r.me()) {
			// Kafanın çevresinde her yanda 2 px.
			Ui.rect(g, x - 2, y - 1, w + 4, ROW_H, 0, 0x14FFFFFF);
		}
		PlayerFaceExtractor.extractRenderState(g, info.getSkin(), x, y + 1, 16);
		if (r.plate() != null) {
			Ui.frame(g, r.plate().frame(), x, y + 1, 16);
		}
		int right = x + w;
		// Ping (tek başına oynarken anlamsız).
		if (!solo) {
			right -= 12;
			ping(g, right, y + 5, info.getLatency());
			right -= 4;
		}
		// Skor ya da can (sunucu listeye bir hedef koyduysa).
		if (objective != null) {
			ReadOnlyScoreInfo score = board.getPlayerScoreInfo(ScoreHolder.fromGameProfile(info.getProfile()), objective);
			if (score != null) {
				boolean hearts = objective.getRenderType() == ObjectiveCriteria.RenderType.HEARTS;
				Component s = Ui.bold(hearts ? "❤ " + score.value() : String.valueOf(score.value()));
				right -= Ui.width(s);
				Ui.draw(g, s, right, y + 5, hearts ? 0xFFFF5555 : 0xFFFFFF55);
				right -= 6;
			}
		}
		// Oyun modu (hayatta kalmada yazılmaz).
		String mode = switch (info.getGameMode() == null ? GameType.SURVIVAL : info.getGameMode()) {
			case CREATIVE -> "cubby.list.creative";
			case SPECTATOR -> "cubby.list.spectator";
			case ADVENTURE -> "cubby.list.adventure";
			default -> null;
		};
		if (mode != null) {
			Component m = Ui.tr(mode);
			right -= Ui.width(m);
			Ui.draw(g, m, right, y + 5, Ui.TEXT_3);
			right -= 6;
		}
		int nx = x + 22;
		Names.Plate plate = r.plate();
		if (plate != null && plate.friend()) {
			Ui.rect(g, nx, y + 7, 4, 4, 2, FRIEND);
			nx += 8;
		}
		Component name = plate != null && plate.colors().length > 0 && info.getTeam() == null && info.getTabListDisplayName() == null
			? plate.name(info.getProfile().name())
			: Minecraft.getInstance().gui.hud.getTabList().getNameForDisplay(info);
		int room = right - nx - 4;
		Component title = plate == null ? null : plate.titleText();
		Component shownName = Ui.fit(name, room);
		Ui.draw(g, shownName, nx, y + 5, info.getGameMode() == GameType.SPECTATOR ? Ui.TEXT_3 : Ui.TEXT);
		int tx = nx + Ui.width(shownName) + 6;
		if (title != null && tx < right - 20) {
			Ui.draw(g, Ui.fit(title, right - tx - 4), tx, y + 5, Names.TITLE_COLOR);
		}
	}

	/** Beş çubuklu ping: iyi bağlantıda hepsi yeşil. */
	private static void ping(GuiGraphicsExtractor g, int x, int y, int latency) {
		int bars = latency < 0 ? 0 : latency < 150 ? 5 : latency < 300 ? 4 : latency < 600 ? 3 : latency < 1000 ? 2 : 1;
		int on = bars >= 4 ? FRIEND : bars >= 3 ? 0xFFE0B84A : 0xFFFF6B6B;
		for (int i = 0; i < 5; i++) {
			int bh = 2 + i * 2;
			g.fill(x + i * 2, y + 10 - bh, x + i * 2 + 1, y + 10, i < bars ? on : 0xFF3D3D3D);
		}
	}
}
