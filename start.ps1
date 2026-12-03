# RimeKit Windows 启动器：找 node → 起服务 → 开浏览器（不需要管理员权限）
# 用法：双击 启动.cmd，或在 PowerShell 里执行 powershell -ExecutionPolicy Bypass -File start.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$appDir = Join-Path $root 'app'
$serverJs = Join-Path $appDir 'server.js'
$port = 18080
$url = "http://127.0.0.1:$port"

function Find-Node {
  # 优先使用系统 PATH 中已配置好的 node（兼容 C盘/D盘自定义安装、nvm-windows、fnm、Volta 等）
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) { return $cmd.Source }

  $candidates = @(
    (Join-Path $root 'runtime\node.exe'),
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    'D:\Program Files\nodejs\node.exe',
    'D:\Program Files (x86)\nodejs\node.exe'
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

# 服务是否已经在跑（端口能应答 /api/health 就算）
function Test-Server {
  try {
    $r = Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 2
    return $r.StatusCode -eq 200
  } catch { return $false }
}

$node = Find-Node
if (-not $node) {
  Write-Host ''
  Write-Host '未找到 Node.js（需要 20 或更新版本）。' -ForegroundColor Yellow
  Write-Host '任选一种方式装好后重新双击本文件：' -ForegroundColor Yellow
  Write-Host "  1) 命令行执行： winget install OpenJS.NodeJS.LTS"
  Write-Host "  2) 官网下载：   https://nodejs.org/zh-cn/download"
  Write-Host "  3) 把解压好的便携版 node.exe 放到本目录的 runtime\ 下"
  Write-Host ''
  Read-Host '按回车退出'
  exit 1
}

# 已经启动过就不重复拉一个实例，直接开页面
if (Test-Server) {
  Start-Process $url
  exit 0
}

Write-Host "使用 Node：$node"
Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $appDir -WindowStyle Hidden

for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 400
  if (Test-Server) { break }
}

if (Test-Server) {
  Start-Process $url
  Write-Host "已在 $url 启动（关闭面板请点顶栏「关闭服务」）" -ForegroundColor Green
  Start-Sleep -Seconds 1
} else {
  Write-Host '服务没起来，看看日志：' -ForegroundColor Red
  $out = Join-Path $env:USERPROFILE '.rimekit\server.out'
  if (Test-Path -LiteralPath $out) { Get-Content -LiteralPath $out -Tail 20 }
  Read-Host '按回车退出'
  exit 1
}
