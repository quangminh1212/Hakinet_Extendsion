from html import escape
from pathlib import Path
import hashlib

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    NextPageTemplate,
    KeepTogether,
)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.graphics.shapes import Drawing, Rect, Line, String


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "Bao_cao_do_an_Hakinet_Kids.pdf"
PAGE_W, PAGE_H = A4
FONT_DIR = Path(r"C:\Windows\Fonts")

pdfmetrics.registerFont(TTFont("TimesNewRoman", str(FONT_DIR / "times.ttf")))
pdfmetrics.registerFont(TTFont("TimesNewRoman-Bold", str(FONT_DIR / "timesbd.ttf")))
pdfmetrics.registerFont(TTFont("TimesNewRoman-Italic", str(FONT_DIR / "timesi.ttf")))
pdfmetrics.registerFont(TTFont("TimesNewRoman-BoldItalic", str(FONT_DIR / "timesbi.ttf")))
pdfmetrics.registerFontFamily(
    "TimesNewRoman",
    normal="TimesNewRoman",
    bold="TimesNewRoman-Bold",
    italic="TimesNewRoman-Italic",
    boldItalic="TimesNewRoman-BoldItalic",
)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(
    name="BodyVN", fontName="TimesNewRoman", fontSize=12.5, leading=18.5,
    alignment=TA_JUSTIFY, firstLineIndent=0.55 * cm, spaceAfter=5,
    textColor=colors.black, allowWidows=0, allowOrphans=0,
))
styles.add(ParagraphStyle(
    name="BodyNoIndent", parent=styles["BodyVN"], firstLineIndent=0,
))
styles.add(ParagraphStyle(
    name="CoverSchool", fontName="TimesNewRoman-Bold", fontSize=14, leading=19,
    alignment=TA_CENTER, spaceAfter=2,
))
styles.add(ParagraphStyle(
    name="CoverUnit", fontName="TimesNewRoman", fontSize=13, leading=18,
    alignment=TA_CENTER, spaceAfter=2,
))
styles.add(ParagraphStyle(
    name="CoverKind", fontName="TimesNewRoman-Bold", fontSize=16, leading=22,
    alignment=TA_CENTER, spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="CoverTitle", fontName="TimesNewRoman-Bold", fontSize=19, leading=27,
    alignment=TA_CENTER, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="CoverSubtitle", fontName="TimesNewRoman-Bold", fontSize=13.5, leading=19,
    alignment=TA_CENTER, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="CoverField", fontName="TimesNewRoman", fontSize=13, leading=21,
    alignment=TA_LEFT, leftIndent=2 * cm, spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="Chapter", fontName="TimesNewRoman-Bold", fontSize=16, leading=22,
    alignment=TA_CENTER, spaceBefore=4, spaceAfter=14, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Section", fontName="TimesNewRoman-Bold", fontSize=13.5, leading=19,
    alignment=TA_LEFT, spaceBefore=11, spaceAfter=6, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Subsection", fontName="TimesNewRoman-Bold", fontSize=12.5, leading=18,
    alignment=TA_LEFT, spaceBefore=8, spaceAfter=4, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Caption", fontName="TimesNewRoman-Italic", fontSize=10.5, leading=14,
    alignment=TA_CENTER, spaceBefore=4, spaceAfter=7,
))
styles.add(ParagraphStyle(
    name="Small", fontName="TimesNewRoman", fontSize=9.2, leading=12.2,
    alignment=TA_LEFT, spaceAfter=0,
))
styles.add(ParagraphStyle(
    name="SmallCenter", parent=styles["Small"], alignment=TA_CENTER,
))
styles.add(ParagraphStyle(
    name="Reference", fontName="TimesNewRoman", fontSize=9.5, leading=13,
    alignment=TA_LEFT, leftIndent=0.8 * cm, firstLineIndent=-0.8 * cm,
    spaceAfter=5,
))
styles.add(ParagraphStyle(
    name="FrontTitle", fontName="TimesNewRoman-Bold", fontSize=16, leading=21,
    alignment=TA_CENTER, spaceAfter=14,
))
styles.add(ParagraphStyle(
    name="TOC1", fontName="TimesNewRoman", fontSize=11.5, leading=17,
    leftIndent=0, firstLineIndent=0, spaceBefore=3,
))
styles.add(ParagraphStyle(
    name="TOC2", fontName="TimesNewRoman", fontSize=10.5, leading=15,
    leftIndent=18, firstLineIndent=0, spaceBefore=1,
))


def p(text, style="BodyVN"):
    return Paragraph(escape(text).replace("\n", "<br/>"), styles[style])


def heading(text, level):
    style = "Chapter" if level == 0 else ("Section" if level == 1 else "Subsection")
    obj = Paragraph(escape(text), styles[style])
    obj._tocLevel = level
    obj._bookmarkKey = "h" + hashlib.sha1(text.encode("utf-8")).hexdigest()[:16]
    obj._tocText = text
    return obj


def cell(text, bold=False, center=False):
    style = "SmallCenter" if center else "Small"
    body = escape(str(text)).replace("\n", "<br/>")
    if bold:
        body = "<b>" + body + "</b>"
    return Paragraph(body, styles[style])


def make_table(rows, widths, header=True):
    processed = []
    for ridx, row in enumerate(rows):
        processed.append([
            item if isinstance(item, Paragraph) else cell(item, bold=(header and ridx == 0))
            for item in row
        ])
    table = Table(processed, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    commands = [
        ("GRID", (0, 0), (-1, -1), 0.45, colors.black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4.2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4.2),
        ("TOPPADDING", (0, 0), (-1, -1), 4.0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.0),
    ]
    if header:
        commands.extend([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8E8E8")),
            ("LINEBELOW", (0, 0), (-1, 0), 0.8, colors.black),
        ])
        for ridx in range(2, len(rows), 2):
            commands.append(("BACKGROUND", (0, ridx), (-1, ridx), colors.HexColor("#F7F7F7")))
    table.setStyle(TableStyle(commands))
    return table


class ReportDoc(BaseDocTemplate):
    def __init__(self, filename):
        cover_frame = Frame(
            2 * cm, 1.8 * cm, PAGE_W - 4 * cm, PAGE_H - 3.6 * cm,
            id="cover", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
        )
        body_frame = Frame(
            3 * cm, 2 * cm, PAGE_W - 5.5 * cm, PAGE_H - 4 * cm,
            id="body", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
        )
        super().__init__(
            filename, pagesize=A4, leftMargin=3 * cm, rightMargin=2.5 * cm,
            topMargin=2 * cm, bottomMargin=2 * cm,
            title="Báo cáo phân tích - Hakinet Kids Active Tab Monitor",
            author="Báo cáo học phần",
            subject="Phân tích mã nguồn trong repository Hakinet_Extendsion",
        )
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame]),
            PageTemplate(id="front", frames=[body_frame], onPage=self.decorate),
            PageTemplate(id="body", frames=[body_frame], onPage=self.decorate),
        ])

    def decorate(self, canvas, doc):
        canvas.saveState()
        page_no = canvas.getPageNumber() - 2
        canvas.setFont("TimesNewRoman-Italic", 8.7)
        canvas.setFillColor(colors.black)
        canvas.drawString(doc.leftMargin, PAGE_H - 0.95 * cm, "BÁO CÁO ĐỒ ÁN - HAKINET ACTIVE TAB MONITOR")
        canvas.setStrokeColor(colors.black)
        canvas.setLineWidth(0.35)
        canvas.line(doc.leftMargin, PAGE_H - 1.08 * cm, PAGE_W - doc.rightMargin, PAGE_H - 1.08 * cm)
        canvas.setFont("TimesNewRoman", 9)
        canvas.drawRightString(PAGE_W - doc.rightMargin, 0.95 * cm, str(page_no))
        canvas.restoreState()

    def afterFlowable(self, flowable):
        if not hasattr(flowable, "_tocLevel"):
            return
        key = flowable._bookmarkKey
        self.canv.bookmarkPage(key)
        self.canv.addOutlineEntry(flowable._tocText, key, flowable._tocLevel, False)
        if flowable._tocLevel == 0:
            self.notify("TOCEntry", (flowable._tocLevel, flowable._tocText, self.page - 2, key))


def make_architecture_diagram():
    d = Drawing(420, 178)
    boxes = [
        (0, 70, "Chromium", "browser APIs", False),
        (70, 89, "Extension MV3", "service worker", True),
        (159, 94, "Native Host", "JSON over stdio", True),
        (253, 81, "NamedPipeWrapper", "MessagePack IPC", True),
        (334, 86, "agent-svc", "receiver outside repo", False),
    ]
    y, h = 66, 48
    d.add(Rect(70, 42, 264, 96, strokeColor=colors.HexColor("#1F4E79"),
               fillColor=None, strokeWidth=1.3))
    d.add(String(202, 126, "PHẦN MÃ NGUỒN THUỘC REPOSITORY NÀY",
                 textAnchor="middle", fontName="TimesNewRoman-Bold", fontSize=8.2,
                 fillColor=colors.HexColor("#1F4E79")))
    for x, w, title, subtitle, included in boxes:
        fill = colors.HexColor("#E8F1F8") if included else colors.HexColor("#F4F4F4")
        d.add(Rect(x, y, w, h, strokeColor=colors.black, fillColor=fill, strokeWidth=0.8))
        d.add(String(x + w / 2, y + 29, title, textAnchor="middle",
                     fontName="TimesNewRoman-Bold", fontSize=7.4))
        d.add(String(x + w / 2, y + 15, subtitle, textAnchor="middle",
                     fontName="TimesNewRoman", fontSize=6.5))
    for (x1, w1, *_), (x2, *_rest) in zip(boxes, boxes[1:]):
        start, end, cy = x1 + w1, x2, y + h / 2
        d.add(Line(start + 1, cy, end - 2, cy, strokeColor=colors.black, strokeWidth=0.8))
        d.add(Line(end - 5, cy + 3, end - 2, cy, strokeColor=colors.black, strokeWidth=0.8))
        d.add(Line(end - 5, cy - 3, end - 2, cy, strokeColor=colors.black, strokeWidth=0.8))
    d.add(String(202, 24, "URL được chuyển qua IPC; phần phân loại chính sách không nằm trong repo này.",
                 textAnchor="middle", fontName="TimesNewRoman-Italic", fontSize=7.6))
    return d


story = []

# Bìa ngoài
story.extend([
    Spacer(1, 1.2 * cm),
    p("ĐẠI HỌC BÁCH KHOA HÀ NỘI", "CoverSchool"),
    p("TRƯỜNG CÔNG NGHỆ THÔNG TIN VÀ TRUYỀN THÔNG", "CoverUnit"),
    Spacer(1, 2.0 * cm),
    p("BÁO CÁO ĐỒ ÁN", "CoverKind"),
    Spacer(1, 0.7 * cm),
    p("KHẢO SÁT TIỆN ÍCH HAKINET KIDS\nACTIVE TAB MONITOR", "CoverTitle"),
    p("PHÂN TÍCH MÃ NGUỒN VÀ RANH GIỚI TÍCH HỢP TRONG REPOSITORY", "CoverSubtitle"),
    Spacer(1, 3.0 * cm),
    p("HÀ NỘI - THÁNG 10 NĂM 2026", "CoverUnit"),
    PageBreak(),
])

# Bìa trong
story.extend([
    Spacer(1, 1.0 * cm),
    p("ĐẠI HỌC BÁCH KHOA HÀ NỘI", "CoverSchool"),
    p("TRƯỜNG CÔNG NGHỆ THÔNG TIN VÀ TRUYỀN THÔNG", "CoverUnit"),
    Spacer(1, 1.3 * cm),
    p("BÁO CÁO ĐỒ ÁN", "CoverKind"),
    Spacer(1, 0.5 * cm),
    p("KHẢO SÁT TIỆN ÍCH HAKINET KIDS - ACTIVE TAB MONITOR", "CoverTitle"),
    p("PHẠM VI: CÁC TỆP CÓ TRONG REPOSITORY HAKINET_EXTENDSION", "CoverSubtitle"),
    Spacer(1, 1.0 * cm),
    p("Sinh viên: ______________________________________________", "CoverField"),
    p("Mã số sinh viên: _________________________________________", "CoverField"),
    p("Học phần: _______________________________________________", "CoverField"),
    p("Giảng viên hướng dẫn: ____________________________________", "CoverField"),
    Spacer(1, 1.8 * cm),
    p("HÀ NỘI - THÁNG 10 NĂM 2026", "CoverUnit"),
    NextPageTemplate("front"),
    PageBreak(),
])

# Tóm tắt
story.extend([
    p("TÓM TẮT", "FrontTitle"),
    p(
        "Báo cáo khảo sát repository Hakinet_Extendsion, một bản mã nguồn độc lập "
        "của tiện ích Chromium Hakinet Kids - Active Tab Monitor. Phần được phân tích "
        "gồm extension Manifest V3, Native Messaging Host và thư viện NamedPipeWrapper "
        "được Host tham chiếu trực tiếp.",
    ),
    p(
        "Extension theo dõi URL của tab đang hoạt động, lọc một số địa chỉ nội bộ của "
        "trình duyệt, rồi gửi thông điệp activeTab tới Native Messaging Host. Host "
        "chuyển tiếp URL qua thông điệp IPC WEB trên named pipe cục bộ. Repository "
        "không chứa dịch vụ nhận IPC, bộ cài desktop, giao diện trang chặn hay hệ thống "
        "máy chủ; các thành phần đó chỉ được nêu như ranh giới phụ thuộc, không được "
        "mô tả hành vi bên trong.",
    ),
    p(
        "Các nhận định trong báo cáo dựa trên việc đọc tệp nguồn và cấu hình trong "
        "repository. Báo cáo không coi việc mã nguồn có listener hoặc protocol là bằng "
        "chứng cho cài đặt hay vận hành thành công trên thiết bị.",
    ),
    Spacer(1, 8),
    p("Từ khóa: Chromium, Manifest V3, active tab, Native Messaging, Named Pipe, IPC.", "BodyNoIndent"),
    PageBreak(),
    p("MỤC LỤC", "FrontTitle"),
])

toc = TableOfContents()
toc.levelStyles = [styles["TOC1"], styles["TOC2"], styles["TOC2"]]
toc.dotsMinLevel = 0
story.append(toc)
story.append(PageBreak())

story.append(p("DANH MỤC TỪ VIẾT TẮT", "FrontTitle"))
story.append(make_table([
    ["Từ viết tắt", "Diễn giải"],
    ["API", "Giao diện lập trình ứng dụng."],
    ["IPC", "Giao tiếp giữa các tiến trình."],
    ["MV3", "Manifest V3, phiên bản manifest của extension Chromium."],
    ["URL", "Địa chỉ tài nguyên trên trình duyệt."],
    ["Host", "Native Messaging Host chạy cục bộ trên Windows."],
], [3.0 * cm, 12.0 * cm]))
story.append(Spacer(1, 10))
story.append(p(
    "Quy ước: “Có trong mã nguồn” mô tả hành vi nhìn thấy trong các tệp của "
    "repository. “Phụ thuộc ngoài repository” chỉ nêu giao diện mà mã nguồn hiện "
    "tại gọi tới; không hàm ý đã xác minh dịch vụ nhận hoặc chính sách phía sau.",
    "BodyNoIndent",
))
story.append(NextPageTemplate("body"))
story.append(PageBreak())

# Chương 1
story.extend([
    heading("1. GIỚI THIỆU VÀ PHẠM VI", 0),
    heading("1.1. Bối cảnh", 1),
    p(
        "Trình duyệt Chromium quản lý trạng thái tab và điều hướng. Repository này "
        "đóng gói một extension nhỏ để lấy URL của tab đang hoạt động và chuyển "
        "thông tin đó tới một tiến trình Native Messaging cục bộ. Tiến trình Host "
        "sau đó gửi URL qua named pipe theo hợp đồng IPC WEB.",
    ),
    heading("1.2. Mục tiêu của phần mã nguồn", 1),
    p(
        "Mục tiêu có thể xác nhận từ các tệp trong repository là: theo dõi tab "
        "đang hoạt động qua Browser API; không gửi các scheme nội bộ đã khai báo; "
        "tránh gửi lặp URL liên tiếp trong cùng tab; gửi JSON qua Native Messaging; "
        "và chuyển tiếp URL tới named pipe mà Host được cấu hình sử dụng.",
    ),
    heading("1.3. Ranh giới phạm vi", 1),
    make_table([
        ["Thuộc phạm vi repository", "Không thuộc phạm vi repository"],
        ["manifest.json và service_worker.js của extension.", "Mã agent-svc nhận và xử lý IPC WEB."],
        ["Native Messaging Host và manifest mẫu.", "Bộ cài đặt desktop và thao tác đăng ký registry thực tế."],
        ["NamedPipeWrapper, kiểu IpcMessage và mã IPC được khai báo.", "Giao diện agent-ui, trang chặn và chính sách web."],
        ["Script tạo gói extension Chrome và Edge.", "Backend và thông báo từ máy chủ."],
    ], [7.5 * cm, 7.5 * cm]),
    p(
        "Các thành phần ngoài phạm vi chỉ được nhắc để giải thích điểm kết nối. "
        "Repository không cung cấp đủ mã nguồn để kết luận chúng phân loại website, "
        "lưu lịch sử, chặn truy cập hay gửi thông báo như thế nào.",
        "BodyNoIndent",
    ),
    heading("1.4. Phương pháp", 1),
    p(
        "Báo cáo đọc README, manifest, service worker, Native Host, mẫu host manifest, "
        "script đóng gói và thư viện NamedPipeWrapper trong repository. Kết quả là "
        "phân tích tĩnh; không có phép đo độ trễ hoặc xác nhận end-to-end trong tài liệu này.",
    ),
    PageBreak(),
])

# Chương 2
story.extend([
    heading("2. THÀNH PHẦN TRONG REPOSITORY", 0),
    heading("2.1. Cấu trúc chính", 1),
    make_table([
        ["Thành phần", "Đường dẫn", "Vai trò theo mã nguồn"],
        ["Extension Chromium", "module/hakiextendsion/manifest.json", "Khai báo Manifest V3, quyền tabs, webNavigation, nativeMessaging và service worker."],
        ["Theo dõi tab", "module/hakiextendsion/service_worker.js", "Nghe sự kiện tab/cửa sổ, lọc URL và gửi thông điệp activeTab."],
        ["Native Host", "module/hakiextendsion/native-host/Program.cs", "Đọc JSON từ stdio của trình duyệt, chuyển URL sang IPC và trả kết quả."],
        ["Cấu hình Host", "module/hakiextendsion/native-host-manifest.template.json", "Khai báo tên host, đường dẫn cài đặt dạng placeholder và extension origins được phép."],
        ["Giao thức IPC", "NamedPipeWrapper/Constants.cs", "Khai báo tên pipe, IpcMessage và mã IPC_CODE_REQUEST."],
        ["Thư viện pipe", "NamedPipeWrapper/", "Đọc/ghi thông điệp trên named pipe bằng MessagePack."],
        ["Đóng gói", "module/hakiextendsion/build-cws-package.ps1", "Tạo ZIP extension cho Chrome Web Store hoặc Edge Add-ons."],
    ], [3.2 * cm, 5.1 * cm, 6.7 * cm]),
    heading("2.2. Extension Manifest V3", 1),
    p(
        "manifest.json khai báo phiên bản Manifest 3, service_worker.js làm background "
        "service worker, cùng các quyền tabs, webNavigation và nativeMessaging. "
        "Manifest không khai báo content script hoặc quyền đọc nội dung form. Mô tả "
        "trong README cũng nói extension không đọc nội dung trang, mật khẩu, phím bấm "
        "hay tệp.",
    ),
    heading("2.3. Native Messaging Host", 1),
    p(
        "Host là chương trình .NET 8 cho Windows. Mẫu manifest đặt tên "
        "com.hakinet.kids.browser, kiểu stdio, đường dẫn EXE có placeholder "
        "__INSTALL_DIR__ và danh sách allowed_origins. Repository chứa mẫu và mã Host; "
        "không chứa quy trình cài đặt thực tế để thay placeholder hoặc đăng ký host.",
    ),
    heading("2.4. NamedPipeWrapper", 1),
    p(
        "Thư viện khai báo pipe hkn-agent-ipc-name và kiểu IpcMessage gồm mã client/server, "
        "nội dung client/server cùng correlationId. Dữ liệu được tuần tự hóa bằng "
        "MessagePack. Native Host tham chiếu thư viện này trong project file.",
    ),
    PageBreak(),
])

# Chương 3
story.extend([
    heading("3. LUỒNG DỮ LIỆU VÀ GIAO THỨC", 0),
    heading("3.1. Luồng xử lý", 1),
    make_architecture_diagram(),
    p("Hình 3.1. Ranh giới mã nguồn và điểm giao tiếp cục bộ.", "Caption"),
    p(
        "Khi extension khởi chạy, được cài đặt hoặc trình duyệt đổi cửa sổ đang focus, "
        "service worker quét tab active của cửa sổ focus. Nó cũng nghe các sự kiện "
        "onActivated, onUpdated, onReplaced, onRemoved, onFocusChanged, onCommitted và "
        "onHistoryStateUpdated. Hai sự kiện webNavigation chỉ xử lý frame gốc.",
    ),
    p(
        "isTrackableUrl loại các scheme nội bộ được liệt kê trong service_worker.js. "
        "Bản đồ lastSentUrlByTab giữ URL gần nhất theo tab để bỏ qua bản gửi trùng. "
        "Khi tab đóng hoặc bị thay thế, trạng thái tương ứng được dọn.",
    ),
    heading("3.2. Thông điệp extension gửi", 1),
    make_table([
        ["Trường", "Ý nghĩa trong payload"],
        ["type", "Giá trị activeTab."],
        ["url", "URL hiện tại của tab; trường được Host chuyển tiếp sang IPC."],
        ["title", "Tiêu đề tab; metadata hỗ trợ ở phía extension/Host."],
        ["tabId, windowId", "Định danh tab và cửa sổ nếu API cung cấp số hợp lệ."],
        ["browser", "Chuỗi chromium."],
        ["timestamp", "Thời điểm gửi theo Date.now(); trường này không có trong NativeRequest của Host."],
    ], [4.2 * cm, 10.8 * cm]),
    p(
        "Extension gọi runtime.connectNative với tên com.hakinet.kids.browser rồi "
        "postMessage payload. Native Messaging truyền thông điệp JSON có tiền tố độ "
        "dài little-endian 4 byte. Host giới hạn mỗi payload đầu vào ở 1 MiB.",
    ),
    heading("3.3. Thông điệp Host gửi qua named pipe", 1),
    p(
        "ForwardAsync chỉ nhận type activeTab và URL không rỗng. Host tạo correlationId, "
        "rồi gửi IpcMessage với clientCode WEB, clientMessage là URL và correlationId. "
        "Các trường title, tabId, windowId, browser và timestamp không được đưa vào "
        "IpcMessage hiện tại.",
    ),
    p(
        "Host chờ pipe tối đa 3 giây để kết nối và tối đa 5 giây để nhận phản hồi có "
        "correlationId khớp. Host ánh xạ serverCode == 1 thành Blocked=true trong "
        "NativeResponse, rồi ghi phản hồi theo định dạng Native Messaging.",
    ),
    heading("3.4. Chiều phản hồi", 1),
    p(
        "service_worker.js hiện đăng ký onDisconnect nhưng không đăng ký port.onMessage. "
        "Vì vậy extension gửi URL nhưng không xử lý NativeResponse trong mã hiện tại. "
        "Repository chỉ cho thấy Host chuẩn bị phản hồi; không chứa dịch vụ nhận IPC để "
        "xác minh ý nghĩa các serverCode khác hoặc hành động sau khi phân loại.",
    ),
    PageBreak(),
])

# Chương 4
story.extend([
    heading("4. YÊU CẦU VÀ RANH GIỚI DỮ LIỆU", 0),
    heading("4.1. Yêu cầu chức năng nhìn thấy trong mã", 1),
    make_table([
        ["Mã", "Yêu cầu", "Bằng chứng trong repository"],
        ["FR-01", "Gửi URL tab active khi đổi tab, điều hướng, focus hoặc cập nhật lịch sử SPA.", "Các listener tabs, windows và webNavigation trong service_worker.js."],
        ["FR-02", "Bỏ qua scheme nội bộ được liệt kê.", "isTrackableUrl trong service_worker.js."],
        ["FR-03", "Giảm gửi trùng URL trong cùng tab.", "lastSentUrlByTab trong service_worker.js."],
        ["FR-04", "Chuyển payload activeTab qua Native Messaging.", "connectNative và postMessage trong service_worker.js."],
        ["FR-05", "Chuyển URL qua IPC WEB và ghép phản hồi theo correlationId.", "ServiceBridge trong native-host/Program.cs."],
        ["FR-06", "Đóng gói extension cho cửa hàng Chrome hoặc Edge.", "build-cws-package.ps1."],
    ], [1.5 * cm, 7.1 * cm, 6.4 * cm]),
    heading("4.2. Ranh giới dữ liệu", 1),
    p(
        "URL là dữ liệu chính được gửi tới Host và tiếp tục sang pipe. Payload của "
        "extension còn có title, tabId, windowId, browser và timestamp; tuy nhiên "
        "NativeRequest không khai báo timestamp, còn IpcMessage chỉ nhận URL cùng "
        "correlationId và mã WEB. Báo cáo không giả định các metadata đó được dịch vụ "
        "bên ngoài nhận.",
    ),
    p(
        "Trong các tệp của extension không thấy content script hoặc logic trích xuất "
        "DOM. README nêu rõ extension không đọc nội dung trang, mật khẩu, form, keystroke "
        "hoặc tệp. Dù vậy, URL đầy đủ có thể chứa đường dẫn và query string; mã hiện tại "
        "chuyển nguyên URL cho Host và IPC.",
    ),
    heading("4.3. Yêu cầu vận hành bên ngoài repository", 1),
    p(
        "Để luồng cục bộ hoạt động cần trình duyệt Chromium, Native Messaging Host được "
        "đăng ký với đường dẫn và origin phù hợp, cùng tiến trình đang lắng nghe pipe "
        "hkn-agent-ipc-name. Đây là điều kiện giao tiếp; repository này không chứa bộ "
        "cài đặt hay tiến trình nhận pipe.",
    ),
    PageBreak(),
])

# Chương 5
story.extend([
    heading("5. ĐÓNG GÓI VÀ CÀI ĐẶT", 0),
    heading("5.1. Gói extension", 1),
    p(
        "build-cws-package.ps1 xác nhận manifest_version là 3, phiên bản có định dạng "
        "số và có icon 128. Gói extension chỉ gồm manifest.json, service_worker.js và "
        "icon.png. Khi tạo gói cửa hàng, script loại trường key khỏi manifest để cửa "
        "hàng cấp extension ID.",
    ),
    p(
        "Chạy script không có tham số sẽ tạo gói Chrome Web Store và Edge Add-ons. "
        "Tùy chọn -Edge hoặc -OutputPath cho phép tạo một gói riêng. Script kiểm tra "
        "danh sách tệp trong ZIP sau khi nén. Native Host không nằm trong ZIP extension; "
        "README mô tả Host được phân phối riêng bởi trình cài đặt Windows.",
    ),
    heading("5.2. Đăng ký Native Host", 1),
    p(
        "native-host-manifest.template.json chỉ là mẫu: trường path cần thay "
        "__INSTALL_DIR__, và allowed_origins giới hạn extension origin được kết nối. "
        "Quy trình ghi registry, cấp quyền pipe và cài EXE không có trong repository, "
        "nên không thuộc phần đã triển khai được đánh giá ở đây.",
    ),
    heading("5.3. Yêu cầu môi trường build", 1),
    make_table([
        ["Phần", "Yêu cầu đọc được từ cấu hình"],
        ["Native Host", "Windows; TargetFramework net8.0-windows10.0.17763.0."],
        ["NamedPipeWrapper", "Cùng target Windows; package MessagePack phiên bản 3.1.8."],
        ["Extension", "Trình duyệt Chromium hỗ trợ tabs, webNavigation và nativeMessaging."],
        ["Gói cửa hàng", "PowerShell và các tệp manifest.json, service_worker.js, icon.png."],
    ], [4.2 * cm, 10.8 * cm]),
    PageBreak(),
])

# Chương 6
story.extend([
    heading("6. GIỚI HẠN VÀ KẾ HOẠCH NGHIỆM THU", 0),
    heading("6.1. Giới hạn có thể kết luận từ mã nguồn", 1),
    make_table([
        ["Quan sát", "Ý nghĩa đối với báo cáo"],
        ["Không có mã agent-svc, agent-ui hoặc backend.", "Không thể kết luận về phân loại website, hành vi chặn, lịch sử hay thông báo người dùng."],
        ["Host manifest có placeholder cài đặt.", "Mẫu cấu hình chưa chứng minh Host đã đăng ký trên thiết bị."],
        ["Extension không nghe port.onMessage.", "Kết quả NativeResponse chưa được xử lý bởi service worker hiện tại."],
        ["lastSentUrlByTab được cập nhật trước khi kiểm tra kết nối Host.", "Có thể cần kiểm thử khả năng gửi lại sau lỗi kết nối tạm thời."],
        ["Không có log chạy trình duyệt trong phạm vi báo cáo.", "Các listener và timeout được xác nhận tĩnh, chưa đo vận hành thực tế."],
    ], [5.0 * cm, 10.0 * cm]),
    heading("6.2. Ma trận nghiệm thu đề xuất", 1),
    make_table([
        ["Ca", "Thao tác", "Kết quả cần kiểm tra"],
        ["AT-01", "Khởi động trình duyệt với một tab HTTP/HTTPS.", "Host nhận thông điệp activeTab và URL đúng."],
        ["AT-02", "Đổi tab, focus cửa sổ khác, điều hướng tới URL mới.", "Mỗi URL mới của tab active được gửi một lần."],
        ["AT-03", "Điều hướng SPA bằng history API.", "URL mới ở frame chính được gửi."],
        ["AT-04", "Mở chrome://, edge://, about:, file:// hoặc trang extension.", "URL nội bộ bị bỏ qua."],
        ["AT-05", "Dừng Host hoặc server pipe trong lúc gửi.", "Lỗi/timeout được ghi nhận; xác định hành vi thử gửi lại."],
        ["AT-06", "Trả phản hồi IPC serverCode bằng 0 và 1.", "Host trả NativeResponse đúng; lưu ý extension chưa xử lý response."],
        ["AT-07", "Tạo gói Chrome và Edge.", "ZIP chỉ chứa manifest.json, service_worker.js và icon.png."],
    ], [1.4 * cm, 6.3 * cm, 7.3 * cm]),
    p(
        "Đây là kế hoạch kiểm tra đề xuất, không phải kết quả đã chạy. Các ca liên quan "
        "đến chính sách hoặc trang chặn cần một receiver nằm ngoài repository và phải "
        "được báo cáo riêng nếu thực hiện.",
        "BodyNoIndent",
    ),
    PageBreak(),
])

# Kết luận và tài liệu
story.extend([
    heading("7. KẾT LUẬN", 0),
    p(
        "Repository Hakinet_Extendsion chứa ba phần liên quan trực tiếp: extension "
        "Chromium Manifest V3, Native Messaging Host và NamedPipeWrapper. Luồng mã "
        "nguồn bắt đầu từ sự kiện tab, gửi URL qua Native Messaging, rồi chuyển URL "
        "qua IPC WEB trên named pipe cục bộ.",
    ),
    p(
        "Phần mã nguồn này là cầu nối nhận biết và chuyển tiếp URL. Mã nguồn hiện có "
        "không chứa bộ phân loại website, giao diện điều hướng trang chặn, installer "
        "đăng ký host, backend hoặc logic thông báo cho phụ huynh. Vì vậy, báo cáo "
        "giới hạn mô tả vào các thành phần và giao thức hiện diện trong repository.",
    ),
    p(
        "Kết luận về việc cài đặt, độ tin cậy, độ trễ hoặc chặn website chỉ nên đưa ra "
        "sau khi chạy các ca nghiệm thu trên cấu hình trình duyệt và Native Host thực tế.",
    ),
    PageBreak(),
    heading("TÀI LIỆU THAM KHẢO TRONG REPOSITORY", 0),
    p("[1] README.md - mô tả bản mã nguồn độc lập và các thư mục thành phần.", "Reference"),
    p("[2] module/hakiextendsion/README.md - chức năng, luồng dữ liệu, yêu cầu và hướng dẫn gói extension.", "Reference"),
    p("[3] module/hakiextendsion/manifest.json - quyền và khai báo service worker.", "Reference"),
    p("[4] module/hakiextendsion/service_worker.js - sự kiện tab, lọc URL, payload và Native Messaging.", "Reference"),
    p("[5] module/hakiextendsion/native-host/Program.cs - giao thức stdio, chuyển tiếp IPC, timeout và response.", "Reference"),
    p("[6] module/hakiextendsion/native-host/HakinetBrowserNativeHost.csproj - target framework và tham chiếu thư viện.", "Reference"),
    p("[7] module/hakiextendsion/native-host-manifest.template.json - host name, đường dẫn mẫu và allowed_origins.", "Reference"),
    p("[8] module/hakiextendsion/build-cws-package.ps1 - nội dung gói Chrome/Edge và kiểm tra ZIP.", "Reference"),
    p("[9] module/hakiextendsion/distribution.json - extension ID và URL cập nhật được khai báo.", "Reference"),
    p("[10] NamedPipeWrapper/Constants.cs và NamedPipeWrapper/NamedPipeWrapper.csproj - tên pipe, thông điệp IPC và MessagePack.", "Reference"),
])

OUT.parent.mkdir(parents=True, exist_ok=True)
doc = ReportDoc(str(OUT))
doc.multiBuild(story)
print(f"Wrote report PDF: {OUT}")
print("Scope: files and interfaces present in this repository only")
