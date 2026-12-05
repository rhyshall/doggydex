$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path $root 'temp/promo-enhanced'
$output = Join-Path $root 'store-assets/google-play/doggydex-promo-enhanced-v9-1080p.mp4'
$source = Join-Path $root 'store-assets/google-play/doggydex-promo-final.mp4'
$ffmpeg = Join-Path $root 'temp/audio-loudness/ffmpeg.exe'
New-Item -ItemType Directory -Force -Path $work | Out-Null

# Keep only verified dog-only quiz questions. Extend the real scrolling and
# hold the fully loaded rank pop-ups, rather than their loading frames.
$retimes=@(
  @{name='quiz-dogs';filter='trim=start=12.35:end=14.1,setpts=2*(PTS-STARTPTS),fps=30';duration=3.5},
  @{name='collect-dogs';filter='trim=start=14.3:end=17.2,setpts=1.379310345*(PTS-STARTPTS),fps=30';duration=4},
  @{name='dex-long';filter='split=3[a][b][c];[a]trim=start=20:end=22.2,setpts=1.8*(PTS-STARTPTS)[scroll];[b]trim=start=23.033334:end=24.3,setpts=1.8*(PTS-STARTPTS)[list];[c]trim=start=24.3:end=28.4,setpts=1.2*(PTS-STARTPTS)[details];[scroll][list][details]concat=n=3:v=1:a=0,fps=30';duration=11.16},
  @{name='ranks-long';filter='split=2[a][b];[a]trim=start=28.5:end=29.2,setpts=3.571428571*(PTS-STARTPTS),fps=30,trim=duration=2.5[grid];[b]trim=start=33.35:end=33.383334,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=1.5,trim=duration=1.5[belly];[grid][belly]concat=n=2:v=1:a=0,fps=30';duration=4}
)
foreach($retime in $retimes) {
  & $ffmpeg -hide_banner -loglevel error -y -i $source -filter_complex "[0:v]$($retime.filter)[v]" -map '[v]' -an -t $retime.duration -c:v libx264 -preset fast -crf 17 -threads 4 (Join-Path $work "$($retime.name).mp4")
  if($LASTEXITCODE -ne 0){throw "Retiming $($retime.name) failed"}
}

function Brush($hex) { return [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($hex)) }
function Label($text,$x,$y,$w,$size,$color='#382317',$height=160) {
  $font=[Drawing.Font]::new('Segoe UI',$size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
  $ink=Brush $color
  $g.DrawString($text,$font,$ink,[Drawing.RectangleF]::new($x,$y,$w,$height))
  $font.Dispose();$ink.Dispose()
}
function ImageFit($file,$x,$y,$w,$h) {
  $im=[Drawing.Image]::FromFile((Join-Path $root $file))
  $s=[Math]::Min($w/$im.Width,$h/$im.Height)
  $iw=[int]($im.Width*$s);$ih=[int]($im.Height*$s)
  $g.DrawImage($im,[Drawing.Rectangle]::new([int]($x+($w-$iw)/2),[int]($y+($h-$ih)/2),$iw,$ih))
  $im.Dispose()
}
function RoundRect($x,$y,$w,$h,$r,$color) {
  $p=[Drawing.Drawing2D.GraphicsPath]::new(); $d=2*$r
  $p.AddArc($x,$y,$d,$d,180,90);$p.AddArc(($x+$w-$d),$y,$d,$d,270,90)
  $p.AddArc(($x+$w-$d),($y+$h-$d),$d,$d,0,90);$p.AddArc($x,($y+$h-$d),$d,$d,90,90);$p.CloseFigure()
  $b=Brush $color;$g.FillPath($b,$p);$b.Dispose();$p.Dispose()
}
function Canvas($transparent=$false) {
  $script:bitmap=[Drawing.Bitmap]::new(1920,1080,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $script:g=[Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  if ($transparent) {$g.Clear([Drawing.Color]::Transparent)} else {$g.Clear([Drawing.ColorTranslator]::FromHtml('#FFF5DF'))}
}
function SaveLayer($name) {$bitmap.Save((Join-Path $work $name),[Drawing.Imaging.ImageFormat]::Png);$g.Dispose();$bitmap.Dispose()}
function CenterLabel($text,$y,$size,$color='#FFF5DF') {
  $font=[Drawing.Font]::new('Segoe UI',$size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
  $ink=Brush $color;$format=[Drawing.StringFormat]::new();$format.Alignment=[Drawing.StringAlignment]::Center
  $g.DrawString($text,$font,$ink,[Drawing.RectangleF]::new(390,$y,1140,120),$format)
  $font.Dispose();$ink.Dispose();$format.Dispose()
}

function Headline($text) {
  $font=[Drawing.Font]::new('Segoe UI Black',68,[Drawing.FontStyle]::Regular,[Drawing.GraphicsUnit]::Pixel)
  $format=[Drawing.StringFormat]::new();$format.Alignment=[Drawing.StringAlignment]::Center
  $format.FormatFlags=[Drawing.StringFormatFlags]::NoWrap
  if($g.MeasureString($text,$font).Width -gt 1640){throw "Headline exceeds safe width: $text"}
  $shadow=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(100,70,27,0))
  $ink=Brush '#FFF5DF'
  $g.DrawString($text,$font,$shadow,[Drawing.RectangleF]::new(140,29,1640,100),$format)
  $g.DrawString($text,$font,$ink,[Drawing.RectangleF]::new(140,26,1640,100),$format)
  $shadow.Dispose();$ink.Dispose();$format.Dispose();$font.Dispose()
}

# Check catalog totals; the user-requested 600+ caption exceeds the current 597 coats.
$catalog=Get-Content (Join-Path $root 'data/dog-breeds.json') -Raw | ConvertFrom-Json
$breedCount=@($catalog.breeds).Count
$coatCount=@($catalog.breeds | ForEach-Object {$_.coats} | Select-Object -ExpandProperty coat_name -Unique).Count
if($breedCount -lt 150 -or $coatCount -ne 597){throw 'Catalog changed: review promotional counts before rendering.'}

$scenes=@(
  @{start=0;duration=3.5;clip='quiz-dogs';heading="Know your`ndog breeds?";sub='Pick the photo. Beat the clock.';tag='GUESS';detail='A quiz for dog lovers.';crop='crop=500:820:110:170,scale=548:900';x=1183;y=90},
  @{start=7;duration=5;heading="Your journey.`nYour first dog.";sub='Choose your trainer style.';tag='DISCOVER';detail='Meet your first discovery.';crop='crop=500:1010:110:150,scale=460:930';x=1227;y=75},
  @{start=0;duration=4;clip='collect-dogs';heading="Every discovery`nis a keeper.";sub='Unlock breeds and new coats.';tag='COLLECT';detail='Watch your DoggyDex grow.';crop='crop=500:820:110:170,scale=548:900';x=1183;y=90},
  @{start=0;duration=11.16;clip='dex-long';heading="More than`na familiar face.";sub='Explore coats and breed facts.';tag='EXPLORE';detail='Get to know every dog.';crop='crop=500:1010:110:150,scale=460:930';x=1227;y=75},
  @{start=0;duration=4;clip='ranks-long';heading="Small wins.`nBig paw energy.";sub='Earn XP. Rise through the ranks.';tag='LEVEL UP';detail='Find your next trainer badge.';crop='crop=500:1010:110:150,scale=460:930';x=1227;y=75}
)

# Use the exact in-app badge artwork at full resolution for the rank close-ups.
$rankCards=@(
  @{file='belly-rub-technician';name="Certified Belly-Rub`nTechnician";level='Unlocks at Level 9';state='Unlocked'}
)
for($r=0;$r -lt $rankCards.Count;$r++) {
  Canvas $true
  RoundRect 646 185 628 700 36 '#FFF5DF'
  ImageFit "assets/images/trainer-ranks/$($rankCards[$r].file).png" 750 210 420 400
  CenterLabel $rankCards[$r].name 620 44 '#382317'
  CenterLabel $rankCards[$r].level 740 34 '#855136'
  RoundRect 795 810 330 48 20 '#FFD780'
  CenterLabel $rankCards[$r].state 814 30 '#6D340C'
  SaveLayer "rank-card-$r.png"
}

for($i=0;$i -lt 5;$i++) {
  $s=$scenes[$i]
  Canvas
  $gradient=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,1920,1080),[Drawing.ColorTranslator]::FromHtml('#9C3000'),[Drawing.ColorTranslator]::FromHtml('#FFB520'),30)
  $g.FillRectangle($gradient,0,0,1920,1080);$gradient.Dispose()
  $halo=Brush '#F58208';$g.FillEllipse($halo,340,-100,1240,1240);$halo.Dispose()
  $ring=[Drawing.Pen]::new([Drawing.Color]::FromArgb(80,255,238,171),3)
  foreach($radius in @(520,650,790)){$g.DrawEllipse($ring,(960-$radius),(540-$radius),($radius*2),($radius*2))};$ring.Dispose()
  # Decorative light flecks stay outside the central reading area.
  $spark=Brush '#FFC965'
  foreach($point in @(@(210,360),@(430,700),@(1540,290),@(1690,580),@(210,890),@(1590,920))){$g.FillEllipse($spark,$point[0],$point[1],12,12)};$spark.Dispose()
  ImageFit 'img/doggydex.png' 100 165 350 210
  for($n=0;$n -lt 5;$n++) { $color=if($n -le $i){'#FFF5DF'}else{'#C66F17'};RoundRect (800+$n*66) 1045 48 6 3 $color }
  SaveLayer "back-$i.png"
  Canvas $true
  $titles=@('How Well Do You Know Dogs?','Begin Your Canine Adventure','Discover 150+ Dog Breeds','Collect Over 600 Unique Coat Variations','Rise Through the Ranks')
  # One strong message frees vertical room for 20% larger gameplay.
  Headline $titles[$i]
  SaveLayer "copy-$i.png"
  Canvas $true
  if($i -eq 3){Headline 'Explore Breeds, Coats & Fascinating Facts'}
  SaveLayer "callout-$i.png"
  $character='assets/images/username-mascot.png'
  $sceneSource=if($s.clip){Join-Path $work "$($s.clip).mp4"}else{$source}
  $crop=if($i -in @(0,2)){'crop=500:820:110:170,scale=-2:888'}else{'crop=500:990:110:150,scale=-2:888'}
  $filter="[0:v]fps=30,format=yuv420p[bg];[1:v]setpts=PTS-STARTPTS,split[raw][close];[raw]$crop,setsar=1,eq=contrast=1.025:saturation=1.04,pad=iw+16:ih+16:8:8:color=0xFFF5DF[game];[bg][game]overlay='(W-w)/2':'128+6*exp(-5*t)':shortest=1"
  if($i -eq 4){
    $filter+=":enable='lt(t,2.5)'[base];[close]nullsink;[5:v]format=rgba[rank1];[base][rank1]overlay=0:'20*exp(-10*(t-2.5))':enable='gte(t,2.5)':shortest=1[framed]"
  }else{$filter+='[framed];[close]nullsink'}
  $copyFade=if($i -eq 3){',fade=t=out:st=5.75:d=0.35:alpha=1'}else{''}
  $mascotX=@(1320,1380,1340,1370,1320)[$i]
  $mascotY=@(670,640,665,650,660)[$i]
  $phase=$i*0.6
  $filter+=";[2:v]format=rgba,fade=t=in:st=0:d=0.35:alpha=1$copyFade[copy];[framed][copy]overlay=0:0:shortest=1[words];[3:v]scale=350:350,format=rgba[mascot];[words][mascot]overlay=$($mascotX):'$mascotY+4*sin(t*1.6+$phase)':shortest=1[branded];[4:v]format=rgba,fade=t=in:st=6.1:d=0.35:alpha=1[callout];[branded][callout]overlay=0:0:shortest=1"
  $filter+=",format=yuv420p[out]"
  $rankInputs=if($i -eq 4){@('-loop','1','-i',(Join-Path $work 'rank-card-0.png'))}else{@()}
  & $ffmpeg -hide_banner -loglevel error -y -loop 1 -i (Join-Path $work "back-$i.png") -ss $s.start -t $s.duration -i $sceneSource -loop 1 -i (Join-Path $work "copy-$i.png") -loop 1 -i (Join-Path $root $character) -loop 1 -i (Join-Path $work "callout-$i.png") @rankInputs -filter_complex $filter -map '[out]' -an -t $s.duration -r 30 -c:v libx264 -preset fast -crf 18 -threads 4 (Join-Path $work "cut-$i.mp4")
  if($LASTEXITCODE -ne 0){throw "Scene $i failed"}
  Write-Output "Rendered enhanced gameplay scene $($i+1)/5"
}
Canvas
$gradient=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Rectangle]::new(0,0,1920,1080),[Drawing.ColorTranslator]::FromHtml('#FFE5A3'),[Drawing.ColorTranslator]::FromHtml('#FF8A08'),25)
$g.FillRectangle($gradient,0,0,1920,1080);$gradient.Dispose()
ImageFit 'img/doggydex.png' 100 90 970 580
Label 'Guess. Discover. Collect.' 145 665 1030 68
Label 'Your next discovery starts here.' 150 770 1000 44 '#6D340C'
RoundRect 145 870 920 94 26 '#4A250E'
Label 'Available Now on Google Play' 180 886 860 52 '#FFF5DF'
SaveLayer 'end.png'
& $ffmpeg -hide_banner -loglevel error -y -loop 1 -i (Join-Path $work 'end.png') -loop 1 -i (Join-Path $root 'assets/images/username-mascot.png') -filter_complex "[0:v]fps=30[bg];[1:v]scale=800:800,format=rgba[pet];[bg][pet]overlay=1080:'200+8*sin(t*2)':shortest=1,format=yuv420p[v]" -map '[v]' -t 4 -an -c:v libx264 -preset fast -crf 18 -threads 4 (Join-Path $work 'cut-5.mp4')
if($LASTEXITCODE -ne 0){throw 'End card failed'}

# Smooth dissolves replace the original abrupt chapter changes; music stays continuous.
$argsList=@('-hide_banner','-loglevel','error','-y')
0..5 | ForEach-Object {$argsList+=@('-i',(Join-Path $work "cut-$_.mp4"))}
$argsList+=@('-i',$source)
$argsList+=@('-i',(Join-Path $root 'assets/audio/sfx/correct.mp3'),'-i',(Join-Path $root 'assets/audio/sfx/discovery.mp3'),'-i',(Join-Path $root 'assets/audio/sfx/level_up.mp3'))
$duration=($scenes | ForEach-Object { $_.duration } | Measure-Object -Sum).Sum+4-1.75
$elapsed=$scenes[0].duration
$parts=@();$previous='0:v'
for($n=1;$n -le 5;$n++) {
  $offset=$elapsed-0.35
  $transition='fade'
  $parts+="[$previous][$($n):v]xfade=transition=$($transition):duration=0.35:offset=$offset[x$n]"
  $previous="x$n";$elapsed=$offset+$(if($n -lt 5){$scenes[$n].duration}else{4})
}
$parts+="[x5]fade=t=in:st=0:d=1,fade=t=out:st=$($duration-0.5):d=0.5,format=yuv420p[v]"
$parts+="[6:a]atrim=0:$duration,asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,volume=0.8[music]"
$parts+='[7:a]volume=0.3,adelay=2100:all=1[correct];[8:a]volume=0.25,adelay=6500:all=1[discovery];[9:a]volume=0.25,adelay=24760:all=1[rank1]'
$parts+="[music][correct][discovery][rank1]amix=inputs=4:duration=first:normalize=0,alimiter=limit=0.89:level=0,afade=t=in:d=1,afade=t=out:st=$($duration-1.75):d=1.75[a]"
$join=$parts -join ';'
$argsList+=@('-filter_complex_threads','2','-filter_complex',$join,'-map','[v]','-map','[a]','-t',"$duration",'-c:v','libx264','-preset','fast','-crf','18','-threads','4','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart',$output)
& $ffmpeg @argsList
if($LASTEXITCODE -ne 0){throw 'Final composition failed'}
Write-Output "Created $output"
