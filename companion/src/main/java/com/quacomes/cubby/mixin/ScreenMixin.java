package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Ui;
import com.quacomes.cubby.ui.View;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Menülerin arka planı: ana menüdeyken dünyanın kapak görseli (oyun bunu bulanıklaştırır),
 * üstünde koyu bir perde; liste ve kutular opak koyu zemin.
 */
@Mixin(Screen.class)
public abstract class ScreenMixin {
	@Shadow
	public int width;

	@Shadow
	public int height;

	@Inject(method = "extractPanorama", at = @At("TAIL"))
	private void cubby$cover(GuiGraphicsExtractor graphics, CallbackInfo ci) {
		if (!Link.present()) {
			return;
		}
		String cover = View.opt(View.obj(View.root(), "world"), "cover");
		if (cover != null) {
			Ui.cover(graphics, cover, 0, 0, this.width, this.height);
		}
	}

	@Inject(method = "extractMenuBackground(Lnet/minecraft/client/gui/GuiGraphicsExtractor;IIII)V", at = @At("HEAD"), cancellable = true)
	private void cubby$menuBackground(GuiGraphicsExtractor graphics, int x, int y, int width, int height, CallbackInfo ci) {
		if (!Link.present()) {
			return;
		}
		if (x <= 0 && y <= 0 && width >= this.width && height >= this.height) {
			// Bütün ekran: arkadaki görsel görünsün, yazılar okunsun diye kararır.
			graphics.fill(x, y, x + width, y + height, 0x8C0C0C0E);
			graphics.fillGradient(x, y + height / 2, x + width, y + height, 0x00000000, 0x80000000);
		} else {
			// Liste ve kutular: opak koyu zemin, siyah kenar.
			Ui.card(graphics, x, y, width, height, 0, 0xFF1C1C1E, 0xFF000000);
		}
		ci.cancel();
	}
}
