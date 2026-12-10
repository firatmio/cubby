package com.quacomes.cubby.ui;

import java.util.List;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.toasts.Toast;
import net.minecraft.client.gui.components.toasts.ToastManager;
import net.minecraft.util.FormattedCharSequence;
import org.jspecify.annotations.Nullable;

/** Sağ üstten kayan Cubby kartı (başarım, arkadaş, davet). */
public final class CubbyToast implements Toast {
	private static final int W = 170;
	private static final long SHOW_MS = 6000L;

	private final String title;
	private final List<FormattedCharSequence> body;
	private final @Nullable String icon;
	private final int accent;
	private Toast.Visibility visibility = Toast.Visibility.SHOW;

	public CubbyToast(String title, String body, @Nullable String icon, int accent) {
		this.title = title;
		this.icon = icon;
		this.accent = accent;
		int textW = W - (icon != null ? 40 : 16) - 6;
		this.body = body.isEmpty() ? List.of() : Ui.font().split(Ui.text(body), textW);
	}

	@Override
	public Toast.Visibility getWantedVisibility() {
		return this.visibility;
	}

	@Override
	public void update(ToastManager manager, long fullyVisibleForMs) {
		if (fullyVisibleForMs >= SHOW_MS * manager.getNotificationDisplayTimeMultiplier()) {
			this.visibility = Toast.Visibility.HIDE;
		}
	}

	@Override
	public int width() {
		return W;
	}

	@Override
	public int height() {
		return Math.max(36, 16 + 10 + Math.min(this.body.size(), 3) * 10);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g, Font font, long fullyVisibleForMs) {
		int h = this.height();
		Ui.card(g, 0, 0, W, h - 2, 10, 0xF21E1E20, 0x22FFFFFF);
		int tx = 10;
		if (this.icon != null) {
			Ui.image(g, this.icon, 8, (h - 2 - 24) / 2, 24, 24);
			tx = 40;
		}
		Ui.draw(g, Ui.fit(Ui.bold(this.title), W - tx - 8), tx, 8, this.accent);
		for (int i = 0; i < Math.min(this.body.size(), 3); i++) {
			g.text(font, this.body.get(i), tx, 19 + i * 10, Ui.TEXT, false);
		}
	}
}
