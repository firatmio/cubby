package com.quacomes.cubby.mixin;

import com.quacomes.cubby.Link;
import com.quacomes.cubby.ui.Ui;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Kaydırıcılar: koyu hap, dolan kısım yeşil, yuvarlak beyaz tutamak. */
@Mixin(AbstractSliderButton.class)
public abstract class AbstractSliderButtonMixin extends AbstractWidget {
	@Shadow
	protected double value;

	private AbstractSliderButtonMixin() {
		super(0, 0, 0, 0, Component.empty());
	}

	@Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true)
	private void cubby$draw(GuiGraphicsExtractor graphics, CallbackInfo ci) {
		if (!Link.present()) {
			return;
		}
		int x = this.getX();
		int y = this.getY();
		int w = this.getWidth();
		int h = this.getHeight();
		int r = Math.min(h / 2, 10);
		boolean hot = this.isHighlighted() && this.active;
		// Kaydırıcının yolu çukur (kabartmasız), tutamak kabartmalı.
		Ui.card(graphics, x, y, w, h, 0, this.active ? 0xFF161618 : 0xFF1E1E20, hot ? 0xFFFFFFFF : 0xFF000000);
		int fillW = (int) Math.round(this.value * (w - 2));
		if (fillW > 0) {
			Ui.rect(graphics, x + 1, y + 1, fillW, h - 2, 0, this.active ? 0xFF24361E : 0xFF1E221C);
		}
		// Oyundaki gibi dar dikey tutamak: yazının önünü kapatmaz.
		int knob = 6;
		int kx = x + 1 + (int) Math.round(this.value * (w - 2 - knob));
		Ui.button(graphics, kx, y, knob + 2, h, hot, this.active, Ui.Tone.PLAIN);
		Component label = Ui.fit(Ui.restyle(this.getMessage(), true), w - 12);
		Ui.drawCentered(graphics, label, x + w / 2, y + (h - 8) / 2, this.active ? Ui.TEXT : Ui.TEXT_2);
		ci.cancel();
	}
}
