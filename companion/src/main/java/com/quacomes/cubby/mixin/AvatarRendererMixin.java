package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Names;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Ad etiketinde Cubby isim rengi; unvan adın altında ikinci satır (oyunun skor satırının yeri: ad
 * kendiliğinden bir satır yukarı çıkar). Sunucu takım ya da skor satırı kullanıyorsa oyununki kalır.
 */
@Mixin(AvatarRenderer.class)
abstract class AvatarRendererMixin {
	@Inject(method = "extractRenderState(Lnet/minecraft/world/entity/Avatar;Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;F)V", at = @At("TAIL"))
	private void cubby$nameTag(net.minecraft.world.entity.Avatar entity, AvatarRenderState state, float partialTick, CallbackInfo ci) {
		if (state.nameTag == null || !Link.connected() || !(entity instanceof Player player) || player.getTeam() != null) {
			return;
		}
		Names.Plate plate = Names.of(player.getGameProfile());
		if (plate == null || !plate.decorated()) {
			return;
		}
		state.nameTag = plate.name(player.getGameProfile().name());
		if (state.scoreText == null) {
			state.scoreText = plate.titleText();
		}
	}
}
