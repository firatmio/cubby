package com.quacomes.cubby;

import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.InputConstants;
import com.quacomes.cubby.screen.CubbyPanel;
import com.quacomes.cubby.screen.PauseLayout;
import com.quacomes.cubby.ui.CubbyToast;
import com.quacomes.cubby.ui.Notice;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.resources.Identifier;

/**
 * Oyun içi Cubby. Dünya Cubby'den açılmadıysa (oturum dosyası yoksa) hiçbir şey değişmez.
 */
public final class CubbyClient implements ClientModInitializer {
	public static final KeyMapping PANEL_KEY = new KeyMapping(
		"key.cubby.panel",
		InputConstants.KEY_B,
		KeyMapping.Category.register(Identifier.fromNamespaceAndPath("cubby", "main"))
	);

	@Override
	public void onInitializeClient() {
		KeyMappingHelper.registerKeyMapping(PANEL_KEY);
		ClientTickEvents.END_CLIENT_TICK.register(mc -> {
			devOpen(mc);
			if (devPause && mc.player != null && mc.gui.screen() == null) {
				devPause = false;
				mc.pauseGame(false);
			}
			// Açılıştan sonraki ilk ana ekran: Cubby dünyayı yeni açtıysa oyuncu beklemeden girer.
			// Dünyadan çıkıp ana ekrana dönen bir daha sokulmaz.
			if (!autoJoinDone && mc.gui.screen() instanceof com.quacomes.cubby.screen.CubbyTitleScreen title) {
				autoJoinDone = true;
				title.autoJoin();
			}
			while (PANEL_KEY.consumeClick()) {
				if (Link.present() && mc.gui.screen() == null) {
					mc.gui.setScreen(new CubbyPanel(null, CubbyPanel.Tab.FRIENDS));
				}
			}
		});
		ClientPlayConnectionEvents.JOIN.register((handler, sender, mc) -> {
			// Quick Play çalıştıysa oyun dünyada: ana ekrana dönüşte kendiliğinden giriş olmaz.
			autoJoinDone = true;
			if (!Link.present()) {
				return;
			}
			ServerData server = mc.getCurrentServer();
			if (server != null) {
				Link.hello(server.ip, mc.getUser().getName());
			} else if (mc.getSingleplayerServer() != null) {
				// Tek oyunculu dünya (Cubby'nin "Tek başına oyna"sı): dünyanın klasör adıyla.
				java.nio.file.Path root = mc.getSingleplayerServer()
					.getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT)
					.normalize()
					.getFileName();
				if (root != null) {
					Link.hello("solo:" + root, mc.getUser().getName());
				}
			}
		});
		ClientPlayConnectionEvents.DISCONNECT.register((handler, mc) -> {
			if (Link.present()) {
				Link.bye();
			}
		});
		HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("cubby", "notice"), Notice::extract);
		// Tab: oyunun oyuncu listesinin yerine Cubby'ninki (her yerde, tek başına da).
		HudElementRegistry.replaceElement(
			net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements.PLAYER_LIST,
			old -> com.quacomes.cubby.ui.PlayerList::extract);
		// Önce gereksiz ayarlar temizlenir, sonra duraklat menüsü kalan düğmelerin etrafına çizilir.
		net.fabricmc.fabric.api.client.screen.v1.ScreenEvents.AFTER_INIT.register((mc, screen, w, h) -> com.quacomes.cubby.screen.Cleanup.apply(screen));
		PauseLayout.install();
		Link.start(CubbyClient::onEvent, () -> {
		});
	}

	private static boolean devOpened;
	private static boolean autoJoinDone;
	private static boolean devPause;

	/**
	 * Yalnız geliştirme ortamında: {@code CUBBY_DEV_OPEN=friends|trophies|cosmetics|options|disconnect|serverlist|pause} ile panel, görünüm
	 * gelince kendiliğinden açılır (ekranları tıklamadan denemek için).
	 */
	private static void devOpen(Minecraft mc) {
		if (devOpened || !net.fabricmc.loader.api.FabricLoader.getInstance().isDevelopmentEnvironment()) {
			return;
		}
		String want = System.getenv("CUBBY_DEV_OPEN");
		if (want == null || want.isEmpty()) {
			devOpened = true;
			return;
		}
		if (Link.view() == null || !(mc.gui.screen() instanceof com.quacomes.cubby.screen.CubbyTitleScreen title)) {
			return;
		}
		devOpened = true;
		if (want.equals("pause")) {
			// run/saves'teki ilk dünyaya girer (yoksa yeni dünya ekranı); girince duraklat menüsü açılır.
			java.io.File[] saves = mc.gameDirectory.toPath().resolve("saves").toFile().listFiles(java.io.File::isDirectory);
			devPause = true;
			if (saves != null && saves.length > 0) {
				mc.createWorldOpenFlows().openWorld(saves[0].getName(), () -> mc.gui.setScreen(title));
			} else {
				net.minecraft.client.gui.screens.worldselection.CreateWorldScreen.openFresh(mc, () -> mc.gui.setScreen(title));
			}
			return;
		}
		if (want.equals("options")) {
			mc.gui.setScreen(new net.minecraft.client.gui.screens.options.OptionsScreen(title, mc.options));
			return;
		}
		if (want.equals("serverlist")) {
			// Sunucudan çıkınca oyunun açtığı ekran: Cubby oturumunda ana menüye döner.
			mc.gui.setScreen(new net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen(new net.minecraft.client.gui.screens.TitleScreen()));
			return;
		}
		if (want.equals("disconnect")) {
			// Sunucu kapandığında oyunun gösterdiği ekran: "geri" sunucu listesine gider.
			mc.gui.setScreen(new net.minecraft.client.gui.screens.DisconnectedScreen(
				new net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen(new net.minecraft.client.gui.screens.TitleScreen()),
				net.minecraft.network.chat.Component.translatable("disconnect.lost"),
				net.minecraft.network.chat.Component.translatable("disconnect.closed"),
				net.minecraft.network.chat.Component.translatable("gui.toMenu")));
			return;
		}
		CubbyPanel.Tab tab = switch (want) {
			case "trophies" -> CubbyPanel.Tab.TROPHIES;
			case "cosmetics" -> CubbyPanel.Tab.COSMETICS;
			default -> CubbyPanel.Tab.FRIENDS;
		};
		mc.gui.setScreen(new CubbyPanel(title, tab));
	}

	/** Cubby'den gelen olay (oyun iş parçacığında). */
	private static void onEvent(JsonObject ev) {
		Minecraft mc = Minecraft.getInstance();
		switch (View.str(ev, "type")) {
			case "toast" -> mc.gui.toastManager().addToast(new CubbyToast(
				View.str(ev, "title"),
				View.str(ev, "body"),
				View.opt(ev, "icon"),
				Ui.color(View.opt(ev, "color"), Ui.ACCENT)
			));
			case "notice" -> Notice.show(View.str(ev, "text"));
			default -> {
			}
		}
	}
}
