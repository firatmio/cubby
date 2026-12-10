package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.screen.CubbyTitleScreen;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Dünya Cubby'den açıldıysa ana menü Cubby'nin ana menüsüdür. */
@Mixin(Gui.class)
public abstract class GuiMixin {
	@ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true)
	private Screen cubby$title(Screen screen) {
		if (screen != null && screen.getClass() == TitleScreen.class && Link.present()) {
			return new CubbyTitleScreen();
		}
		return screen;
	}
}
