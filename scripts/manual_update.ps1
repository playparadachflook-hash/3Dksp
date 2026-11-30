[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding  = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$rootDir = Split-Path -Parent $PSScriptRoot
Set-Location $rootDir

Write-Host "=========================================================" -ForegroundColor Cyan
Write-Host "   Khok Si Suphan 3D - Manual GitHub & Server Updater    " -ForegroundColor Cyan
Write-Host "=========================================================" -ForegroundColor Cyan
Write-Host ""

# 1. ตรวจสอบไฟล์ที่แก้ไข
$status = git status --short
if (-not $status) {
    Write-Host "[INFO] ไม่พบไฟล์ที่แก้ไขใหม่ในโฟลเดอร์นี้ (จะดำเนินการ Push commit ที่ค้างอยู่ขึ้น GitHub)" -ForegroundColor Yellow
} else {
    Write-Host "[1/4] รายการไฟล์ที่มีการแก้ไข:" -ForegroundColor Green
    $status | ForEach-Object { Write-Host "   $_" -ForegroundColor White }
    Write-Host ""

    $defaultMsg = "update: manual code update " + (Get-Date -Format "yyyy-MM-dd HH:mm")
    $commitMsg = Read-Host "พิมพ์รายละเอียดการแก้ไข (หรือกด Enter เพื่อใช้: '$defaultMsg')"
    if ([string]::IsNullOrWhiteSpace($commitMsg)) {
        $commitMsg = $defaultMsg
    }

    Write-Host ""
    Write-Host "[2/4] กำลังบันทึกการเปลี่ยนแปลง (git add & commit)..." -ForegroundColor Green
    git add -A
    git commit -m $commitMsg
}

# 2. Push ขึ้น GitHub (origin และ 3Dksp)
Write-Host ""
Write-Host "[3/4] กำลังอัพเดทขึ้น GitHub..." -ForegroundColor Green
$pushScript = Join-Path $PSScriptRoot "push_git.ps1"
if (Test-Path $pushScript) {
    & $pushScript
} else {
    Write-Host "[WARN] ไม่พบ scripts\push_git.ps1 กำลังสั่ง git push origin main..." -ForegroundColor Yellow
    git push origin main
}
git fetch origin 2>$null

# 3. ถามเพื่อ Deploy ขึ้น Server
Write-Host ""
Write-Host "[INFO] Server มีระบบ Auto Pull อัตโนมัติทุก 60 วินาทีอยู่แล้ว" -ForegroundColor Cyan
$deployChoice = Read-Host "[4/4] ต้องการสั่งให้ Server อัพเดทและรีสตาร์ตทันทีเลยไหม? (Y/N) [ค่าเริ่มต้น: Y]"
if ([string]::IsNullOrWhiteSpace($deployChoice) -or $deployChoice -match "^[Yy]") {
    $sshScript = Join-Path $PSScriptRoot "ssh_cmd.ps1"
    if (Test-Path $sshScript) {
        Write-Host "กำลังส่งคำสั่งอัปเดตไปยัง Server..." -ForegroundColor Cyan
        & $sshScript -Command "cd /opt/khoksisuphan-morniter && git fetch origin && git reset --hard origin/main && pm2 restart khoksisuphan-3d"
        Write-Host ""
        Write-Host "อัพเดทขึ้น GitHub และ Server เสร็จสมบูรณ์!" -ForegroundColor Green
    } else {
        Write-Host "[WARN] ไม่พบ scripts\ssh_cmd.ps1 จึงข้ามขั้นตอน Deploy บน Server" -ForegroundColor Yellow
    }
} else {
    Write-Host ""
    Write-Host "อัพเดทขึ้น GitHub เรียบร้อยแล้ว!" -ForegroundColor Green
}
