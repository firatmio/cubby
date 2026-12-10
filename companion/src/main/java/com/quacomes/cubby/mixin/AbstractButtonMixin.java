package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Ui;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Oyunun bütün düğmeleri Cubby düğmesi gibi çizilir (köşeli, opak, Minecraft gibi kabartmalı); yerleşim aynı kalır. */
@Mixin(AbstractButton.class)
public abstract class AbstractButtonMixin extends AbstractWidget {
	private AbstractButtonMixin() {
		super(0, 0, 0, 0, Component.empty());
	}

	@Inject(method = "extractDefaultSprite", at = @At("HEAD"), cancellable = true)
	private void cubby$sprite(GuiGraphicsExtractor graphics, CallbackInfo ci) {
		if (!Link.present()) {
			return;
		}
		Ui.button(graphics, this.getX(), this.getY(), this.getWidth(), this.getHeight(), this.isHighlighted(), this.active, Ui.Tone.PLAIN);
		ci.cancel();
	}

	@ModifyArg(
		method = "extractDefaultLabel",
		at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/AbstractButton;extractScrollingStringOverContents(Lnet/minecraft/client/gui/ActiveTextCollector;Lnet/minecraft/network/chat/Component;I)V"),
		index = 1
	)
	private Component cubby$label(Component message) {
		return Link.present() ? Ui.restyle(message, true) : message;
	}
}
