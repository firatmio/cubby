package com.quacomes.cubby.ui;

import com.quacomes.cubby.Link;
import java.util.LinkedHashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.jspecify.annotations.Nullable;

/**
 * Cubby'nin hazırladığı görseller (profil resmi, kupa, kozmetik, dünya kapağı). Anahtar içeriğe göre
 * değişir (Cubby sürüm ekler), bu yüzden bir kez yüklenen görsel yeniden sorulmaz.
 */
public final class Assets {
	private static final int MAX = 300;

	public record Image(Identifier id, int width, int height) {
	}

	private static final Map<String, @Nullable Image> LOADED = new LinkedHashMap<>(64, 0.75F, true);
	private static final Map<String, Boolean> PENDING = new LinkedHashMap<>();

	private Assets() {
	}

	/** Hazırsa görsel; değilse yüklemeye başlar ve null döner. Yalnız oyun iş parçacığından. */
	public static @Nullable Image get(@Nullable String key) {
		if (key == null || key.isEmpty()) {
			return null;
		}
		if (LOADED.containsKey(key)) {
			return LOADED.get(key);
		}
		if (PENDING.putIfAbsent(key, Boolean.TRUE) == null) {
			Link.asset(key).thenAccept(bytes -> Minecraft.getInstance().execute(() -> loaded(key, bytes)));
		}
		return null;
	}

	private static void loaded(String key, byte @Nullable [] bytes) {
		PENDING.remove(key);
		if (bytes == null || bytes.length < 24) {
			// Bulunamadı: bir süre sonra yeniden denenir (görünüm yenilenince).
			return;
		}
		int w = readInt(bytes, 16);
		int h = readInt(bytes, 20);
		Identifier id = Identifier.fromNamespaceAndPath("cubby", "asset/" + key);
		Minecraft.getInstance().getTextureManager().registerProvider(id, new PngTexture(bytes, Math.max(w, h) > 128));
		LOADED.put(key, new Image(id, w, h));
		while (LOADED.size() > MAX) {
			String oldest = LOADED.keySet().iterator().next();
			Image old = LOADED.remove(oldest);
			if (old != null) {
				Minecraft.getInstance().getTextureManager().release(old.id());
			}
		}
	}

	/** PNG IHDR: genişlik 16., yükseklik 20. bayttan. */
	private static int readInt(byte[] b, int at) {
		return (b[at] & 0xFF) << 24 | (b[at + 1] & 0xFF) << 16 | (b[at + 2] & 0xFF) << 8 | b[at + 3] & 0xFF;
	}
}
