# Generate Fun Time tabBar icons (81x81 transparent PNG)
# Icons: home / match(venn) / publish(plus) / order(receipt) / mine(person)
#        plus legacy: scene(pin) / message(bubble)
# NOTE: keep this file ASCII-only, so PowerShell 5.1 parses it correctly
#       regardless of the system ANSI code page (no BOM issues).
# States: inactive #A89155, active #FF7A45
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\assets\tabbar'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$size = 81

function New-Canvas {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)
  return $bmp, $g
}

function Add-RoundedRect($path, $x, $y, $w, $h, $r) {
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure() | Out-Null
}

function Draw-Icon($g, $colorHex, $name) {
  $main = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($colorHex))
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)

  if ($name -eq 'home') {
    $roof = [System.Drawing.PointF[]]@(
      (New-Object System.Drawing.PointF(40.5, 9)),
      (New-Object System.Drawing.PointF(72, 38)),
      (New-Object System.Drawing.PointF(9, 38))
    )
    $g.FillPolygon($main, $roof)
    $g.FillRectangle($main, 19, 39, 43, 12)
    $g.FillRectangle($main, 19, 39, 14, 32)
    $g.FillRectangle($main, 48, 39, 14, 32)
  }
  elseif ($name -eq 'scene') {
    $g.FillEllipse($main, 20, 7, 41, 41)
    $tail = [System.Drawing.PointF[]]@(
      (New-Object System.Drawing.PointF(26, 38)),
      (New-Object System.Drawing.PointF(55, 38)),
      (New-Object System.Drawing.PointF(40.5, 73))
    )
    $g.FillPolygon($main, $tail)
    $g.FillEllipse($white, 31, 18, 19, 19)
  }
  elseif ($name -eq 'message') {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-RoundedRect $path 9 12 63 44 16
    $g.FillPath($main, $path)
    $bubbleTail = [System.Drawing.PointF[]]@(
      (New-Object System.Drawing.PointF(24, 52)),
      (New-Object System.Drawing.PointF(24, 71)),
      (New-Object System.Drawing.PointF(47, 56))
    )
    $g.FillPolygon($main, $bubbleTail)
    $g.FillEllipse($white, 23, 28, 9, 9)
    $g.FillEllipse($white, 36, 28, 9, 9)
    $g.FillEllipse($white, 49, 28, 9, 9)
  }
  elseif ($name -eq 'mine') {
    $g.FillEllipse($main, 27, 8, 27, 27)
    $g.FillEllipse($main, 12, 42, 57, 48)
  }
  elseif ($name -eq 'match') {
    # two overlapping circles (venn diagram = same-frequency matching)
    $g.FillEllipse($main, 7, 15, 38, 38)
    $g.FillEllipse($main, 36, 15, 38, 38)
    # white dot on the overlap = matched
    $g.FillEllipse($white, 37, 30, 7, 7)
  }
  elseif ($name -eq 'publish') {
    # circle + white plus sign (create)
    $g.FillEllipse($main, 12, 12, 57, 57)
    $g.FillRectangle($white, 37, 23, 7, 35)
    $g.FillRectangle($white, 23, 37, 35, 7)
  }
  elseif ($name -eq 'order') {
    # receipt: rounded body + white detail lines
    $rp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $rd = 12
    $rp.AddArc(20, 8, $rd, $rd, 180, 90)
    $rp.AddArc(20 + 41 - $rd, 8, $rd, $rd, 270, 90)
    $rp.AddArc(20 + 41 - $rd, 8 + 65 - $rd, $rd, $rd, 0, 90)
    $rp.AddArc(20, 8 + 65 - $rd, $rd, $rd, 90, 90)
    $rp.CloseFigure()
    $g.FillPath($main, $rp)
    $g.FillRectangle($white, 27, 18, 27, 5)
    $g.FillRectangle($white, 27, 29, 27, 5)
    $g.FillRectangle($white, 27, 40, 27, 5)
    $g.FillRectangle($white, 27, 51, 18, 5)
    $rp.Dispose()
  }

  $main.Dispose()
  $white.Dispose()
}

$icons = @('home', 'match', 'publish', 'order', 'mine', 'scene', 'message')
$states = @(
  @{ suffix = '';    color = '#A89155' },
  @{ suffix = '_on'; color = '#FF7A45' }
)

foreach ($icon in $icons) {
  foreach ($st in $states) {
    $result = New-Canvas
    $bmp = $result[0]
    $g = $result[1]
    Draw-Icon $g $st.color $icon
    $file = Join-Path $outDir ($icon + $st.suffix + '.png')
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
    Write-Host "generated: $file"
  }
}
