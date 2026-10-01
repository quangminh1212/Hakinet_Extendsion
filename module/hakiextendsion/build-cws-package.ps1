[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [string]$OutputPath = "",

    [switch]$KeepStaging,

    [switch]$Edge
)

$ErrorActionPreference = "Stop"

$sourceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $sourceRoot "..\..")).Path
$manifestPath = Join-Path $sourceRoot "manifest.json"
$configPath = Join-Path $repoRoot "config.json"

# A normal store-package build produces both platform packages. Keep the
# -Edge/-OutputPath forms below for building one target explicitly.
if ([string]::IsNullOrWhiteSpace($OutputPath) -and -not $Edge) {
    $version = (Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json).version
    $artifactDirectory = Join-Path $repoRoot "artifacts"
    $chromeOutput = Join-Path $artifactDirectory ("HakinetKids_Extension_{0}.zip" -f $version)
    $edgeOutput = Join-Path $artifactDirectory ("HakinetKids_Extension_{0}_Edge.zip" -f $version)

    & $PSCommandPath -OutputPath $chromeOutput
    if (-not $?) {
        throw "Chrome Web Store package build failed."
    }

    & $PSCommandPath -Edge -OutputPath $edgeOutput
    if (-not $?) {
        throw "Edge Add-ons package build failed."
    }

    Write-Output "Both Chrome Web Store and Edge Add-ons packages were built."
    return
}

if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $version = (Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json).version
    $OutputPath = Join-Path ([IO.Path]::GetTempPath()) ("HakinetKids_Extension_{0}.zip" -f $version)
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.manifest_version -ne 3) {
    throw "Store package requires Manifest V3."
}
if ([string]::IsNullOrWhiteSpace($manifest.version) -or $manifest.version -notmatch '^\d+(\.\d+){0,3}$') {
    throw "Invalid extension version: $($manifest.version)"
}
if (-not $manifest.icons.'128') {
    throw "Store package requires a 128px icon."
}

if (Test-Path -LiteralPath $configPath) {
    $appVersion = (Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json).version
    if (-not [string]::IsNullOrWhiteSpace($appVersion) -and $appVersion -ne $manifest.version) {
        Write-Warning "Extension version $($manifest.version) differs from app version $appVersion; keeping independent store version."
    }
}

$requiredFiles = @(
    "manifest.json",
    "service_worker.js",
    "icon.png"
)
foreach ($relativePath in $requiredFiles) {
    $path = Join-Path $sourceRoot $relativePath
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Missing store package file: $path"
    }
}

$stagingRoot = Join-Path ([IO.Path]::GetTempPath()) ("HakinetKids_Extension_" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stagingRoot -Force | Out-Null

try {
    foreach ($relativePath in $requiredFiles) {
        $sourcePath = Join-Path $sourceRoot $relativePath
        $destinationPath = Join-Path $stagingRoot $relativePath
        if ($relativePath -eq "manifest.json") {
            # Chrome Web Store and Edge Add-ons reject the public-key `key`
            # manifest field when creating a new store item. Keep `key` in the
            # source manifest for local development, but remove it from both
            # store packages so each store assigns the published extension ID.
            $storeManifest = $manifest | Select-Object *
            $storeManifest.PSObject.Properties.Remove("key")
            $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
            [System.IO.File]::WriteAllText(
                $destinationPath,
                (($storeManifest | ConvertTo-Json -Depth 20) + [Environment]::NewLine),
                $utf8NoBom)
        }
        else {
            Copy-Item -LiteralPath $sourcePath -Destination $destinationPath
        }
    }

    $outputFullPath = [IO.Path]::GetFullPath($OutputPath)
    $outputDirectory = Split-Path -Parent $outputFullPath
    if (-not [string]::IsNullOrWhiteSpace($outputDirectory)) {
        New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
    }
    if (Test-Path -LiteralPath $outputFullPath) {
        Remove-Item -LiteralPath $outputFullPath -Force
    }

    Compress-Archive -Path (Join-Path $stagingRoot "*") -DestinationPath $outputFullPath -CompressionLevel Optimal

    Add-Type -AssemblyName System.IO.Compression
    $archive = [IO.Compression.ZipFile]::OpenRead($outputFullPath)
    try {
        $entries = @($archive.Entries | ForEach-Object { $_.FullName })
        $expected = $requiredFiles | Sort-Object
        $actual = $entries | Sort-Object
        if (($actual -join "`n") -ne ($expected -join "`n")) {
            throw "Store ZIP layout is invalid. Expected: $($expected -join ', '); actual: $($actual -join ', ')"
        }
    }
    finally {
        $archive.Dispose()
    }

    $hash = (Get-FileHash -LiteralPath $outputFullPath -Algorithm SHA256).Hash
    Write-Output ("Store package created: {0}" -f $outputFullPath)
    Write-Output ("Target: {0}" -f ($(if ($Edge) { "Edge Add-ons" } else { "Chrome Web Store" })))
    Write-Output ("Version: {0}" -f $manifest.version)
    Write-Output ("SHA256: {0}" -f $hash)
    Write-Output ("Files: {0}" -f ($requiredFiles -join ", "))
}
finally {
    if (-not $KeepStaging -and (Test-Path -LiteralPath $stagingRoot)) {
        Remove-Item -LiteralPath $stagingRoot -Recurse -Force
    }
}
