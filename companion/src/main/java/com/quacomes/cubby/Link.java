package com.quacomes.cubby;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.function.Consumer;
import net.minecraft.client.Minecraft;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Cubby uygulamasıyla bağlantı. Olaylar uzun yoklamayla gelir; görünüm ve görseller istenince alınır.
 * Cubby kapalıysa ya da oturum yoksa sessizce bekler; oyun bundan etkilenmez.
 */
public final class Link {
	private static final Logger LOG = LoggerFactory.getLogger("cubby");
	private static final HttpClient HTTP = HttpClient.newBuilder()
		.connectTimeout(Duration.ofSeconds(2))
		.version(HttpClient.Version.HTTP_1_1)
		.build();

	private static volatile @Nullable Session session = Session.load();
	private static volatile @Nullable JsonObject view;
	/** Mod bağlandığı sunucuyu tanıttı ve Cubby onu tanıdı. */
	private static volatile boolean connected;
	private static volatile boolean reachable;
	private static long seq;
	private static @Nullable Consumer<JsonObject> onEvent;
	private static @Nullable Runnable onView;

	private Link() {
	}

	/** Bu oyun Cubby'den açıldı (oturum dosyası var). */
	public static boolean present() {
		return session != null;
	}

	/** Cubby'ye ulaşılabiliyor. */
	public static boolean reachable() {
		return session != null && reachable;
	}

	public static boolean connected() {
		return connected;
	}

	public static @Nullable Session session() {
		return session;
	}

	public static @Nullable JsonObject view() {
		return view;
	}

	public static void start(Consumer<JsonObject> events, Runnable viewChanged) {
		onEvent = events;
		onView = viewChanged;
		Thread t = new Thread(Link::loop, "cubby-link");
		t.setDaemon(true);
		t.start();
	}

	private static void loop() {
		while (true) {
			try {
				Session s = session;
				if (s == null) {
					Thread.sleep(10_000);
					session = Session.load();
					continue;
				}
				if (view == null) {
					fetchView(s);
				}
				poll(s);
				if (!reachable && lastServer != null) {
					// Bağlantı geri geldi: kopukken "bağlı" bayrağı düştü, yeniden tanıtılır.
					LOG.info("Cubby'ye yeniden ulaşıldı; sunucu yeniden tanıtılıyor");
					Minecraft.getInstance().execute(Link::rehello);
				}
				reachable = true;
			} catch (InterruptedException e) {
				return;
			} catch (Exception e) {
				// Cubby kapandı ya da yeniden açıldı (kapı değişir): dosya yeniden okunur.
				if (reachable) {
					LOG.info("Cubby'ye ulaşılamıyor: {}", e.toString());
				}
				reachable = false;
				connected = false;
				try {
					Thread.sleep(5_000);
				} catch (InterruptedException ie) {
					return;
				}
				Session fresh = Session.load();
				if (!Objects.equals(fresh, session)) {
					session = fresh;
					seq = 0;
					view = null;
					Minecraft.getInstance().execute(Link::rehello);
				}
			}
		}
	}

	private static HttpRequest.Builder request(Session s, String path) {
		return HttpRequest.newBuilder(URI.create(s.base() + path))
			.header("Authorization", "Bearer " + s.token())
			.header("X-Cubby-Session", s.id());
	}

	private static void poll(Session s) throws Exception {
		HttpResponse<String> r = HTTP.send(
			request(s, "events?since=" + seq).timeout(Duration.ofSeconds(40)).GET().build(),
			HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
		);
		if (r.statusCode() != 200) {
			throw new IllegalStateException("events " + r.statusCode());
		}
		JsonObject o = JsonParser.parseString(r.body()).getAsJsonObject();
		long next = o.get("seq").getAsLong();
		boolean first = seq == 0;
		seq = next;
		JsonArray list = o.getAsJsonArray("events");
		for (JsonElement e : list) {
			JsonObject ev = e.getAsJsonObject();
			String type = ev.has("type") ? ev.get("type").getAsString() : "";
			if (type.equals("view")) {
				fetchView(s);
			} else if (!first && onEvent != null) {
				// İlk yoklamada eski olaylar yeniden duyurulmaz.
				Consumer<JsonObject> h = onEvent;
				Minecraft.getInstance().execute(() -> h.accept(ev));
			}
		}
	}

	private static void fetchView(Session s) throws Exception {
		HttpResponse<String> r = HTTP.send(
			request(s, "view").timeout(Duration.ofSeconds(5)).GET().build(),
			HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
		);
		if (r.statusCode() == 200) {
			view = JsonParser.parseString(r.body()).getAsJsonObject();
			Runnable h = onView;
			if (h != null) {
				Minecraft.getInstance().execute(h);
			}
		} else if (r.statusCode() != 204) {
			throw new IllegalStateException("view " + r.statusCode());
		}
	}

	/** Görsel (PNG baytları); yoksa null. */
	public static CompletableFuture<byte @Nullable []> asset(String key) {
		Session s = session;
		if (s == null) {
			return CompletableFuture.completedFuture(null);
		}
		return HTTP.sendAsync(request(s, "asset/" + key).timeout(Duration.ofSeconds(5)).GET().build(), HttpResponse.BodyHandlers.ofByteArray())
			.thenApply(r -> r.statusCode() == 200 ? r.body() : null)
			.exceptionally(e -> null);
	}

	private static CompletableFuture<@Nullable JsonObject> post(String path, JsonObject body) {
		Session s = session;
		if (s == null) {
			return CompletableFuture.completedFuture(null);
		}
		HttpRequest req = request(s, path)
			.timeout(Duration.ofSeconds(20))
			.header("Content-Type", "application/json")
			.POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
			.build();
		return HTTP.sendAsync(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
			.thenApply(r -> {
				if (r.statusCode() != 200 || r.body().isEmpty()) {
					return (JsonObject) null;
				}
				return JsonParser.parseString(r.body()).getAsJsonObject();
			})
			.exceptionally(e -> null);
	}

	private static @Nullable String lastServer;
	private static @Nullable String lastPlayer;

	/** Bir sunucuya bağlanıldı: Cubby'ye tanıtılır. Adres oturumunkiyle tutmazsa mod pasif kalır. */
	public static void hello(String server, String player) {
		lastServer = server;
		lastPlayer = player;
		JsonObject b = new JsonObject();
		b.addProperty("server", server);
		b.addProperty("player", player);
		post("hello", b).thenAccept(r -> {
			connected = r != null && r.has("active") && r.get("active").getAsBoolean();
			// Skin, pelerin ve kozmetikler yalnız bağlıyken; tanınmazsa nedeni kayıtta görünsün.
			LOG.info("Cubby {}: sunucu {}", r == null ? "yanıt vermedi" : connected ? "dünyayı tanıdı" : "dünyayı tanımadı", server);
		});
	}

	private static void rehello() {
		if (lastServer != null && lastPlayer != null && Minecraft.getInstance().getConnection() != null) {
			hello(lastServer, lastPlayer);
		}
	}

	public static void bye() {
		lastServer = null;
		lastPlayer = null;
		connected = false;
		post("bye", new JsonObject());
	}

	/** İşlem (davet, giy, Cubby'yi aç); sonuç {@code {ok, error?}}, ulaşılamazsa null. */
	public static CompletableFuture<@Nullable JsonObject> action(JsonObject a) {
		return post("action", a);
	}
}
