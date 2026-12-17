package com.quacomes.cubby.mixin;

import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.network.chat.Component;
import org.jspecify.annotations.Nullable;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Sunucunun Tab başlığı ve alt yazısı (Cubby'nin listesi de gösterir). */
@Mixin(PlayerTabOverlay.class)
public interface PlayerTabOverlayAccessor {
	@Accessor("header")
	@Nullable Component cubby$header();

	@Accessor("footer")
	@Nullable Component cubby$footer();
}
