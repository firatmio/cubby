package com.quacomes.cubby.mixin;

import com.mojang.authlib.GameProfile;
import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Skins;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Cubby dünyasında oyuncunun skin'i ve pelerini Cubby'de giydiğiyle değişir (bkz. `Skins`). */
@Mixin(PlayerInfo.class)
abstract class PlayerInfoMixin {
	@Shadow
	@Final
	private GameProfile profile;

	@Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
	private void cubby$skin(CallbackInfoReturnable<PlayerSkin> cir) {
		// Yalnız Cubby'nin tanıdığı dünyada (başka sunucularda oyunun kendi skin'i kalır).
		if (!Link.connected()) {
			return;
		}
		PlayerSkin skin = Skins.apply(this.profile, cir.getReturnValue());
		if (skin != null) {
			cir.setReturnValue(skin);
		}
	}
}
