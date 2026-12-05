param([string]$Source = 'C:/Users/Rhys/Downloads/DoggyDex_Final_Promo_Lobby_Music.mp4')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=Split-Path $PSScriptRoot -Parent
$out=Join-Path $root 'store-assets/google-play/phone-screenshots'
$work=Join-Path $root 'temp/store-screenshots'
$ffmpeg=Join-Path $root 'temp/audio-loudness/ffmpeg.exe'
New-Item -ItemType Directory -Force -Path $out,$work | Out-Null
if(!(Test-Path -LiteralPath $Source)){throw "Missing source recording: $Source"}
$shots=@(
 @{name='01-guess-dog-breeds';time=13.0;crop='500:820:110:170';title="How well do you`nknow dogs?";sub='Guess the breed. Beat the clock.'},
 @{name='02-begin-your-adventure';time=9.0;crop='500:990:110:150';title="Begin your`ncanine adventure";sub='Choose your trainer style and first dog.'},
 @{name='03-discover-dog-breeds';time=10.5;crop='500:990:110:150';title="Discover 150+`ndog breeds";sub='Your next discovery starts here.'},
 @{name='04-collect-unique-coats';time=23.6;crop='500:990:110:150';title="Every coat.`nA new discovery.";sub='Build a collection of your favourites.'},
 @{name='05-explore-breed-facts';time=25.3;crop='500:990:110:150';title="More than`na pretty face";sub='Explore breeds, coats and fascinating facts.'},
 @{name='06-rise-through-the-ranks';time=29.2;crop='500:940:110:200';title="Rise through`nthe ranks";sub='Earn XP. Unlock your next trainer badge.'}
)
function Ink($hex){[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($hex))}
function FitImage($path,$x,$y,$w,$h){
 $im=[Drawing.Image]::FromFile($path)
 $scale=[Math]::Min($w/$im.Width,$h/$im.Height)
 $iw=[int]($im.Width*$scale);$ih=[int]($im.Height*$scale)
 $g.DrawImage($im,[Drawing.Rectangle]::new([int]($x+($w-$iw)/2),[int]($y+($h-$ih)/2),$iw,$ih))
 $im.Dispose()
}
function CenterText($text,$y,$size,$height,$color,$shadow=$false){
 $font=[Drawing.Font]::new('Segoe UI', $size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
 $fmt=[Drawing.StringFormat]::new();$fmt.Alignment=[Drawing.StringAlignment]::Center
 $fmt.FormatFlags=[Drawing.StringFormatFlags]::NoWrap
 foreach($line in ($text -split "`n")){if($g.MeasureString($line,$font).Width -gt 960){throw "Text too wide: $line"}}
 if($shadow){$b=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(100,75,28,0));$g.DrawString($text,$font,$b,[Drawing.RectangleF]::new(60,($y+4),960,$height),$fmt);$b.Dispose()}
 $b=Ink $color;$g.DrawString($text,$font,$b,[Drawing.RectangleF]::new(60,$y,960,$height),$fmt)
 $b.Dispose();$font.Dispose();$fmt.Dispose()
}
foreach($shot in $shots){
 $frame=Join-Path $work ($shot.name+'.png')
 & $ffmpeg -hide_banner -loglevel error -y -ss $shot.time -i $Source -vf "crop=$($shot.crop)" -frames:v 1 -update 1 $frame
 if($LASTEXITCODE -ne 0){throw 'Source frame extraction failed'}
 $bitmap=[Drawing.Bitmap]::new(1080,1920,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
 $g=[Drawing.Graphics]::FromImage($bitmap)
 $g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
 $g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
 $g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
 $gradient=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,1080,1920),[Drawing.ColorTranslator]::FromHtml('#B94200'),[Drawing.ColorTranslator]::FromHtml('#FFB923'),45)
 $g.FillRectangle($gradient,0,0,1080,1920);$gradient.Dispose()
 $b=Ink '#F58208';$g.FillEllipse($b,-250,200,1580,1750);$b.Dispose()
 $pen=[Drawing.Pen]::new([Drawing.Color]::FromArgb(75,255,239,190),3)
 foreach($r in @(540,680,820)){$g.DrawEllipse($pen,(540-$r),(1020-$r),($r*2),($r*2))};$pen.Dispose()
 FitImage (Join-Path $root 'img/doggydex.png') 330 35 420 240
 CenterText $shot.title 275 82 210 '#FFF5DF' $true
 CenterText $shot.sub 1815 37 65 '#4A250E'
 # Original gameplay is scaled proportionally; crops exclude recording/system chrome.
 $im=[Drawing.Image]::FromFile($frame)
 $scale=[Math]::Min(790/$im.Width,1280/$im.Height)
 $w=[int]($im.Width*$scale);$h=[int]($im.Height*$scale)
 $x=[int]((1080-$w)/2);$y=[int](500+(1280-$h)/2)
 $b=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(75,70,28,0));$g.FillRectangle($b,($x-8),($y+7),($w+24),($h+24));$b.Dispose()
 $b=Ink '#FFF5DF';$g.FillRectangle($b,($x-10),($y-10),($w+20),($h+20));$b.Dispose()
 $g.DrawImage($im,[Drawing.Rectangle]::new($x,$y,$w,$h));$im.Dispose()
 FitImage (Join-Path $root 'assets/images/username-mascot.png') 940 1630 130 130
 $target=Join-Path $out ($shot.name+'.png')
 $bitmap.Save($target,[Drawing.Imaging.ImageFormat]::Png);$g.Dispose();$bitmap.Dispose()
 if((Get-Item $target).Length -ge 8MB){throw "Screenshot exceeds upload size: $target"}
 Write-Output "Created $target"
}
# A separate overview avoids accidentally uploading the contact sheet as a phone image.
$preview=[Drawing.Bitmap]::new(1080,1280)
$g=[Drawing.Graphics]::FromImage($preview);$g.Clear([Drawing.Color]::White)
$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
for($i=0;$i -lt $shots.Count;$i++){
 FitImage (Join-Path $out ($shots[$i].name+'.png')) (($i%3)*360) ([Math]::Floor($i/3)*640) 360 640
}
$preview.Save((Join-Path $root 'store-assets/google-play/phone-screenshots-preview.jpg'),[Drawing.Imaging.ImageFormat]::Jpeg)
$g.Dispose();$preview.Dispose()
Compress-Archive -Path (Join-Path $out '*.png') -DestinationPath (Join-Path $root 'store-assets/google-play/doggydex-phone-screenshots.zip') -Force
