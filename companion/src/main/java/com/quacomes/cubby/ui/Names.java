package com.quacomes.cubby.ui;

import com.google.gson.JsonObject;
import com.mojang.authlib.GameProfile;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import org.jspecify.annotations.Nullable;

/**
 * Cubby'deki isim rengi ve unvan, oyunda: ad etiketi ve Tab listesi. Görünümdeki `names` kayıtları
 * (sen ve bu dünyadaki arkadaşların, Minecraft adlarıyla). Çok renkli isimler harf harf geçişli.
 * Yalnız oyun iş parçacığından.
 */
public final class Names {
	/** Unvanın rengi (Tab'da ve ad etiketinde ikincil yazı). */
	public static final int TITLE_COLOR = 0xFFAAAAAA;

	/** `friend`: Cubby'deki arkadaşın (oyuncu listesinde işaretlenir). `frame`: Tab'da kafanın çerçevesi (görsel anahtarı). */
	public record Plate(int[] colors, @Nullable String title, boolean friend, @Nullable String frame) {
		/** Rengi ya da unvanı var (yoksa ad etiketi ve Tab oyununki kalır). */
		public boolean decorated() {
			return this.colors.length > 0 || this.title != null;
		}

		/** Oyuncu adı Cubby rengiyle (renk yoksa düz). */
		public MutableComponent name(String name) {
			if (this.colors.length == 0) {
				return Component.literal(name);
			}
			if (this.colors.length == 1 || name.length() < 2) {
				return Component.literal(name).withColor(this.colors[0]);
			}
			MutableComponent out = Component.empty();
			int n = name.length();
			for (int i = 0; i < n; i++) {
				float t = (float) i / (n - 1);
				out.append(Component.literal(String.valueOf(name.charAt(i))).withColor(gradient(this.colors, t)));
			}
			return out;
		}

		public @Nullable Component titleText() {
			return this.title == null ? null : Component.literal(this.title).withColor(TITLE_COLOR);
		}
	}

	private static @Nullable JsonObject seen;
	private static @Nullable Plate self;
	private static final Map<String, Plate> BY_NAME = new HashMap<>();

	private Names() {
	}

	/** Bu oyuncunun Cubby görünümü; yoksa null. */
	public static @Nullable Plate of(GameProfile profile) {
		refresh();
		return Skins.isMe(Minecraft.getInstance(), profile) ? self : BY_NAME.get(profile.name().toLowerCase(Locale.ROOT));
	}

	/** Renkler arasında `t` (0–1) noktasındaki renk. */
	static int gradient(int[] colors, float t) {
		float pos = Math.clamp(t, 0F, 1F) * (colors.length - 1);
		int i = Math.min((int) pos, colors.length - 2);
		float f = pos - i;
		int a = colors[i];
		int b = colors[i + 1];
		int r = Math.round(((a >> 16) & 0xFF) + (((b >> 16) & 0xFF) - ((a >> 16) & 0xFF)) * f);
		int g = Math.round(((a >> 8) & 0xFF) + (((b >> 8) & 0xFF) - ((a >> 8) & 0xFF)) * f);
		int bl = Math.round((a & 0xFF) + ((b & 0xFF) - (a & 0xFF)) * f);
		return r << 16 | g << 8 | bl;
	}

	/** `#rrggbb` → 0xRRGGBB; bozuksa -1. */
	static int hex(@Nullable String s) {
		if (s == null || !s.matches("#[0-9a-fA-F]{6}")) {
			return -1;
		}
		return Integer.parseInt(s.substring(1), 16);
	}

	private static void refresh() {
		JsonObject root = View.root();
		if (root == seen) {
			return;
		}
		seen = root;
		self = null;
		BY_NAME.clear();
		for (JsonObject o : View.list(root, "names")) {
			List<Integer> list = new ArrayList<>();
			for (String c : View.strings(o, "colors")) {
				int v = hex(c);
				if (v >= 0) {
					list.add(v);
				}
			}
			String title = View.opt(o, "title");
			boolean friend = View.bool(o, "friend");
			String frame = View.opt(o, "frame");
			if (list.isEmpty() && title == null && !friend && frame == null) {
				continue;
			}
			Plate plate = new Plate(list.stream().mapToInt(Integer::intValue).toArray(), title, friend, frame);
			if (View.bool(o, "self")) {
				self = plate;
			} else {
				String name = View.opt(o, "player");
				if (name != null) {
					BY_NAME.put(name.toLowerCase(Locale.ROOT), plate);
				}
			}
		}
	}
}
