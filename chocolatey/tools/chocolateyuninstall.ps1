$ErrorActionPreference = 'Stop'

$packageName = 'rukn'

$packageArgs = @{
  packageName   = $packageName
  # Display name in "Programs and Features" is the Arabic name رُكن
  # (uninstallDisplayName in electron-builder NSIS config).
  softwareName  = 'رُكن*'
  fileType      = 'exe'
  # NSIS silent uninstall
  silentArgs    = '/S'
  validExitCodes = @(0)
}

[array]$key = Get-UninstallRegistryKey -SoftwareName $packageArgs['softwareName']

if ($key.Count -eq 1) {
  $key | ForEach-Object {
    $packageArgs['file'] = "$($_.UninstallString)"
    Uninstall-ChocolateyPackage @packageArgs
  }
} elseif ($key.Count -eq 0) {
  Write-Warning "$packageName has already been uninstalled by other means."
} elseif ($key.Count -gt 1) {
  Write-Warning "$($key.Count) matches found for '$($packageArgs['softwareName'])'!"
  Write-Warning "To prevent accidental data loss, no programs will be uninstalled."
  Write-Warning "Please alert the package maintainer the following keys were matched:"
  $key | ForEach-Object { Write-Warning "- $($_.DisplayName)" }
}
