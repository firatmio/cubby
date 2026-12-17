package com.quacomes.cubby.screen;

import com.google.gson.JsonObject;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.network.chat.Component;
import net.minecraft.server.packs.repository.Pack;
import net.minecraft.server.packs.repository.PackRepository;
import org.jspecify.annotations.Nullable;

/**
 * Panelin "Kaynak paketleri" sekmesi. Kurulu: oyunun paket deposundaki bütün paketler (Cubby'ninkiler
 * ve elle konanlar); aç/kapat, sırala, kaldır. Keşfet: Cubby üzerinden Modrinth araması ve kurma.
 * Açma, kapatma ve sıralama oyunun kendi yolunu izler (`options.txt`'i de oyun yazar).
 */
final class PacksView {
	enum Sub {
		INSTALLED("cubby.packs.installed"),
		DISCOVER("cubby.packs.discover");

		final String key;

		Sub(String key) {
			this.key = key;
		}
	}

	private static final String FILE = "file/";
	private static final long DEBOUNCE_MS = 400;

	private final CubbyPanel panel;
	private Sub sub = Sub.INSTALLED;
	private @Nullable EditBox search;
	private boolean scanned;

	private final List<JsonObject> hits = new ArrayList<>();
	private long total;
	private int nextOffset;
	private String query = "";
	private boolean searched;
	private boolean searching;
	private long searchAt;
	/** Kurulmakta olan projeler ve bu oturumda kurulanlar. */
	private final Set<String> installing = new HashSet<>();
	private final Set<String> installedNow = new HashSet<>();
	private boolean applying;

	PacksView(CubbyPanel panel) {
		this.panel = panel;
	}

	// ---- Ekran ----

	/** Arama kutusu; panelin `init`'inde bir kez eklenir. */
	EditBox searchBox(int x, int y, int w) {
		Minecraft mc = Minecraft.getInstance();
		EditBox box = new EditBox(mc.font, x, y, w, 18, Ui.tr("cubby.packs.search"));
		box.setMaxLength(64);
		box.setHint(Ui.tr("cubby.packs.search").withColor(Ui.TEXT_3));
		box.setValue(this.query);
		box.setResponder(v -> {
			if (!v.equals(this.query)) {
				this.query = v;
				this.searchAt = System.currentTimeMillis() + DEBOUNCE_MS;
			}
		});
		this.search = box;
		this.syncBox(false);
		return box;
	}

	/** Arama kutusu yalnız Keşfet açıkken görünür. */
	void syncBox(boolean tabOpen) {
		if (this.search != null) {
			boolean on = tabOpen && this.sub == Sub.DISCOVER;
			this.search.setVisible(on);
			this.search.active = on;
			if (!on) {
				this.search.setFocused(false);
			}
		}
	}

	/** Sabit üst kısım (alt sekmeler, arama kutusu); yüksekliğini döner. */
	int header(GuiGraphicsExtractor g, int x, int y, int w) {
		if (!this.scanned) {
			// Panel açılınca klasör yeniden taranır (Cubby'den ya da elle eklenen paketler görünsün).
			this.scanned = true;
			repo().reload();
		}
		int sx = x;
		for (Sub s : Sub.values()) {
			Component t = Ui.trBold(s.key);
			int tw = Ui.width(t) + 16;
			boolean on = s == this.sub;
			boolean over = this.panel.hot(g, sx, y, tw, 16);
			Ui.button(g, sx, y, tw, 16, over, true, on ? Ui.Tone.PRIMARY : Ui.Tone.PLAIN);
			Ui.draw(g, t, sx + 8, y + 4, Ui.TEXT);
			this.panel.hit(sx, y, tw, 16, () -> {
				this.sub = s;
				this.panel.resetScroll();
				this.syncBox(true);
				if (s == Sub.DISCOVER && !this.searched) {
					this.searchAt = System.currentTimeMillis();
				}
			});
			sx += tw + 6;
		}
		if (this.sub == Sub.INSTALLED) {
			return 24;
		}
		if (this.search != null) {
			this.search.setX(x);
			this.search.setY(y + 22);
			this.search.setWidth(w);
		}
		if (this.searchAt > 0 && System.currentTimeMillis() >= this.searchAt) {
			this.searchAt = 0;
			this.runSearch(true);
		}
		return 46;
	}

	/** Kaydırılan liste; bittiği y'yi döner. */
	int body(GuiGraphicsExtractor g, int x, int y, int w) {
		return this.sub == Sub.INSTALLED ? this.installed(g, x, y, w) : this.discover(g, x, y, w);
	}

	// ---- Kurulu ----

	private static PackRepository repo() {
		return Minecraft.getInstance().getResourcePackRepository();
	}

	private int installed(GuiGraphicsExtractor g, int x, int y, int w) {
		PackRepository repo = repo();
		// Oyun düşükten yükseğe sıralar; listede en üstte en baskın paket.
		List<Pack> on = new ArrayList<>();
		for (Pack p : repo.getSelectedPacks()) {
			if (!hidden(p)) {
				on.add(p);
			}
		}
		java.util.Collections.reverse(on);
		List<Pack> off = new ArrayList<>();
		for (Pack p : repo.getAvailablePacks()) {
			if (!repo.getSelectedIds().contains(p.getId()) && !hidden(p)) {
				off.add(p);
			}
		}
		if (on.stream().allMatch(PacksView::builtIn) && off.isEmpty()) {
			g.textWithWordWrap(Ui.font(), Ui.tr("cubby.packs.empty"), x, y + 4, w, Ui.TEXT_2, false);
			return y + 20;
		}
		y = this.section(g, Ui.trBold("cubby.packs.on_section"), on.size(), x, y);
		for (int i = 0; i < on.size(); i++) {
			y = this.packRow(g, on.get(i), true, i > 0 && movable(on.get(i - 1)), i < on.size() - 1 && movable(on.get(i + 1)), x, y, w);
		}
		if (!off.isEmpty()) {
			y += 6;
			y = this.section(g, Ui.trBold("cubby.packs.off_section"), off.size(), x, y);
			for (Pack p : off) {
				y = this.packRow(g, p, false, false, false, x, y, w);
			}
		}
		return y;
	}

	private int section(GuiGraphicsExtractor g, Component title, int count, int x, int y) {
		Ui.draw(g, title, x, y + 2, Ui.TEXT_2);
		Ui.draw(g, Ui.bold(String.valueOf(count)), x + Ui.width(title) + 5, y + 2, Ui.TEXT_3);
		return y + 14;
	}

	private static java.lang.reflect.@Nullable Method hiddenCheck;
	private static boolean hiddenLooked;

	/**
	 * Fabric'in modlar için açtığı paketler (her mod bir "paket"): oyunun Kaynak Paketleri ekranı
	 * gibi gösterilmez. Fabric bunu kendi arayüzüyle işaretler; sürümü değişirse hiçbiri gizlenmez.
	 */
	private static boolean hidden(Pack p) {
		if (!hiddenLooked) {
			hiddenLooked = true;
			try {
				hiddenCheck = Class.forName("net.fabricmc.fabric.impl.resource.pack.FabricPack").getMethod("fabric$isHidden");
			} catch (ReflectiveOperationException | LinkageError e) {
				hiddenCheck = null;
			}
		}
		if (hiddenCheck == null || !hiddenCheck.getDeclaringClass().isInstance(p)) {
			return false;
		}
		try {
			return Boolean.TRUE.equals(hiddenCheck.invoke(p));
		} catch (ReflectiveOperationException e) {
			return false;
		}
	}

	/** Oyunun kendi paketleri (varsayılan, programmer art…) ve zorunlu olanlar. */
	private static boolean builtIn(Pack p) {
		return p.isRequired() || p.isFixedPosition();
	}

	private static boolean movable(Pack p) {
		return !p.isFixedPosition();
	}

	private int packRow(GuiGraphicsExtractor g, Pack p, boolean selected, boolean canUp, boolean canDown, int x, int y, int w) {
		int h = 28;
		if (Ui.over(g.mouseX(), g.mouseY(), x - 4, y, w + 8, h)) {
			Ui.rect(g, x - 4, y, w + 8, h, 6, 0x0FFFFFFF);
		}
		// Sağdaki düğmeler önce: adın sığacağı genişlik onlara göre.
		int bx = x + w;
		String id = p.getId();
		if (id.startsWith(FILE)) {
			Component rm = Ui.trBold("cubby.packs.remove");
			bx -= Ui.width(rm) + 16;
			this.panel.button(g, bx, y + 6, rm, false, () -> this.remove(p));
			bx -= 4;
		}
		if (!p.isRequired()) {
			Component t = Ui.trBold(selected ? "cubby.packs.disable" : "cubby.packs.enable");
			bx -= Ui.width(t) + 16;
			this.panel.button(g, bx, y + 6, t, !selected, () -> this.toggle(p, !selected));
			bx -= 4;
		}
		if (selected && movable(p)) {
			bx -= 16;
			if (canDown) {
				this.panel.button(g, bx, y + 6, Ui.bold("▼"), false, () -> this.move(p, -1));
			}
			bx -= 18;
			if (canUp) {
				this.panel.button(g, bx, y + 6, Ui.bold("▲"), false, () -> this.move(p, 1));
			}
			bx -= 4;
		}
		int tw = bx - x - 6;
		Ui.draw(g, Ui.fit(Ui.restyle(p.getTitle(), true), tw), x, y + 5, selected ? Ui.TEXT : Ui.TEXT_2);
		Ui.draw(g, Ui.fit(Ui.restyle(p.getDescription(), false), tw), x, y + 16, Ui.TEXT_3);
		return y + h + 2;
	}

	private void toggle(Pack p, boolean on) {
		List<String> ids = new ArrayList<>(repo().getSelectedIds());
		ids.remove(p.getId());
		if (on) {
			ids.add(p.getId());
		}
		this.apply(ids);
	}

	/** `dir` 1: daha baskın (listede yukarı), -1: daha az. */
	private void move(Pack p, int dir) {
		PackRepository repo = repo();
		List<String> ids = new ArrayList<>(repo.getSelectedIds());
		int i = ids.indexOf(p.getId());
		if (i < 0) {
			return;
		}
		// Komşu: gizli mod paketleri atlanır (listede görünen bir sonraki paketle yer değişir).
		int j = i + dir;
		while (j >= 0 && j < ids.size()) {
			Pack other = repo.getPack(ids.get(j));
			if (other == null || !hidden(other)) {
				break;
			}
			j += dir;
		}
		if (j < 0 || j >= ids.size()) {
			return;
		}
		ids.set(i, ids.get(j));
		ids.set(j, p.getId());
		this.apply(ids);
	}

	/** Seçimi uygular: oyunun Seçenekler → Kaynak Paketleri'yle aynı iş (ayar kaydı ve yeniden yükleme). */
	private CompletableFuture<Void> apply(List<String> ids) {
		if (this.applying) {
			return CompletableFuture.completedFuture(null);
		}
		Minecraft mc = Minecraft.getInstance();
		PackRepository repo = repo();
		repo.setSelected(ids);
		Options o = mc.options;
		o.resourcePacks.clear();
		o.incompatibleResourcePacks.clear();
		for (Pack p : repo.getSelectedPacks()) {
			if (!p.isFixedPosition()) {
				o.resourcePacks.add(p.getId());
				if (!p.getCompatibility().isCompatible()) {
					o.incompatibleResourcePacks.add(p.getId());
				}
			}
		}
		o.save();
		this.applying = true;
		return mc.reloadResourcePacks().whenComplete((v, e) -> mc.execute(() -> this.applying = false));
	}

	private void remove(Pack p) {
		String file = p.getId().substring(FILE.length());
		Minecraft mc = Minecraft.getInstance();
		Path path = mc.getResourcePackDirectory().resolve(file);
		if (Files.isDirectory(path)) {
			this.panel.say(Ui.tr("cubby.packs.folder"));
			return;
		}
		List<String> ids = new ArrayList<>(repo().getSelectedIds());
		// Önce kapatılır: oyun dosyayı bırakınca silinebilir.
		CompletableFuture<Void> released = ids.remove(p.getId()) ? this.apply(ids) : CompletableFuture.completedFuture(null);
		released.thenRun(() -> {
			JsonObject a = new JsonObject();
			a.addProperty("type", "packRemove");
			a.addProperty("file", file);
			CompletableFuture<@Nullable JsonObject> viaCubby = Link.connected() ? Link.action(a) : CompletableFuture.completedFuture(null);
			viaCubby.thenAccept(r -> {
				boolean ok = r != null && View.bool(r, "ok");
				if (!ok) {
					// Cubby'nin kurmadığı (elle konmuş) paket ya da Cubby'ye ulaşılamıyor: dosya burada silinir.
					try {
						Files.deleteIfExists(path);
						ok = true;
					} catch (IOException e) {
						ok = false;
					}
				}
				boolean done = ok;
				mc.execute(() -> {
					repo().reload();
					this.panel.say(done ? Ui.tr("cubby.packs.removed") : Ui.tr("cubby.error", "—"));
				});
			});
		});
	}

	// ---- Keşfet ----

	private int discover(GuiGraphicsExtractor g, int x, int y, int w) {
		if (!Link.connected()) {
			g.textWithWordWrap(Ui.font(), Ui.tr("cubby.packs.offline"), x, y + 4, w, Ui.TEXT_2, false);
			return y + 30;
		}
		if (this.hits.isEmpty()) {
			Component msg = Ui.tr(this.searching || !this.searched ? "cubby.packs.searching" : "cubby.packs.no_results");
			g.textWithWordWrap(Ui.font(), msg, x, y + 4, w, Ui.TEXT_2, false);
			return y + 20;
		}
		for (JsonObject hit : this.hits) {
			y = this.hitRow(g, hit, x, y, w);
		}
		if (this.hits.size() < this.total) {
			Component more = Ui.trBold(this.searching ? "cubby.packs.searching" : "cubby.packs.more");
			int bw = Ui.width(more) + 16;
			this.panel.button(g, x + w / 2 - bw / 2, y + 4, more, false, () -> this.runSearch(false));
			y += 26;
		}
		return y;
	}

	private int hitRow(GuiGraphicsExtractor g, JsonObject hit, int x, int y, int w) {
		int h = 30;
		if (Ui.over(g.mouseX(), g.mouseY(), x - 4, y, w + 8, h)) {
			Ui.rect(g, x - 4, y, w + 8, h, 6, 0x0FFFFFFF);
		}
		Ui.rect(g, x, y + 3, 24, 24, 4, 0xFF2B2B2B);
		Ui.image(g, View.opt(hit, "icon"), x, y + 3, 24, 24);
		String id = View.str(hit, "projectId");
		int bx = x + w;
		if (View.bool(hit, "installed") || this.installedNow.contains(id)) {
			Component t = Ui.trBold("cubby.packs.installed_label");
			bx -= Ui.width(t);
			Ui.draw(g, t, bx, y + 11, Ui.ACCENT);
		} else if (this.installing.contains(id)) {
			Component t = Ui.trBold("cubby.packs.installing");
			bx -= Ui.width(t);
			Ui.draw(g, t, bx, y + 11, Ui.TEXT_2);
		} else {
			Component t = Ui.trBold("cubby.packs.install");
			bx -= Ui.width(t) + 16;
			this.panel.button(g, bx, y + 7, t, true, () -> this.install(id));
		}
		int tw = bx - x - 36;
		Ui.draw(g, Ui.fit(Ui.bold(View.str(hit, "title")), tw), x + 30, y + 5, Ui.TEXT);
		String meta = View.str(hit, "author");
		String dl = Ui.tr("cubby.packs.downloads", compact(View.num(hit, "downloads"))).getString();
		Ui.draw(g, Ui.fit(Ui.text(meta.isEmpty() ? dl : meta + " · " + dl), tw), x + 30, y + 17, Ui.TEXT_2);
		String desc = View.str(hit, "description");
		if (!desc.isEmpty() && Ui.over(g.mouseX(), g.mouseY(), x, y, tw + 30, h)) {
			g.setTooltipForNextFrame(Ui.font(), Ui.text(desc), g.mouseX(), g.mouseY());
		}
		return y + h + 2;
	}

	private static String compact(long n) {
		if (n >= 1_000_000) {
			return String.format(Locale.ROOT, "%.1fM", n / 1_000_000.0);
		}
		if (n >= 1_000) {
			return String.format(Locale.ROOT, "%.1fK", n / 1_000.0);
		}
		return String.valueOf(n);
	}

	/** `fresh`: yeni arama (sorgu değişti); değilse sonraki sayfa. */
	private void runSearch(boolean fresh) {
		if (!Link.connected() || this.searching && !fresh) {
			return;
		}
		String q = this.query.trim();
		int offset = fresh ? 0 : this.nextOffset;
		JsonObject a = new JsonObject();
		a.addProperty("type", "packSearch");
		a.addProperty("query", q);
		a.addProperty("offset", offset);
		this.searching = true;
		Link.action(a).thenAccept(r -> Minecraft.getInstance().execute(() -> {
			// Bu arada sorgu değiştiyse eski yanıt atılır.
			if (!q.equals(this.query.trim())) {
				return;
			}
			this.searching = false;
			this.searched = true;
			if (r == null || !View.bool(r, "ok")) {
				String err = View.str(r, "error");
				this.panel.say(Ui.tr("cubby.error", err.isEmpty() ? "—" : err));
				return;
			}
			if (fresh) {
				this.hits.clear();
				this.panel.resetScroll();
			}
			this.hits.addAll(View.list(r, "hits"));
			this.total = View.num(r, "total");
			this.nextOffset = View.num(r, "nextOffset");
		}));
	}

	private void install(String projectId) {
		if (!this.installing.add(projectId)) {
			return;
		}
		JsonObject a = new JsonObject();
		a.addProperty("type", "packInstall");
		a.addProperty("projectId", projectId);
		Link.action(a).thenAccept(r -> Minecraft.getInstance().execute(() -> {
			this.installing.remove(projectId);
			if (r == null || !View.bool(r, "ok")) {
				String err = View.str(r, "error");
				this.panel.say(Ui.tr("cubby.error", err.isEmpty() ? "—" : err));
				return;
			}
			this.installedNow.add(projectId);
			PackRepository repo = repo();
			repo.reload();
			String id = FILE + View.str(r, "file");
			if (repo.isAvailable(id) && !repo.getSelectedIds().contains(id)) {
				List<String> ids = new ArrayList<>(repo.getSelectedIds());
				ids.add(id);
				this.apply(ids);
			}
			this.panel.say(Ui.tr("cubby.packs.added"));
		}));
	}
}
