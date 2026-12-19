package com.quacomes.cubby.ui;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.input.InputWithModifiers;
import net.minecraft.network.chat.Component;
import org.jspecify.annotations.Nullable;

/** Cubby'nin kendi düğmesi: beyaz ana eylem, koyu cam, menü satırı ya da tehlikeli eylem. */
public class CubbyButton extends AbstractButton {
	public enum Style {
		PRIMARY,
		GLASS,
		ROW,
		DANGER,
		SMALL
	}

	private final Style style;
	private final Runnable action;
	private @Nullable String hint;
	private String @Nullable [] icon;
	private boolean warn;
	private boolean chevron;

	private @Nullable AbstractButton target;

	public CubbyButton(int x, int y, int w, int h, Component label, Style style, Runnable action) {
		super(x, y, w, h, label);
		this.style = style;
		this.action = action;
	}

	/**
	 * Oyunun kendi düğmesinin Cubby görünümü: basılınca asıl düğme basılmış gibi olur (oyunun kaydetme,
	 * çıkış gibi mantığı kendi düğmesinde kalır). Asıl düğme etkin değilse bu da etkin değildir.
	 */
	public static CubbyButton proxy(int x, int y, int w, int h, Component label, Style style, AbstractButton target) {
		CubbyButton b = new CubbyButton(x, y, w, h, label, style, () -> {
		});
		b.target = target;
		b.active = target.active;
		return b;
	}

	/** Sağda küçük bir tuş ipucu (ör. "B"). */
	public CubbyButton hint(@Nullable String hint) {
		this.hint = hint;
		return this;
	}

	/** Solda piksel simge ({@link Ui#icon}). */
	public CubbyButton icon(String[] icon) {
		this.icon = icon;
		return this;
	}

	/** Menü satırı tehlikeli bir eylem (kırmızı yazı). */
	public CubbyButton warn() {
		this.warn = true;
		return this;
	}

	/** Menü satırının sağında "başka ekrana gider" oku. */
	public CubbyButton chevron() {
		this.chevron = true;
		return this;
	}

	@Override
	public void onPress(InputWithModifiers input) {
		if (this.target != null) {
			this.target.onPress(input);
			this.active = this.target.active;
			return;
		}
		this.action.run();
	}

	@Override
	protected void extractContents(GuiGraphicsExtractor g) {
		int x = this.getX();
		int y = this.getY();
		int w = this.getWidth();
		int h = this.getHeight();
		boolean hot = this.isHighlighted() && this.active;
		int text = this.style == Style.ROW && this.warn ? Ui.DANGER : Ui.TEXT;
		if (!this.active) {
			text = Ui.TEXT_3;
		}
		if (this.style == Style.ROW) {
			// Kartın içindeki satır: kendi kenarı yok, üstüne gelince açılır ve vurgu çizgisi çıkar.
			if (hot) {
				Ui.rect(g, x, y, w, h, 0, 0xFF2C2C30);
				Ui.rect(g, x, y, 2, h, 0, this.warn ? Ui.DANGER : Ui.ACCENT);
			}
		} else {
			Ui.button(g, x, y, w, h, hot, this.active,
				this.style == Style.PRIMARY ? Ui.Tone.PRIMARY : this.style == Style.DANGER ? Ui.Tone.DANGER : Ui.Tone.PLAIN);
		}
		Component label = Ui.fit(Ui.restyle(this.getMessage(), true), w - 16);
		int ty = y + (h - 8) / 2;
		if (this.style == Style.ROW) {
			int lx = x + 10;
			if (this.icon != null) {
				Ui.icon(g, this.icon, lx, y + (h - this.icon.length) / 2, hot ? text : (text & 0x00FFFFFF) | 0xFF000000);
				lx += this.icon[0].length() + 7;
			}
			Ui.draw(g, label, lx, ty, text);
			if (this.chevron) {
				Ui.icon(g, Ui.CHEVRON, x + w - 12, y + (h - Ui.CHEVRON.length) / 2, hot ? Ui.TEXT : Ui.TEXT_3);
			}
		} else if (this.hint != null) {
			Component k = Ui.bold(this.hint);
			int kw = Ui.width(k) + 8;
			int total = Ui.width(label) + 6 + kw;
			int lx = x + (w - total) / 2;
			Ui.draw(g, label, lx, ty, text);
			Ui.rect(g, lx + Ui.width(label) + 6, ty - 2, kw, 12, 0, 0xFF000000);
			Ui.draw(g, k, lx + Ui.width(label) + 10, ty, Ui.TEXT);
		} else {
			Ui.drawCentered(g, label, x + w / 2, ty, text);
		}
		if (this.isHovered()) {
			g.requestCursor(this.active ? com.mojang.blaze3d.platform.cursor.CursorTypes.POINTING_HAND : com.mojang.blaze3d.platform.cursor.CursorTypes.NOT_ALLOWED);
		}
	}

	@Override
	protected void updateWidgetNarration(NarrationElementOutput output) {
		this.defaultButtonNarrationText(output);
	}
}
