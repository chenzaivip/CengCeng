# ============================================================
# 蹭蹭 CengCeng — 一键同步双仓库（Gitee + GitHub）
# 用法：在 funbox 根目录 PowerShell 里跑  .\scripts\sync-remote.ps1
# 做的事：
#   1) git status 看有没有未提交改动
#   2) 有改动 → git add -A + git commit
#   3) push gitee main + push github main
#   4) 打印最新 5 条 commit，让你确认
# ============================================================

$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot\..

Write-Host ""
Write-Host "===== 蹭蹭 CengCeng · 双仓库同步 =====" -ForegroundColor Cyan

# 1) 检查远程仓库
$remotes = git remote 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ 不是 git 仓库" -ForegroundColor Red
    exit 1
}
$hasGitee  = $remotes -match "^gitee\s"
$hasGithub = $remotes -match "^github\s"
Write-Host "  Gitee  : $(if($hasGitee){'✓ 已配置'}else{'✗ 缺少'})" -ForegroundColor $(if($hasGitee){'Green'}else{'Yellow'})
Write-Host "  GitHub : $(if($hasGithub){'✓ 已配置'}else{'✗ 缺少'})" -ForegroundColor $(if($hasGithub){'Green'}else{'Yellow'})

# 2) 检查本地未提交改动
$statusText = git status --porcelain
if ($statusText) {
    Write-Host ""
    Write-Host "有未提交改动，共 $(($statusText | Measure-Object -Line).Lines) 个文件：" -ForegroundColor Yellow
    $statusText | Select-Object -First 10 | ForEach-Object { Write-Host "  $_" }
    if (($statusText | Measure-Object -Line).Lines -gt 10) {
        Write-Host "  ... (还有更多)"
    }

    $msg = Read-Host "输入本次 commit 信息（回车 = 自动用 'WIP: $(Get-Date -Format HH:mm:ss)'）"
    if (-not $msg) {
        $msg = "WIP: $(Get-Date -Format HH:mm:ss)"
    }

    git add -A | Out-Null
    git commit -m $msg
    Write-Host "✓ 已 commit" -ForegroundColor Green
} else {
    Write-Host "  本地无未提交改动" -ForegroundColor Gray
}

# 3) push
Write-Host ""
if ($hasGitee) {
    Write-Host "→ push gitee main ..." -ForegroundColor Cyan
    git push gitee main 2>&1 | ForEach-Object {
        if ($_ -match "error|fatal") { Write-Host "  $_" -ForegroundColor Red }
        else { Write-Host "  $_" -ForegroundColor Gray }
    }
}
if ($hasGithub) {
    Write-Host "→ push github main ..." -ForegroundColor Cyan
    git push github main 2>&1 | ForEach-Object {
        if ($_ -match "error|fatal") { Write-Host "  $_" -ForegroundColor Red }
        else { Write-Host "  $_" -ForegroundColor Gray }
    }
}

# 4) 最近 5 条
Write-Host ""
Write-Host "===== 最近 5 条提交 =====" -ForegroundColor Cyan
git log --oneline -5

Write-Host ""
Write-Host "完成 ✓" -ForegroundColor Green
