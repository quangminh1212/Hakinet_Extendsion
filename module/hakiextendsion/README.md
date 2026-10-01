# Hakinet Kids - Active Tab Monitor

Hakinet Kids - Active Tab Monitor is a Manifest V3 browser extension that
connects Chromium-based browsers to the Hakinet Kids desktop application. It
reports the URL of the active browser tab so the desktop application can
identify the website domain and apply the configured web-safety rules.

The extension is designed for devices managed by a parent, guardian, school,
or organization. It is not a standalone parental-control application; the
Hakinet Kids desktop application and Native Messaging Host are required.

## What the extension does

- Detects the active tab when the user changes tabs, navigates, or changes the
  URL in a single-page application.
- Sends the active tab URL to the locally installed Native Messaging Host
  `com.hakinet.kids.browser`.
- Lets the Hakinet Kids desktop application classify the website domain and
  apply configured web-safety or blocking rules.
- Ignores browser-internal and local schemes such as `chrome://`, `edge://`,
  `about:`, `file://`, extension pages, and DevTools pages.
- Does not inject content scripts or read webpage contents, passwords, form
  fields, keystrokes, or files.

The tab title is sent as supporting metadata only. The URL is the source of
truth for website classification.

## Data flow

```text
Browser active tab
        |
        v
Manifest V3 service worker
        |
        v
Native Messaging Host: com.hakinet.kids.browser
        |
        v
Hakinet Kids agent-svc through the WEB named pipe
        |
        v
Domain classification and configured web-safety action
```

The extension sends the active tab URL to the local Native Messaging Host.
The installed Hakinet Kids application is responsible for any subsequent
processing, logging, synchronization, or blocking configured by the device
administrator. The privacy policy and store disclosures must describe this
data flow accurately.

## Requirements

- Windows device with the Hakinet Kids desktop application installed.
- Registered Native Messaging Host `com.hakinet.kids.browser`.
- Running Hakinet Kids `agent-svc` service for domain classification and
  blocking.
- Chrome or Microsoft Edge for the corresponding store package.

## Local development

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked** and choose this directory.
4. Install or run the Hakinet Kids application so the Native Messaging Host
   is registered.
5. Open an HTTP or HTTPS page and check the Hakinet Kids service logs for the
   corresponding `WEB` request.

The `key` field in the source `manifest.json` preserves the development
extension ID for local testing. The store-package build removes this field
because Chrome Web Store and Microsoft Edge Add-ons assign the published ID
when a new store item is created.

## Build store packages

Build both Chrome Web Store and Microsoft Edge Add-ons packages:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\module\hakiextendsion\build-cws-package.ps1
```

The command creates:

```text
artifacts\HakinetKids_Extension_1.0.0.zip          # Chrome Web Store
artifacts\HakinetKids_Extension_1.0.0_Edge.zip     # Edge Add-ons
```

Build only the Chrome package:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\module\hakiextendsion\build-cws-package.ps1 `
  -OutputPath .\artifacts\HakinetKids_Extension_1.0.0_Chrome.zip
```

Build only the Edge package:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\module\hakiextendsion\build-cws-package.ps1 `
  -Edge -OutputPath .\artifacts\HakinetKids_Extension_1.0.0_Edge.zip
```

Each store ZIP contains only:

```text
manifest.json
service_worker.js
icon.png
```

The Native Messaging Host is intentionally distributed by the Windows
installer, not inside the browser extension ZIP.

## Store listing description - Vietnamese

Use the following text in the Chrome Web Store **Mô tả** field:

> Hakinet Kids - Active Tab Monitor kết nối trình duyệt với ứng dụng Hakinet Kids được cài đặt trên thiết bị được quản lý. Extension theo dõi URL của tab đang hoạt động khi người dùng chuyển tab hoặc điều hướng, sau đó gửi URL đến Native Messaging Host cục bộ.
>
> Ứng dụng Hakinet Kids sử dụng thông tin này để xác định tên miền, áp dụng các quy tắc an toàn web và chặn website theo cấu hình của phụ huynh hoặc quản trị viên.
>
> Extension không đọc nội dung trang web, mật khẩu, dữ liệu biểu mẫu, phím bấm hoặc tệp. Các URL nội bộ của trình duyệt như `chrome://`, `edge://`, `about:` và `file://` không được theo dõi.
>
> Yêu cầu cài đặt Hakinet Kids desktop application và Native Messaging Host trên thiết bị.

## Store listing description - English

> Hakinet Kids - Active Tab Monitor connects the browser to the Hakinet Kids desktop application installed on a managed device. The extension monitors the active tab URL when the user changes tabs or navigates, then sends the URL to the locally installed Native Messaging Host.
>
> The Hakinet Kids application uses this information to identify the website domain and apply web-safety or blocking rules configured by a parent or administrator.
>
> The extension does not read webpage content, passwords, form data, keystrokes, or files. Browser-internal URLs such as `chrome://`, `edge://`, `about:`, and `file://` are not monitored.
>
> The Hakinet Kids desktop application and Native Messaging Host are required.

## Store publication notes

- Use the Chrome package for Chrome Web Store and the Edge package for Edge
  Add-ons. Do not upload the Edge ZIP to Chrome Web Store.
- Store packages must be published before the MSI force-install policy can
  download them.
- After a store assigns the final extension ID, update the corresponding
  Native Messaging `allowed_origins` and distribution configuration before
  rebuilding the MSI.
- Keep the privacy policy, store disclosures, permission justifications, and
  description consistent with the actual data flow.
