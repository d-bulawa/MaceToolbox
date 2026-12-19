<#
heroic_export.ps1
Export the Heroic Games Launcher library (Epic, GOG, Amazon) for Mace Games.
Runs on the Windows gaming PC (scheduled task "MaceGames_HeroicExport", see games-api/CLAUDE.md)
and uploads the export to games-api (POST /api/heroic with the upload token), which imports it
into games.db on the next sync (within a minute of the upload).

Before 2026-12-19 this script lived in the Home Assistant repo and wrote the file onto the HA
config share (SMB); that needed a launcher because the task's session could not read the share.
Now it runs from a local copy and only talks HTTP to the NAS.

  heroic_export.ps1 -Url http://nas:8795 -TokenFile C:\ProgramData\MaceGames\upload_token.txt
  heroic_export.ps1 -OutFile C:\temp\heroic.json      # write the file only (test)

Per entry: title, platform, category, source, external_id, playtime_hours,
last_played, kind, kind_detail, image_url.

kind comes from Epic's own store categories (legendary metadata), so FAB /
Unreal Marketplace items are identified exactly, not guessed from names:
  game   - categories contain "games"
  asset  - "asset-format" / "type/format-item" / "plugins" / "projects" (FAB, UE samples)
  dlc    - "addons" without "games"
  extra  - "digitalextras" (soundtracks, art books)
GOG: is_dlc -> dlc. Amazon: always game.
#>
param(
    [string]$Url        = $env:MACE_GAMES_URL,
    [string]$TokenFile  = (Join-Path $env:ProgramData 'MaceGames\upload_token.txt'),
    [string]$OutFile    = '',
    [string]$HeroicRoot = (Join-Path $env:APPDATA 'heroic')
)

$ErrorActionPreference = 'Stop'

function Read-Json([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return $null }
    return [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json
}

# Optional: Heroic's own play-time tracking (only exists once a game was launched via Heroic)
$playtime = @{}
$ts = Read-Json (Join-Path $HeroicRoot 'store\timestamp.json')
if ($ts) {
    foreach ($p in $ts.PSObject.Properties) {
        $playtime[$p.Name] = $p.Value
    }
}

function New-Entry($title, $platform, $source, $id, $kind, $detail, $image) {
    $hours = 0.0; $last = $null
    if ($playtime.ContainsKey($id)) {
        $t = $playtime[$id]
        if ($t.totalPlayed) { $hours = [math]::Round([double]$t.totalPlayed / 60, 1) }
        if ($t.lastPlayed)  { $last  = ([datetime]$t.lastPlayed).ToUniversalTime().ToString('o') }
    }
    [ordered]@{
        title          = $title.Trim()
        platform       = $platform
        category       = 'PC'
        source         = $source
        external_id    = $id
        playtime_hours = $hours
        last_played    = $last
        kind           = $kind
        kind_detail    = $detail
        image_url      = $image
    }
}

function Get-EpicKind([string[]]$paths) {
    if ($paths -contains 'asset-format' -or $paths -contains 'type/format-item' -or
        $paths -contains 'plugins' -or $paths -contains 'projects') { return 'asset' }
    if ($paths -contains 'digitalextras') { return 'extra' }
    if ($paths -contains 'addons' -and -not ($paths -contains 'games')) { return 'dlc' }
    return 'game'
}

function Get-AssetDetail([string[]]$paths) {
    $type = if ($paths -contains 'plugins') { 'Plugin' }
            elseif ($paths -contains 'projects') { 'Project' }
            else { 'Asset' }
    $fmt = @()
    if ($paths -contains 'asset-format/game-engine/unreal-engine') { $fmt += 'Unreal Engine' }
    if ($paths -contains 'asset-format/game-engine/unity')         { $fmt += 'Unity' }
    if ($paths -contains 'asset-format/3d-exchange/fbx')           { $fmt += 'FBX' }
    if ($paths -contains 'asset-format/3d-dcc/blender')            { $fmt += 'Blender' }
    if ($paths -contains 'asset-format/additional-files')          { $fmt += 'Files' }
    return @{ type = $type; formats = $fmt }
}

$entries = New-Object System.Collections.Generic.List[object]

# ── Epic (legendary metadata: one file per owned item, incl. FAB assets) ─────
$metaDir = Join-Path $HeroicRoot 'legendaryConfig\legendary\metadata'
$epicByTitle = [ordered]@{}
foreach ($f in Get-ChildItem -LiteralPath $metaDir -Filter *.json -ErrorAction SilentlyContinue) {
    $j = Read-Json $f.FullName
    $m = $j.metadata
    $title = if ($j.app_title) { $j.app_title } else { $m.title }
    if (-not $title) { continue }
    $paths = @($m.categories | ForEach-Object { $_.path })
    $kind  = Get-EpicKind $paths
    $img   = ($m.keyImages | Where-Object { $_.type -eq 'DieselGameBoxTall' } | Select-Object -First 1).url
    if (-not $epicByTitle.Contains($title)) {
        $epicByTitle[$title] = @{ id = $j.app_name; kind = $kind; image = $img; types = @(); formats = @() }
    }
    $e = $epicByTitle[$title]
    if ($kind -eq 'asset') {
        # Several entries per asset (one per engine version / file format) -> one row
        $e.kind = 'asset'
        $d = Get-AssetDetail $paths
        $e.types   += $d.type
        $e.formats += $d.formats
    } elseif ($kind -eq 'game' -and $e.kind -ne 'asset') {
        $e.kind = 'game'
    }
    if (-not $e.image -and $img) { $e.image = $img }
}
foreach ($title in $epicByTitle.Keys) {
    $e = $epicByTitle[$title]
    $detail = $null
    if ($e.kind -eq 'asset') {
        $type = if ($e.types -contains 'Plugin') { 'Plugin' } elseif ($e.types -contains 'Project') { 'Project' } else { 'Asset' }
        $fmts = @($e.formats | Select-Object -Unique)
        $detail = if ($fmts.Count) { "$type $([char]0x00B7) " + ($fmts -join ', ') } else { $type }
    }
    $entries.Add((New-Entry $title 'Epic' 'epic' $e.id $e.kind $detail $e.image))
}

# ── GOG ──────────────────────────────────────────────────────────────────────
$gog = Read-Json (Join-Path $HeroicRoot 'store_cache\gog_library.json')
foreach ($g in @($gog.games)) {
    if (-not $g.title -or $g.app_name -eq 'gog-redist') { continue }
    $kind = if ($g.install -and $g.install.is_dlc) { 'dlc' } else { 'game' }
    $entries.Add((New-Entry $g.title 'GOG' 'gog' ([string]$g.app_name) $kind $null $g.art_square))
}

# ── Amazon (Nile) ────────────────────────────────────────────────────────────
$nile = Read-Json (Join-Path $HeroicRoot 'store_cache\nile_library.json')
foreach ($g in @($nile.library)) {
    if (-not $g.title) { continue }
    $entries.Add((New-Entry $g.title 'Amazon' 'amazon' ([string]$g.app_name) 'game' $null $g.art_square))
}

if ($entries.Count -eq 0) { throw "No Heroic library data found under $HeroicRoot" }

$out = [ordered]@{
    updated    = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    game_count = $entries.Count
    games      = $entries
}
$json = $out | ConvertTo-Json -Depth 5 -Compress

if ($OutFile) {
    # Write next to the target, then swap, so nobody reads a half-written file
    $tmp = "$OutFile.tmp"
    [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $OutFile -Force
    $target = $OutFile
} else {
    if (-not $Url) { throw 'No -Url (or MACE_GAMES_URL) for games-api, and no -OutFile' }
    if (-not (Test-Path -LiteralPath $TokenFile)) { throw "Upload token file missing: $TokenFile" }
    $token = ([IO.File]::ReadAllText($TokenFile)).Trim()
    $body  = [Text.Encoding]::UTF8.GetBytes($json)
    $resp  = Invoke-RestMethod -Method Post -Uri ($Url.TrimEnd('/') + '/api/heroic') -Body $body `
             -ContentType 'application/json; charset=utf-8' -Headers @{ Authorization = "Bearer $token" } -TimeoutSec 60
    $target = "$Url (received $($resp.received))"
}

$kinds = $entries | Group-Object { $_.kind } | ForEach-Object { "$($_.Name): $($_.Count)" }
Write-Output "Heroic export: $($entries.Count) entries -> $target ($($kinds -join ', '))"
