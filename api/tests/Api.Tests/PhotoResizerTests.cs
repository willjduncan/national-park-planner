using System.Text;
using ParkPlanner.Api.Services;
using SkiaSharp;

namespace ParkPlanner.Api.Tests;

/// <summary>These also show that the image library loads: checks run on Linux, and most work happens on a Mac.</summary>
public class PhotoResizerTests
{
    /// <summary>Red on the left, blue on the right.</summary>
    internal static byte[] Picture(int width, int height, SKEncodedImageFormat format = SKEncodedImageFormat.Jpeg)
    {
        using var bitmap = new SKBitmap(width, height);
        using var canvas = new SKCanvas(bitmap);
        using var blue = new SKPaint { Color = SKColors.Blue };
        canvas.Clear(SKColors.Red);
        canvas.DrawRect(width / 2f, 0, width / 2f, height, blue);
        canvas.Flush();
        using var data = bitmap.Encode(format, 90);
        return data.ToArray();
    }

    /// <summary>Adds an EXIF block right after the start of a JPEG, where phones put it.</summary>
    private static byte[] WithExif(byte[] jpeg, string secret)
    {
        byte[] exif = [.. "Exif\0\0"u8, .. "MM\0*\0\0\0\b\0\0\0\0\0\0"u8, .. Encoding.ASCII.GetBytes(secret)];
        var length = exif.Length + 2;
        return [.. jpeg[..2], 0xFF, 0xE1, (byte)(length >> 8), (byte)length, .. exif, .. jpeg[2..]];
    }

    [Theory]
    [InlineData(1600, 1200, 1600, 1200, 480, 360)]
    [InlineData(1600, 2133, 1600, 2133, 480, 640)]
    [InlineData(3200, 1000, 1600, 500, 480, 150)]
    [InlineData(1000, 800, 1000, 800, 480, 384)] // Never enlarged.
    [InlineData(300, 200, 300, 200, 300, 200)]
    public void Makes_every_size(int width, int height, int largeWidth, int largeHeight, int smallWidth, int smallHeight)
    {
        var photo = PhotoResizer.Resize(Picture(width, height))!;
        Assert.Equal((largeWidth, largeHeight), (photo.Width, photo.Height));
        Assert.Equal([480, 1024, 1600], photo.Files.Keys.Order());
        Assert.Equal((largeWidth, largeHeight), SizeOf(photo.Files[1600]));
        Assert.Equal((smallWidth, smallHeight), SizeOf(photo.Files[480]));
    }

    [Theory]
    [InlineData(SKEncodedImageFormat.Jpeg)]
    [InlineData(SKEncodedImageFormat.Png)]
    [InlineData(SKEncodedImageFormat.Webp)]
    public void Keeps_the_picture(SKEncodedImageFormat format)
    {
        using var small = SKBitmap.Decode(PhotoResizer.Resize(Picture(1200, 900, format))!.Files[480]);
        var (left, right) = (small.GetPixel(60, 180), small.GetPixel(420, 180));
        Assert.True(left.Red > 230 && left.Blue < 30, $"left is {left}");
        Assert.True(right.Blue > 230 && right.Red < 30, $"right is {right}");
    }

    [Fact]
    public void Drops_everything_that_is_not_the_picture()
    {
        var original = WithExif(Picture(800, 600), "GPS 37.2,-113.0");
        Assert.Contains("GPS 37.2", Encoding.Latin1.GetString(original));
        foreach (var file in PhotoResizer.Resize(original)!.Files.Values)
        {
            var text = Encoding.Latin1.GetString(file);
            Assert.DoesNotContain("GPS", text);
            Assert.DoesNotContain("EXIF", text, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public void Turns_away_what_is_not_a_whole_picture()
    {
        var picture = Picture(1600, 1200);
        Assert.Null(PhotoResizer.Resize([]));
        Assert.Null(PhotoResizer.Resize("<svg onload='alert(1)'/>"u8.ToArray()));
        Assert.Null(PhotoResizer.Resize(picture[..(picture.Length / 2)]));
        Assert.Null(PhotoResizer.Resize(Picture(5001, 10)));
        Assert.Null(PhotoResizer.Resize(Picture(4500, 4500)));
    }

    private static (int, int) SizeOf(byte[] file)
    {
        using var codec = SKCodec.Create(new MemoryStream(file));
        Assert.Equal(SKEncodedImageFormat.Webp, codec.EncodedFormat);
        return (codec.Info.Width, codec.Info.Height);
    }
}
