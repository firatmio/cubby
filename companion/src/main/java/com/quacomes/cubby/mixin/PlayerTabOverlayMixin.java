package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Names;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.world.level.GameType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Tab listesinde Cubby isim rengi ve unvan. Sunucu adı kendisi süslüyorsa (takım rengi, özel ad)
 * ya da oyuncu izleyicideyse oyununki kalır.
 */
@Mixin(PlayerTabOverlay.class)
abstract class PlayerTabOverlayMixin {
	@Inject(method = "getNameForDisplay", at = @At("RETURN"), cancellable = true)
	private void cubby$name(PlayerInfo info, CallbackInfoReturnable<Component> cir) {
		if (!Link.connected() || info.getTabListDisplayName() != null || info.getTeam() != null || info.getGameMode() == GameType.SPECTATOR) {
			return;
		}
		Names.Plate plate = Names.of(info.getProfile());
		if (plate == null || !plate.decorated()) {
			return;
		}
		MutableComponent out = plate.name(info.getProfile().name());
		Component title = plate.titleText();
		if (title != null) {
			out.append(Component.literal("  ")).append(title);
		}
		cir.setReturnValue(out);
	}
}
