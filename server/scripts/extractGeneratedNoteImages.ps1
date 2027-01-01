# Split the original generated contact sheets into name-addressed website thumbnails.
param([string]$SheetDirectory = 'outputs/note-sheets-20261228')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$batch = Get-Content (Join-Path $root 'src/data/generatedNoteBatch.json') -Raw | ConvertFrom-Json -AsHashtable
$mapFile = Join-Path $root 'src/data/localNotesMap.json'
$map = Get-Content $mapFile -Raw | ConvertFrom-Json -AsHashtable
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$encoder = [System.Drawing.Imaging.EncoderParameters]::new(1)
$encoder.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]91)
for ($i = 0; $i -lt $batch.groups.Count; $i++) {
  $sheet = [System.Drawing.Bitmap]::new((Join-Path $root "$SheetDirectory/sheet$i.png"))
  try {
    $names = $batch.groups[$i].Split('|')
    for ($j = 0; $j -lt $names.Count; $j++) {
      $key = $names[$j].ToLowerInvariant()
      $col = $j % 4; $row = [Math]::Floor($j / 4)
      $left = [int][Math]::Round($col * $sheet.Width / 4) + 2
      $top = [int][Math]::Round($row * $sheet.Height / 4) + 2
      $right = [int][Math]::Round(($col + 1) * $sheet.Width / 4) - 2
      $bottom = [int][Math]::Round(($row + 1) * $sheet.Height / 4) - 2
      $rect = [System.Drawing.Rectangle]::new($left,$top,$right-$left,$bottom-$top)
      $tile = $sheet.Clone($rect,[System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
      try {
        $out = Join-Path $root ('public' + $batch.notes[$key].url)
        New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
        $tile.Save($out,$jpeg,$encoder)
        $map[$key] = $batch.notes[$key].url
      } finally { $tile.Dispose() }
    }
  } finally { $sheet.Dispose() }
}
$encoder.Dispose()
# Exact spelling variants, not distinct botanical species or accords.
$aliases = $batch.aliases
foreach ($alias in $aliases.Keys) { $map[$alias] = $map[$aliases[$alias]] }
$map | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 $mapFile
Write-Output "Extracted $((($batch.groups | ForEach-Object {$_.Split('|')}) | Measure-Object).Count) named thumbnails from the original sheets."
