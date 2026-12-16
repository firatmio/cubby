package com.quacomes.cubby.ui;

import com.google.gson.JsonObject;
import com.mojang.authlib.GameProfile;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.jspecify.annotations.Nullable;

/**
 * Cubby skinleri ve pelerinleri: görünümdeki `skins` kayıtları (sen ve bu dünyadaki arkadaşların,
 * Minecraft adlarıyla). Eşleşen oyuncunun skin'i oyunun kendi skin'inin yerine geçer; dokusu henüz
 * yüklenmediyse ya da kayıt yoksa oyununki kalır. Yalnız oyun iş parçacığından.
 */
public final class Skins {
	private record Look(@Nullable String skin, @Nullable String cape, boolean slim) {
	}

	private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger("cubby");
	private static @Nullable JsonObject seen;
	private static String logged = "";
	private static @Nullable Look self;
	private static final Map<String, Look> BY_NAME = new HashMap<>();

	private Skins() {
	}

	/** Oyuncunun Cubby görünümüyle skin'i; değişiklik yoksa null. */
	public static @Nullable PlayerSkin apply(GameProfile profile, PlayerSkin base) {
		refresh();
		Minecraft mc = Minecraft.getInstance();
		Look look = isMe(mc, profile) ? self : BY_NAME.get(profile.name().toLowerCase(Locale.ROOT));
		if (look == null) {
			return null;
		}
		ClientAsset.Texture body = texture(look.skin());
		ClientAsset.Texture cape = texture(look.cape());
		if (body == null && cape == null) {
			return null;
		}
		return new PlayerSkin(
			body != null ? body : base.body(),
			cape != null ? cape : base.cape(),
			// Elytra pelerinin dokusunu kullanır (oyunun kendisi de öyle yapar).
			cape != null ? cape : base.elytra(),
			body != null ? (look.slim() ? PlayerModelType.SLIM : PlayerModelType.WIDE) : base.model(),
			false
		);
	}

	/**
	 * Bu profil sen misin. Çevrimdışı sunucuda (TLauncher, Cubby dünyaları) sunucu adından türeyen bir
	 * UUID verir; başlatıcının hesap kimliği tutmaz. Bu yüzden karakterin sunucudaki kimliğine ve
	 * oyuncu adına da bakılır.
	 */
	private static boolean isMe(Minecraft mc, GameProfile profile) {
		if (mc.isLocalPlayer(profile.id())) {
			return true;
		}
		if (mc.player != null && mc.player.getUUID().equals(profile.id())) {
			return true;
		}
		return profile.name().equalsIgnoreCase(mc.getUser().getName());
	}

	private static ClientAsset.@Nullable Texture texture(@Nullable String key) {
		Assets.Image img = Assets.get(key);
		return img == null ? null : new ClientAsset.ResourceTexture(img.id(), img.id());
	}

	/** Görünüm değiştiyse kayıtları yeniden okur. */
	private static void refresh() {
		JsonObject root = View.root();
		if (root == seen) {
			return;
		}
		seen = root;
		self = null;
		BY_NAME.clear();
		for (JsonObject o : View.list(root, "skins")) {
			Look look = new Look(View.opt(o, "skin"), View.opt(o, "cape"), View.bool(o, "slim"));
			if (View.bool(o, "self")) {
				self = look;
			} else {
				String name = View.opt(o, "player");
				if (name != null) {
					BY_NAME.put(name.toLowerCase(Locale.ROOT), look);
				}
			}
		}
		// Kimin görünümü geldi: çok oyunculu denemede eksik olanı kayıttan bulmak için.
		String now = (self != null ? "sen" : "sen yok") + ", arkadaşlar " + BY_NAME.keySet();
		if (!now.equals(logged)) {
			logged = now;
			LOG.info("Cubby skinleri: {}", now);
		}
	}
}
