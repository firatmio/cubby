package com.quacomes.cubby.ui;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.quacomes.cubby.Link;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * Cubby'nin hazırladığı görünümün güvenli okuyucusu. Eksik ya da bozuk alanlar boş döner; mod hiçbir
 * zaman görünüm yüzünden çökmez.
 */
public final class View {
	private View() {
	}

	public static @Nullable JsonObject root() {
		return Link.view();
	}

	public static @Nullable JsonObject obj(@Nullable JsonObject o, String key) {
		if (o == null) {
			return null;
		}
		JsonElement e = o.get(key);
		return e != null && e.isJsonObject() ? e.getAsJsonObject() : null;
	}

	public static List<JsonObject> list(@Nullable JsonObject o, String key) {
		List<JsonObject> out = new ArrayList<>();
		if (o == null) {
			return out;
		}
		JsonElement e = o.get(key);
		if (e == null || !e.isJsonArray()) {
			return out;
		}
		for (JsonElement x : e.getAsJsonArray()) {
			if (x.isJsonObject()) {
				out.add(x.getAsJsonObject());
			}
		}
		return out;
	}

	public static List<String> strings(@Nullable JsonObject o, String key) {
		List<String> out = new ArrayList<>();
		if (o == null || !(o.get(key) instanceof JsonArray a)) {
			return out;
		}
		for (JsonElement x : a) {
			if (x.isJsonPrimitive()) {
				out.add(x.getAsString());
			}
		}
		return out;
	}

	public static String str(@Nullable JsonObject o, String key) {
		if (o == null) {
			return "";
		}
		JsonElement e = o.get(key);
		return e != null && e.isJsonPrimitive() ? e.getAsString() : "";
	}

	public static @Nullable String opt(@Nullable JsonObject o, String key) {
		String s = str(o, key);
		return s.isEmpty() ? null : s;
	}

	public static boolean bool(@Nullable JsonObject o, String key) {
		if (o == null) {
			return false;
		}
		JsonElement e = o.get(key);
		return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() && e.getAsBoolean();
	}

	public static int num(@Nullable JsonObject o, String key) {
		if (o == null) {
			return 0;
		}
		JsonElement e = o.get(key);
		try {
			return e != null && e.isJsonPrimitive() ? e.getAsInt() : 0;
		} catch (NumberFormatException ex) {
			return 0;
		}
	}

	public static float frac(@Nullable JsonObject o, String key) {
		if (o == null) {
			return 0.0F;
		}
		JsonElement e = o.get(key);
		try {
			return e != null && e.isJsonPrimitive() ? Math.clamp(e.getAsFloat(), 0.0F, 1.0F) : 0.0F;
		} catch (NumberFormatException ex) {
			return 0.0F;
		}
	}
}
