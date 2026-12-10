package com.quacomes.cubby.ui;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.AddressMode;
import com.mojang.renderpearl.api.textures.FilterMode;
import com.mojang.renderpearl.api.textures.GpuSampler;
import java.io.IOException;
import java.nio.file.Path;
import net.minecraft.client.renderer.texture.MipmapStrategy;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.client.renderer.texture.TextureProvider;
import net.minecraft.client.renderer.texture.TextureResources;
import net.minecraft.client.resources.metadata.texture.TextureMetadataSection;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;

/** Bellekteki bir PNG. Küçük (piksel) görseller keskin, büyükler (kapak) yumuşak ölçeklenir. */
final class PngTexture implements TextureProvider<TextureContents, TextureResources> {
	private final byte[] png;
	private final boolean smooth;

	PngTexture(byte[] png, boolean smooth) {
		this.png = png;
		this.smooth = smooth;
	}

	@Override
	public TextureContents prepareState(ResourceManager resourceManager, Identifier identifier) throws IOException {
		NativeImage image = NativeImage.read(this.png);
		return new TextureContents(image, new TextureMetadataSection(this.smooth, true, MipmapStrategy.AUTO, 0.0F));
	}

	@Override
	public TextureContents missingState() {
		return TextureContents.createMissing();
	}

	@Override
	public TextureResources createTexture(TextureContents state, Identifier identifier) {
		FilterMode f = state.blur() ? FilterMode.LINEAR : FilterMode.NEAREST;
		GpuSampler sampler = RenderSystem.getSamplerCache().getSampler(AddressMode.CLAMP_TO_EDGE, AddressMode.CLAMP_TO_EDGE, f, f, false);
		return TextureResources.from2dImage(identifier::toString, state.image(), sampler);
	}

	@Override
	public void dumpContents(Identifier identifier, Path outputDirectory, TextureResources texture) {
		texture.dumpContents(identifier, outputDirectory);
	}

	@Override
	public void releaseTexture(TextureResources texture) {
		texture.close();
	}
}
