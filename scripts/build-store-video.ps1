$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$output = Join-Path $root 'store-assets/google-play'
$work = Join-Path $root 'temp/store-video'
New-Item -ItemType Directory -Force -Path $work,$output | Out-Null
$ffmpeg = Join-Path $root 'temp/audio-loudness/ffmpeg.exe'
if (!(Test-Path $ffmpeg)) { throw 'Local FFmpeg is required.' }

function Text($value, $x, $y, $width, $size, $color = '#FFF6E8') {
  $font = [Drawing.Font]::new('Segoe UI', $size, [Drawing.FontStyle]::Bold, [Drawing.GraphicsUnit]::Pixel)
  $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color))
  $format = [Drawing.StringFormat]::new()
  $format.Alignment = [Drawing.StringAlignment]::Center
  $g.DrawString($value, $font, $brush, [Drawing.RectangleF]::new($x,$y,$width,180), $format)
  $font.Dispose(); $brush.Dispose(); $format.Dispose()
}
function Picture($file, $x, $y, $width, $height) {
  $image = [Drawing.Image]::FromFile((Join-Path $root $file))
  $scale = [Math]::Min($width/$image.Width, $height/$image.Height)
  $w = [int]($image.Width*$scale); $h = [int]($image.Height*$scale)
  $g.DrawImage($image, [Drawing.Rectangle]::new([int]($x+($width-$w)/2),[int]($y+($height-$h)/2),$w,$h))
  $image.Dispose()
}
function PhotoCard($file, $label, $x) {
  $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#FFF6E8'))
  $g.FillRectangle($brush,$x,270,520,640); $brush.Dispose()
  Picture $file ($x+16) 286 488 488
  Text $label ($x+10) 805 500 36 '#48291A'
}
for ($scene=0; $scene -lt 5; $scene++) {
  $bitmap = [Drawing.Bitmap]::new(1920,1080,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $bg = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,1920,1080),[Drawing.ColorTranslator]::FromHtml('#3C170D'),[Drawing.ColorTranslator]::FromHtml('#B64208'),35)
  $g.FillRectangle($bg,0,0,1920,1080); $bg.Dispose()
  switch ($scene) {
    0 {
      Picture 'img/doggydex.png' 75 130 930 590
      Picture 'assets/images/icon.png' 1060 135 760 760
      Text 'How well do you know dogs?' 70 735 930 64
      Text 'Meet your next favourite quiz.' 70 845 930 38 '#FFD36B'
    }
    1 {
      Text 'Guess the breed.' 120 90 1680 88
      PhotoCard 'img/golden_retriever_golden.jpg' 'Golden Retriever' 120
      PhotoCard 'img/siberian_husky_black_white.jpg' 'Siberian Husky' 700
      PhotoCard 'img/labrador_retriever_black.jpg' 'Labrador Retriever' 1280
      Text 'Put your dog knowledge to the test.' 120 955 1680 40 '#FFD36B'
    }
    2 {
      Text 'Discover more with every quiz.' 100 90 1720 80
      PhotoCard 'img/labrador_retriever_yellow.jpg' 'Yellow' 120
      PhotoCard 'img/labrador_retriever_chocolate.jpg' 'Chocolate' 700
      PhotoCard 'img/labrador_retriever_black.jpg' 'Black' 1280
      Text 'Unlock coats. Grow your collection.' 120 955 1680 42 '#FFD36B'
    }
    3 {
      Text 'Grow as a trainer.' 100 90 1720 88
      Picture 'assets/images/trainer-ranks/dog-walker.png' 130 280 500 530
      Picture 'assets/images/trainer-ranks/dog-detective.png' 710 280 500 530
      Picture 'assets/images/trainer-ranks/breed-expert.png' 1290 280 500 530
      Text 'Dog Walker' 120 835 520 42
      Text 'Dog Detective' 700 835 520 42
      Text 'Breed Expert' 1280 835 520 42
      Text 'Earn XP. Unlock trainer ranks.' 120 955 1680 42 '#FFD36B'
    }
    4 {
      Picture 'store-assets/google-play/doggydex-feature-graphic-1024x500.png' 90 55 1740 850
      Text 'Your next discovery starts here.' 90 935 1740 54
    }
  }
  $bitmap.Save((Join-Path $work "scene-$scene.png"),[Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bitmap.Dispose()
  $filter = "zoompan=z='1+0.0002*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=150:s=1920x1080:fps=30,fade=t=in:st=0:d=0.25,fade=t=out:st=4.7:d=0.3,format=yuv420p"
  & $ffmpeg -hide_banner -loglevel error -y -i (Join-Path $work "scene-$scene.png") -vf $filter -frames:v 150 -an -c:v libx264 -preset fast -crf 19 (Join-Path $work "scene-$scene.mp4")
  if ($LASTEXITCODE -ne 0) { throw "Scene $scene encoding failed" }
  Write-Output "Rendered scene $($scene+1)/5"
}
(0..4 | ForEach-Object { "file 'scene-$_.mp4'" }) | Set-Content -LiteralPath (Join-Path $work 'concat.txt') -Encoding Ascii
& $ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i (Join-Path $work 'concat.txt') -i (Join-Path $root 'assets/audio/music/quiz_adventure.mp3') -map 0:v:0 -map 1:a:0 -c:v copy -af 'volume=0.7,afade=t=in:st=0:d=1,afade=t=out:st=23:d=2' -c:a aac -b:a 192k -t 25 -movflags +faststart (Join-Path $output 'doggydex-promo-1080p.mp4')
if ($LASTEXITCODE -ne 0) { throw 'Final video encoding failed' }
Write-Output 'Created store-assets/google-play/doggydex-promo-1080p.mp4'
