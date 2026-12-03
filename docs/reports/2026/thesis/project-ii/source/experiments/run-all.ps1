# Tái lập toàn bộ thực nghiệm. Chạy từ bất kỳ thư mục nào:  powershell -File run-all.ps1
# Sản phẩm build đặt trong thư mục tạm; bin/ và obj/ được dọn khi kết thúc.
$ErrorActionPreference = "Stop"
$exp = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $exp "..\..\..\..\..\..\..")).Path
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("hakinet-exp-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp | Out-Null
$results = Join-Path $exp "results"
New-Item -ItemType Directory -Force -Path $results | Out-Null

try {
    # A. Kiểm thử service worker (Node)
    node (Join-Path $exp "service-worker-tests\run-tests.js")

    # B, C. Dựng host và bộ kiểm thử rồi chạy
    dotnet build (Join-Path $repo "module\hakiextendsion\native-host\HakinetBrowserNativeHost.csproj") -c Release -o (Join-Path $tmp "host") | Out-Null
    dotnet build (Join-Path $exp "native-host-tests\NativeHostTests.csproj") -c Release -o (Join-Path $tmp "tests") | Out-Null
    dotnet (Join-Path $tmp "tests\NativeHostTests.dll") (Join-Path $tmp "host\HakinetBrowserNativeHost.exe") $results all

    # C. Kích thước gói cửa hàng (dựng vào thư mục tạm, không ghi vào artifacts/)
    & (Join-Path $repo "module\hakiextendsion\build-cws-package.ps1") -OutputPath (Join-Path $tmp "pkg\chrome.zip")
    Get-ChildItem (Join-Path $tmp "pkg") | Select-Object Name, Length | Format-Table
}
finally {
    Get-ChildItem -Path $repo -Recurse -Directory -Include bin, obj -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\(\.git|tmp)\\' } | Remove-Item -Recurse -Force
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

# D. Thống kê mã nguồn (tái lập): git -C $repo ls-files | ... ; xem README.md
