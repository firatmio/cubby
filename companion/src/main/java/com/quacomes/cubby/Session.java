package com.quacomes.cubby;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;
import org.jspecify.annotations.Nullable;

/**
 * Cubby'nin bu oyun klasörüne yazdığı oturum ({@code config/cubby/session.json}). Dosya yoksa dünya
 * Cubby'den açılmamıştır ya da Cubby kapalıdır: mod hiçbir şey yapmaz.
 */
public record Session(int port, String token, String id, String address, String world, long joinUntil) {
	/**
	 * Cubby oyunu bu dünya için yeni açtı: ilk ana ekranda kendiliğinden girilir. Bazı launcher'lar
	 * (TLauncher) Quick Play bayrağını komuttan siler; giriş o zaman buradan yapılır.
	 */
	public boolean wantsJoin() {
		return !this.address.isEmpty() && this.joinUntil > System.currentTimeMillis() / 1000L;
	}

	public static Path file() {
		return FabricLoader.getInstance().getGameDir().resolve("config").resolve("cubby").resolve("session.json");
	}

	public static @Nullable Session load() {
		Path p = file();
		try {
			if (!Files.isRegularFile(p)) {
				return null;
			}
			JsonObject o = JsonParser.parseString(Files.readString(p, StandardCharsets.UTF_8)).getAsJsonObject();
			int port = o.get("port").getAsInt();
			String token = o.get("token").getAsString();
			String id = o.get("session").getAsString();
			if (port <= 0 || port > 65535 || token.isEmpty() || id.isEmpty()) {
				return null;
			}
			return new Session(
				port,
				token,
				id,
				o.has("address") ? o.get("address").getAsString() : "",
				o.has("world") ? o.get("world").getAsString() : "",
				o.has("joinUntil") ? o.get("joinUntil").getAsLong() : 0L
			);
		} catch (Exception e) {
			return null;
		}
	}

	public String base() {
		return "http://127.0.0.1:" + this.port + "/v1/";
	}
}
