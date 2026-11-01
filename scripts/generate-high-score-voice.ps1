$ErrorActionPreference = 'Stop'
# Generate a bundled cue once; no device TTS or network is needed during gameplay.
$outputFile = Join-Path $PSScriptRoot '..\assets\audio\sfx\high_score_voice.wav'
$voice = New-Object -ComObject SAPI.SpVoice
$stream = New-Object -ComObject SAPI.SpFileStream
try {
    $voices = $voice.GetVoices('Name=Microsoft Zira Desktop')
    if ($voices.Count -eq 0) { throw 'Microsoft Zira Desktop voice is required.' }
    $voice.Voice = $voices.Item(0)
    $voice.Rate = 0
    $voice.Volume = 100
    $stream.Format.Type = 22 # SAFT22kHz16BitMono
    $stream.Open($outputFile, 3) # SSFMCreateForWrite
    $voice.AudioOutputStream = $stream
    [void]$voice.Speak('New high score!')
} finally {
    $stream.Close()
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($stream)
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($voice)
}
Write-Output 'Generated high_score_voice.wav. Convert with --high-score-voice-only.'
