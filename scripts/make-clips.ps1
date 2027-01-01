$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$root = Split-Path -Parent $PSScriptRoot
$sentences = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'src/speech-test/sentences.json') | ConvertFrom-Json
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, 'Sixteen', 'Mono')
foreach ($voice in 'David', 'Zira', 'Hazel') {
  $folder = Join-Path $root "test/clips/$($voice.ToLower())"
  New-Item -ItemType Directory -Force $folder | Out-Null
  $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $speaker.SelectVoice("Microsoft $voice Desktop")
  foreach ($sentence in @($sentences.buzzword) + @($sentences.clean)) {
    $speaker.SetOutputToWaveFile((Join-Path $folder "$($sentence.id).wav"), $format)
    $speaker.Speak($sentence.text)
  }
  $speaker.Dispose()
}
