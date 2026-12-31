using SkiaSharp;

namespace ParkPlanner.Api.Services;

/// <param name="Width">Of the largest file, as is the height.</param>
/// <param name="Files">A WebP file for each of <see cref="PhotoResizer.Widths"/>.</param>
public sealed record ResizedPhoto(int Width, int Height, IReadOnlyDictionary<int, byte[]> Files);

/// <summary>
/// Makes the files the site shows. Drawing them again drops everything that isn't the picture, such as
/// where it was taken, and turns away files that aren't pictures.
/// </summary>
public static class PhotoResizer
{
    /// <summary>scripts/lib/photos.ts and web/src/data/content.ts expect these.</summary>
    public static readonly IReadOnlyList<int> Widths = [480, 1024, 1600];

    private const int Quality = 74;

    /// <summary>The browser sends far less (web/src/lib/photos.ts). A small file can claim to be huge, so this is checked before decoding.</summary>
    private const int MaxSide = 5000, MaxPixels = 16_000_000;

    /// <returns>Null when it isn't a whole JPEG, PNG or WebP picture, or has too many pixels.</returns>
    public static ResizedPhoto? Resize(byte[] file)
    {
        using var data = SKData.CreateCopy(file);
        using var codec = SKCodec.Create(data);
        if (codec?.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp)) return null;
        var (width, height) = (codec.Info.Width, codec.Info.Height);
        if (width > MaxSide || height > MaxSide || (long)width * height > MaxPixels) return null;

        using var srgb = SKColorSpace.CreateSrgb();
        using var full = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul, srgb));
        if (codec.GetPixels(full.Info, full.GetPixels()) != SKCodecResult.Success) return null;

        var files = Widths.ToDictionary(w => w, w => Encode(full, Fit(width, height, w)));
        var largest = Fit(width, height, Widths[^1]);
        return new ResizedPhoto(largest.Width, largest.Height, files);
    }

    /// <summary>Never larger than the original.</summary>
    private static SKSizeI Fit(int width, int height, int target) =>
        width <= target ? new(width, height) : new(target, Math.Max(1, (int)Math.Round((double)height * target / width)));

    private static byte[] Encode(SKBitmap full, SKSizeI size)
    {
        using var resized = size == full.Info.Size ? null
            : full.Resize(full.Info.WithSize(size), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear)) ?? throw new InvalidOperationException("Could not resize the photo.");
        using var pixels = (resized ?? full).PeekPixels();
        using var webp = pixels.Encode(new SKWebpEncoderOptions(SKWebpEncoderCompression.Lossy, Quality)) ?? throw new InvalidOperationException("Could not write the photo.");
        return webp.ToArray();
    }
}
