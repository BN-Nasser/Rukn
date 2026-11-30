$ErrorActionPreference = 'Stop'

$packageName = 'rukn'
$toolsDir    = "$(Split-Path -Parent $MyInvocation.MyCommand.Definition)"

# The NSIS installer is downloaded from the PUBLIC releases mirror.
# The private code repo (BN-Nasser/Rukn) returns 404 for anonymous
# downloads, so it must never be used here.
$url = 'https://github.com/BN-Nasser/Rukn-releases/releases/download/v1.1.13/Rukn.Setup.1.1.13.exe'

$packageArgs = @{
  packageName    = $packageName
  fileType       = 'exe'
  url            = $url
  # NSIS silent install. The installer is per-machine (oneClick=false,
  # perMachine=true in electron-builder) and Chocolatey runs elevated.
  silentArgs     = '/S'
  # Display name in "Programs and Features" is the Arabic name رُكن
  # (uninstallDisplayName in electron-builder NSIS config).
  softwareName   = 'رُكن*'
  # SHA256 of Rukn.Setup.1.1.13.exe, verified 2026-11-30 by downloading
  # the file from the public mirror and hashing it locally.
  # The GitHub Actions workflow rewrites this on every new release.
  checksum       = '48077d591d656a8b386bfdbbb75cd0bd477cdba644d61b54e18957f7125f8f85'
  checksumType   = 'sha256'
  validExitCodes = @(0)
}

Install-ChocolateyPackage @packageArgs
