from html import escape
from pathlib import Path
import hashlib
import os

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm, mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    NextPageTemplate,
)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.graphics.shapes import Drawing, Ellipse, Line, Rect, String


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output" / "pdf" / "Bao_cao_do_an_Hakinet_Kids.pdf"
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
    name="BodyVN", fontName="TimesNewRoman", fontSize=13.0, leading=19.5,
    alignment=TA_JUSTIFY, firstLineIndent=0.55 * cm, spaceAfter=5.0,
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
    name="CoverTitle", fontName="TimesNewRoman-Bold", fontSize=20, leading=29,
    alignment=TA_CENTER, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="CoverSubtitle", fontName="TimesNewRoman-Bold", fontSize=14, leading=20,
    alignment=TA_CENTER, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="CoverField", fontName="TimesNewRoman", fontSize=13, leading=21,
    alignment=TA_LEFT, leftIndent=2.0 * cm, spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="Chapter", fontName="TimesNewRoman-Bold", fontSize=17, leading=23,
    alignment=TA_CENTER, spaceBefore=4, spaceAfter=16, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Section", fontName="TimesNewRoman-Bold", fontSize=14, leading=19,
    alignment=TA_LEFT, spaceBefore=12, spaceAfter=7, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Subsection", fontName="TimesNewRoman-Bold", fontSize=12.8, leading=18,
    alignment=TA_LEFT, spaceBefore=8, spaceAfter=5, keepWithNext=True,
))
styles.add(ParagraphStyle(
    name="Caption", fontName="TimesNewRoman-Italic", fontSize=10.5, leading=14,
    alignment=TA_CENTER, spaceBefore=4, spaceAfter=7,
))
styles.add(ParagraphStyle(
    name="Small", fontName="TimesNewRoman", fontSize=9.2, leading=12.1,
    alignment=TA_LEFT, spaceAfter=0,
))
styles.add(ParagraphStyle(
    name="SmallCenter", parent=styles["Small"], alignment=TA_CENTER,
))
styles.add(ParagraphStyle(
    name="Reference", fontName="TimesNewRoman", fontSize=9.1, leading=12.5,
    alignment=TA_JUSTIFY, leftIndent=0.85 * cm, firstLineIndent=-0.85 * cm,
    spaceAfter=5,
))
styles.add(ParagraphStyle(
    name="FrontTitle", fontName="TimesNewRoman-Bold", fontSize=16, leading=21,
    alignment=TA_CENTER, spaceAfter=14,
))
styles.add(ParagraphStyle(
    name="TOC1", fontName="TimesNewRoman", fontSize=11.5, leading=18,
    leftIndent=0, firstLineIndent=0, spaceBefore=3,
))
styles.add(ParagraphStyle(
    name="TOC2", fontName="TimesNewRoman", fontSize=10.5, leading=15,
    leftIndent=18, firstLineIndent=0, spaceBefore=1,
))


def p(text, style="BodyVN"):
    return Paragraph(escape(text).replace("\n", "<br/>"), styles[style])


def rich(text, style="BodyVN"):
    return Paragraph(text, styles[style])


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


def make_table(rows, widths, header=True, font_size=9.0):
    processed = []
    for ridx, row in enumerate(rows):
        processed.append([
            item if isinstance(item, Paragraph) else cell(item, bold=(header and ridx == 0))
            for item in row
        ])
    t = Table(processed, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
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
    t.setStyle(TableStyle(commands))
    return t


class ReportDoc(BaseDocTemplate):
    def __init__(self, filename):
        cover_frame = Frame(
            2.0 * cm, 1.8 * cm, PAGE_W - 4.0 * cm, PAGE_H - 3.6 * cm,
            id="cover", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
        )
        standard_frame = Frame(
            3.5 * cm, 2.0 * cm, PAGE_W - 6.0 * cm, PAGE_H - 4.0 * cm,
            id="standard", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
        )
        super().__init__(
            filename, pagesize=A4, leftMargin=3.5 * cm, rightMargin=2.5 * cm,
            topMargin=2.0 * cm, bottomMargin=2.0 * cm,
            title="Báo cáo đồ án - Cầu nối Browser API và Hakinet Kids",
            author="Báo cáo học phần",
            subject="Chuyển URL tab đang hoạt động từ Browser API qua extension tới ứng dụng desktop Hakinet Kids",
        )
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame]),
            PageTemplate(id="front", frames=[standard_frame], onPage=self.decorate),
            PageTemplate(id="body", frames=[standard_frame], onPage=self.decorate),
        ])
        self._heading_count = 0

    def decorate(self, canvas, doc):
        canvas.saveState()
        page_no = canvas.getPageNumber() - 2
        canvas.setFont("TimesNewRoman-Italic", 8.7)
        canvas.setFillColor(colors.black)
        canvas.drawString(doc.leftMargin, PAGE_H - 0.95 * cm, "BÁO CÁO ĐỒ ÁN - HAKINET KIDS")
        canvas.setStrokeColor(colors.black)
        canvas.setLineWidth(0.35)
        canvas.line(doc.leftMargin, PAGE_H - 1.08 * cm, PAGE_W - doc.rightMargin, PAGE_H - 1.08 * cm)
        canvas.setFont("TimesNewRoman", 9)
        if canvas.getPageNumber() % 2:
            canvas.drawRightString(PAGE_W - doc.rightMargin, 0.95 * cm, str(page_no))
        else:
            canvas.drawString(doc.leftMargin, 0.95 * cm, str(page_no))
        canvas.restoreState()

    def afterFlowable(self, flowable):
        if not hasattr(flowable, "_tocLevel"):
            return
        self._heading_count += 1
        key = flowable._bookmarkKey
        self.canv.bookmarkPage(key)
        self.canv.addOutlineEntry(flowable._tocText, key, flowable._tocLevel, False)
        self.notify("TOCEntry", (flowable._tocLevel, flowable._tocText, self.page - 2, key))


def make_use_case_diagram():
    d = Drawing(425, 310)
    d.add(Rect(94, 16, 293, 278, strokeColor=colors.black, fillColor=None, strokeWidth=1))
    d.add(String(240, 282, "HỆ THỐNG HAKINET KIDS TRÊN THIẾT BỊ QUẢN LÝ",
                 textAnchor="middle", fontName="TimesNewRoman-Bold", fontSize=9.1))

    def actor(x, y, label):
        d.add(Ellipse(x, y + 21, 5, 5, strokeColor=colors.black, fillColor=None, strokeWidth=1))
        d.add(Line(x, y + 16, x, y - 2, strokeColor=colors.black, strokeWidth=1))
        d.add(Line(x - 10, y + 9, x + 10, y + 9, strokeColor=colors.black, strokeWidth=1))
        d.add(Line(x, y - 2, x - 8, y - 14, strokeColor=colors.black, strokeWidth=1))
        d.add(Line(x, y - 2, x + 8, y - 14, strokeColor=colors.black, strokeWidth=1))
        d.add(String(x, y - 30, label, textAnchor="middle", fontName="TimesNewRoman", fontSize=8.4))

    def usecase(x, y, label, extracted=False, w=112):
        d.add(Ellipse(x, y, w / 2, 15,
                      strokeColor=colors.black, fillColor=colors.HexColor("#F0F0F0") if extracted else colors.white,
                      strokeWidth=1.25 if extracted else 0.8))
        lines = label.split("|")
        if len(lines) == 1:
            d.add(String(x, y - 3, lines[0], textAnchor="middle", fontName="TimesNewRoman", fontSize=8.2))
        else:
            d.add(String(x, y + 2, lines[0], textAnchor="middle", fontName="TimesNewRoman", fontSize=8.0))
            d.add(String(x, y - 8, lines[1], textAnchor="middle", fontName="TimesNewRoman", fontSize=8.0))

    actor(38, 239, "Phụ huynh")
    actor(38, 98, "Trẻ em")
    actor(407, 188, "Trình duyệt")
    usecase(238, 251, "Thiết lập quy tắc web", w=124)
    usecase(238, 213, "Xem lịch sử truy cập", w=124)
    usecase(166, 164, "Truy cập website", w=112)
    usecase(300, 164, "Nhận diện tab và URL", extracted=True, w=132)
    usecase(300, 119, "Chuyển URL qua Native Host", extracted=True, w=148)
    usecase(238, 75, "Phân loại miền và ghi nhận", w=146)
    usecase(238, 36, "Chặn và mở trang thông báo", w=146)

    def assoc(x1, y1, x2, y2, dash=False):
        d.add(Line(x1, y1, x2, y2, strokeColor=colors.black, strokeWidth=0.7,
                  strokeDashArray=[2, 2] if dash else None))

    assoc(48, 248, 176, 251)
    assoc(48, 232, 176, 213)
    assoc(48, 101, 110, 157)
    assoc(397, 188, 366, 164)
    assoc(238, 149, 300, 134, True)
    assoc(300, 103, 274, 90, True)
    assoc(238, 60, 238, 51, True)
    d.add(Rect(105, 4, 11, 7, strokeColor=colors.black, fillColor=colors.HexColor("#F0F0F0"), strokeWidth=1.1))
    d.add(String(121, 5, "Nét đậm: có mã trong phần trích xuất; nét đứt: quan hệ luồng đề xuất", fontName="TimesNewRoman", fontSize=7.6))
    return d


def make_dataflow_diagram():
    d = Drawing(425, 130)
    d.add(String(
        212.5, 116, "CẦU NỐI URL TỪ API TRÌNH DUYỆT TỚI ỨNG DỤNG NGOÀI",
        textAnchor="middle", fontName="TimesNewRoman-Bold", fontSize=9.2,
    ))
    boxes = [
        (3, 68, ["API Chromium", "Tabs + WebNavigation"]),
        (79, 78, ["Extension MV3", "service worker"]),
        (165, 78, ["Native Messaging", "Host"]),
        (251, 65, ["Named Pipe", "IPC WEB"]),
        (324, 100, ["Hakinet Kids", "agent-svc"]),
    ]
    y, h = 48, 52
    for x, w, lines in boxes:
        d.add(Rect(x, y, w, h, strokeColor=colors.black,
                   fillColor=colors.HexColor("#F0F0F0"), strokeWidth=0.9))
        d.add(String(x + w / 2, y + 30, lines[0], textAnchor="middle",
                     fontName="TimesNewRoman-Bold", fontSize=8.0))
        d.add(String(x + w / 2, y + 17, lines[1], textAnchor="middle",
                     fontName="TimesNewRoman", fontSize=7.3))
    for (x1, w1, _), (x2, _, _) in zip(boxes, boxes[1:]):
        start, end, cy = x1 + w1, x2, y + h / 2
        d.add(Line(start, cy, end, cy, strokeColor=colors.black, strokeWidth=0.9))
        d.add(Line(end - 4, cy + 3, end, cy, strokeColor=colors.black, strokeWidth=0.9))
        d.add(Line(end - 4, cy - 3, end, cy, strokeColor=colors.black, strokeWidth=0.9))
    d.add(String(
        212.5, 25, "Payload extension: URL/title/tabId/windowId/browser/timestamp; NativeRequest bỏ timestamp.",
        textAnchor="middle", fontName="TimesNewRoman-Italic", fontSize=7.0,
    ))
    d.add(String(
        212.5, 13, "IPC WEB chuyển URL (clientMessage) và correlationId tới agent-svc.",
        textAnchor="middle", fontName="TimesNewRoman-Italic", fontSize=7.0,
    ))
    return d


story = []

# Bìa ngoài
story.extend([
    Spacer(1, 1.3 * cm),
    p("ĐẠI HỌC BÁCH KHOA HÀ NỘI", "CoverSchool"),
    p("TRƯỜNG CÔNG NGHỆ THÔNG TIN VÀ TRUYỀN THÔNG", "CoverUnit"),
    Spacer(1, 2.1 * cm),
    p("BÁO CÁO ĐỒ ÁN", "CoverKind"),
    Spacer(1, 0.8 * cm),
    p("XÂY DỰNG CẦU NỐI TỪ API TRÌNH DUYỆT QUA EXTENSION TỚI ỨNG DỤNG HAKINET KIDS", "CoverTitle"),
    p("NHẬN DIỆN WEBSITE TỪ URL TAB ĐANG HOẠT ĐỘNG", "CoverSubtitle"),
    Spacer(1, 3.2 * cm),
    p("HÀ NỘI - THÁNG 10 NĂM 2026", "CoverUnit"),
    PageBreak(),
])

# Bìa trong
story.extend([
    Spacer(1, 1.1 * cm),
    p("ĐẠI HỌC BÁCH KHOA HÀ NỘI", "CoverSchool"),
    p("TRƯỜNG CÔNG NGHỆ THÔNG TIN VÀ TRUYỀN THÔNG", "CoverUnit"),
    Spacer(1, 1.6 * cm),
    p("BÁO CÁO ĐỒ ÁN", "CoverKind"),
    Spacer(1, 0.5 * cm),
    p("XÂY DỰNG CẦU NỐI TỪ API TRÌNH DUYỆT QUA EXTENSION TỚI ỨNG DỤNG HAKINET KIDS", "CoverTitle"),
    p("NHẬN DIỆN WEBSITE TỪ URL TAB ĐANG HOẠT ĐỘNG", "CoverSubtitle"),
    Spacer(1, 1.2 * cm),
    p("Sinh viên: ______________________________________________", "CoverField"),
    p("Mã số sinh viên: _________________________________________", "CoverField"),
    p("Học phần: _______________________________________________", "CoverField"),
    p("Giảng viên hướng dẫn: ____________________________________", "CoverField"),
    Spacer(1, 2.2 * cm),
    p("HÀ NỘI - THÁNG 10 NĂM 2026", "CoverUnit"),
    NextPageTemplate("front"),
    PageBreak(),
])

story.extend([
    p("TÓM TẮT NỘI DUNG", "FrontTitle"),
    p(
        "Đề tài xây dựng cầu nối dữ liệu từ API Tabs và WebNavigation của trình duyệt "
        "Chromium, qua extension Manifest V3, tới ứng dụng desktop Hakinet Kids chạy "
        "bên ngoài trình duyệt. Extension lấy URL của tab đang hoạt động và chuyển URL "
        "qua Native Messaging Host rồi named pipe tới agent-svc. Nhờ đó, ứng dụng ngoài "
        "trình duyệt nhận biết URL và tên miền website mà tab đang sử dụng.",
        "BodyVN",
    ),
    p(
        "Đối chiếu SHA-256 xác nhận 31/31 tệp thuộc module/hakiextendsion và "
        "NamedPipeWrapper giống từng byte với HakinetKid Window. Trong toàn bộ 35 tệp "
        "của bản trích xuất, 33 tệp giống bản cha; README.md và .gitignore là hai khác "
        "biệt. Báo cáo xác nhận mã nguồn và yêu cầu cho cầu nối này, nhưng chưa có kết "
        "quả chạy end-to-end trên Chrome hoặc Edge.",
        "BodyVN",
    ),
    p("Từ khóa: Browser API, extension, URL tab hoạt động, Native Messaging, Hakinet Kids.", "BodyNoIndent"),
    PageBreak(),
    p("MỤC LỤC", "FrontTitle"),
])

toc = TableOfContents()
toc.levelStyles = [styles["TOC1"], styles["TOC2"], styles["TOC2"]]
toc.dotsMinLevel = 0
story.append(toc)
story.append(PageBreak())
story.append(p("DANH MỤC TỪ VIẾT TẮT", "FrontTitle"))
abbreviations = [
    ["Từ viết tắt", "Diễn giải"],
    ["API", "Giao diện lập trình ứng dụng (Application Programming Interface)"],
    ["IPC", "Giao tiếp giữa các tiến trình (Inter-Process Communication)"],
    ["MV3", "Manifest V3, phiên bản nền tảng extension của Chromium"],
    ["NFR", "Yêu cầu phi chức năng (Non-Functional Requirement)"],
    ["URL", "Địa chỉ tài nguyên đồng nhất (Uniform Resource Locator)"],
    ["UC", "Ca sử dụng (Use Case)"],
]
story.append(make_table(abbreviations, [3.0 * cm, 12.0 * cm]))
story.append(Spacer(1, 10))
story.append(p(
    "Quy ước chứng cứ: “Đã thấy trong mã nguồn” chỉ mô tả tĩnh các tệp được nêu; "
    "không đồng nghĩa luồng đã được chạy thành công. Những con số thời gian trong yêu "
    "cầu là mục tiêu đề xuất nếu chưa có phép đo.",
    "BodyNoIndent",
))
story.append(NextPageTemplate("body"))
story.append(PageBreak())

# Chương 1
story.extend([
    heading("1. ĐẶT VẤN ĐỀ", 0),
    heading("1.1. Bối cảnh", 1),
    p(
        "Trình duyệt nắm trạng thái các tab và URL qua những API dành cho extension; ứng "
        "dụng desktop Hakinet Kids chạy bên ngoài trình duyệt. Để ứng dụng desktop biết "
        "chính xác website nào đang được dùng, cần một đường truyền từ API trình duyệt "
        "qua extension tới tiến trình cục bộ nhận URL. Phần extension hiện có tên "
        "Hakinet Kids - Active Tab Monitor; README xác định nó phụ thuộc ứng dụng desktop "
        "và Native Messaging Host, không hoạt động độc lập.",
    ),
    heading("1.2. Lý do chọn đề tài và tính cấp thiết", 1),
    p(
        "Nếu không có cầu nối, ứng dụng ngoài trình duyệt không nhận được URL tab hiện "
        "hành để xác định website người dùng đang mở. URL có thể đổi khi chuyển tab, "
        "điều hướng hoặc ứng dụng web cập nhật lịch sử bằng JavaScript; do đó extension "
        "phải theo dõi đúng tab đang hoạt động và gửi giá trị mới nhất. Việc gửi URL "
        "đầy đủ cũng có thể truyền đường dẫn và query string qua ranh giới extension, "
        "host và dịch vụ, vì vậy cần làm rõ dữ liệu nào được nhận, truyền, ghi log và lưu.",
    ),
    p(
        "Tính cấp thiết ở đây là yêu cầu kỹ thuật và quyền riêng tư của một tính năng "
        "kiểm soát web trên thiết bị được quản lý. Báo cáo không sử dụng số liệu sự cố "
        "hay tỷ lệ sử dụng chưa có nguồn kiểm chứng.",
    ),
    heading("1.3. Mô tả tóm tắt đề tài", 1),
    p(
        "Đề tài xây dựng đường giao tiếp từ API Tabs và WebNavigation của Chromium qua "
        "extension Manifest V3 tới ứng dụng desktop Hakinet Kids. Extension lấy URL và "
        "tabId của tab đang hoạt động, gửi gói activeTab qua Native Messaging tới host "
        "cục bộ, rồi host chuyển URL bằng thông điệp WEB trên named pipe tới agent-svc. "
        "Ứng dụng ngoài trình duyệt dùng host URL để nhận diện tên miền và biết website "
        "đang được sử dụng. Việc phân loại/chặn chính sách là bước xử lý tiếp theo của "
        "ứng dụng desktop, không phải mục đích tự thân của extension.",
    ),
    heading("1.4. Mục tiêu đề tài", 1),
    p(
        "Mục tiêu tổng quát là giúp ứng dụng Hakinet Kids chạy ngoài trình duyệt biết "
        "đúng URL và website của tab Chromium đang hoạt động. Các mục tiêu cụ thể gồm: "
        "lấy URL mới nhất từ Tabs/WebNavigation API; chuyển thông tin qua extension, "
        "Native Messaging Host và named pipe tới agent-svc; giữ liên hệ giữa URL với "
        "tabId và thời điểm gửi để ứng dụng không nhầm tab; xác định yêu cầu chính xác, "
        "độ trễ, độ tin cậy và quyền riêng tư; đề xuất các ca kiểm chứng trên Chrome "
        "và Edge. Đối chiếu SHA-256 trong báo cáo xác nhận nguồn của thành phần tích hợp.",
    ),
    heading("1.5. Phạm vi đề tài và giới hạn", 1),
    p(
        "Phạm vi gồm đường lấy URL từ API Tabs/WebNavigation, extension MV3, Native "
        "Messaging Host, giao thức NamedPipeWrapper và điểm nhận WEB trong ứng dụng "
        "desktop Hakinet Kids. Dữ liệu mục tiêu là URL của tab đang hoạt động cùng "
        "metadata cần để đối chiếu tab; app ngoài có thể tách host để nhận diện tên miền. "
        "Phân tích đọc thêm agent-svc và agent-ui trong HakinetKid Window để xác định "
        "ranh giới phía nhận. Đề tài không tuyên bố trích xuất toàn bộ các chức năng "
        "quản lý thiết bị, chính sách, đồng bộ, cài đặt hay giao diện sản phẩm.",
    ),
    p(
        "Đây là báo cáo đồ án học phần ở giai đoạn phân tích và đề xuất phạm vi, không "
        "phải báo cáo đồ án tốt nghiệp hoàn chỉnh. Hình thức được điều chỉnh theo các "
        "yếu tố phù hợp của mẫu SoICT định hướng ứng dụng "
        "(khổ A4, Times New Roman, lề và phân cấp đề mục); cấu trúc và độ dài tuân theo "
        "phạm vi đề bài. Thông số hình thức lấy từ trang hướng dẫn và mẫu ứng dụng "
        "[1], [2]; tài liệu [3] là hướng dẫn trình bày bảo vệ.",
    ),
    heading("1.6. Phương pháp thực hiện", 1),
    p(
        "Thực hiện đối chiếu tập tin Git được theo dõi trong hai bản sao; so sánh SHA-256 "
        "theo từng đường dẫn; đọc manifest, service worker, Native Messaging Host, "
        "NamedPipeWrapper và các nhánh IPC liên quan của ứng dụng cha; sau đó tổng hợp "
        "thành yêu cầu và tiêu chí kiểm chứng. Đây là kiểm tra tĩnh trên mã nguồn tại "
        "ngày 02/10/2026, chưa chạy tình huống trên Chrome hoặc Edge.",
    ),
    PageBreak(),
])

# Chương 2
story.extend([
    heading("2. KHẢO SÁT VÀ PHÂN TÍCH YÊU CẦU", 0),
    heading("2.1. Các bài toán thực tế cần giải quyết", 1),
    p(
        "Các tình huống sau là bài toán sử dụng cần giải quyết, không phải báo cáo sự cố "
        "đã quan sát trên thiết bị. Khi người dùng chuyển tab, app ngoài phải nhận URL "
        "của tab mới đang hoạt động thay vì URL tab cũ. Khi người dùng điều hướng hoặc "
        "một ứng dụng web đổi route bằng history API, extension cần chuyển URL mới nhất. "
        "Khi cửa sổ trình duyệt đổi focus, thông tin phải khớp cửa sổ và tab đang được "
        "dùng. Nếu Native Messaging Host hoặc agent-svc không sẵn sàng, hệ thống cần "
        "báo lỗi/khôi phục và không âm thầm coi URL là đã nhận. Nếu app desktop phân loại "
        "website là bị chặn, agent-ui có thể điều hướng cửa sổ tới trang thông báo cục bộ.",
    ),
    heading("2.2. Ứng dụng tương tự", 1),
    p(
        "Các sản phẩm dưới đây cho thấy lọc web cho trẻ em thường phụ thuộc tài khoản, "
        "trình duyệt và nền tảng cụ thể. Đây là đối chiếu phạm vi tính năng theo tài liệu "
        "nhà cung cấp, không phải so sánh hiệu năng hoặc thử nghiệm trực tiếp.",
    ),
    p("Bảng 2.1. Một số giải pháp có tài liệu công khai", "Caption"),
    make_table([
        ["Sản phẩm", "Điểm tương đồng", "Giới hạn cần lưu ý khi so sánh"],
        ["Google Family Link", "Có thể quản lý bộ lọc và website cho tài khoản trẻ trong Chrome. [4]",
         "Tài liệu nêu điều kiện tài khoản được giám sát và khác biệt theo thiết bị; không đại diện cho tích hợp native host trên Windows."],
        ["Microsoft Family Safety", "Có lọc website và tìm kiếm trong Microsoft Edge khi đăng nhập tài khoản Microsoft. [5]",
         "Tài liệu giới hạn trải nghiệm lọc cho Edge; trình duyệt không hỗ trợ có thể bị chặn thay vì được lọc tương đương."],
        ["Bark", "Tài liệu mô tả lọc web và khả năng chặn hoặc cho phép website/cụm chủ đề. [6]",
         "Cấu hình và khả năng phụ thuộc gói, extension và thiết bị; không dùng tài liệu tiếp thị để suy ra mức bảo vệ giống nhau."],
    ], [2.6 * cm, 6.0 * cm, 6.4 * cm]),
    Spacer(1, 5),
    p(
        "Hakinet Kids có điểm khác biệt kiến trúc đáng xem xét: extension chỉ báo URL; "
        "phân loại và quyết định chính sách nằm ở ứng dụng desktop cục bộ. Thiết kế này "
        "cần làm rõ trạng thái khi extension, native host, service hoặc giao diện dừng.",
    ),
    heading("2.3. Tác nhân", 1),
    p("Bảng 2.2. Tác nhân của hệ thống ở mức tổng thể", "Caption"),
    make_table([
        ["Tác nhân", "Vai trò", "Tương tác chính"],
        ["Phụ huynh / quản trị viên", "Người cấu hình thiết bị được quản lý.", "Thiết lập chính sách web và xem thông tin sử dụng theo quyền được cấp."],
        ["Trẻ em / người dùng thiết bị", "Người duyệt web trong phiên Windows.", "Mở trang, đổi tab, điều hướng và nhận phản hồi khi trang bị chặn."],
        ["Trình duyệt Chromium", "Môi trường chạy extension.", "Phát sự kiện tab/điều hướng và cấp URL qua Tabs/WebNavigation API."],
        ["Ứng dụng ngoài trình duyệt (Hakinet Kids desktop)", "Tiến trình desktop nhận URL từ bridge cục bộ.", "Ghép URL với tab được báo, lấy host để nhận diện website; xử lý chính sách ở bước sau."],
    ], [3.1 * cm, 5.2 * cm, 6.7 * cm]),
    heading("2.4. Yêu cầu chức năng", 1),
    p(
        "Yêu cầu hệ thống dưới đây được suy ra từ kiến trúc mã nguồn và mục tiêu tích "
        "hợp. Trạng thái trong bảng phân biệt phần đã thấy trong mã extension, phần thuộc "
        "ứng dụng cha và phần mới chỉ là yêu cầu cần xác nhận.",
    ),
    p("Bảng 2.3. Yêu cầu chức năng và chứng cứ mã nguồn", "Caption"),
    make_table([
        ["Mã", "Yêu cầu chức năng", "Trạng thái chứng cứ"],
        ["FR01", "Lấy đúng URL của tab đang hoạt động và cập nhật khi đổi tab, focus cửa sổ, điều hướng hoặc ứng dụng web đổi route.", "Có listener trong service_worker.js; chưa chạy."],
        ["FR02", "Bỏ qua URL nội bộ như chrome://, edge://, about:, file://, chrome-extension:// và devtools://.", "Có bộ lọc scheme trong extension; chưa kiểm thử mọi trường hợp."],
        ["FR03", "Chuyển URL hiện tại cùng tabId, windowId và timestamp qua extension tới Native Messaging Host; title chỉ là metadata hỗ trợ.", "Có payload activeTab trong mã nguồn."],
        ["FR04", "Chuyển tiếp URL qua thông điệp IPC mã WEB tới ứng dụng desktop agent-svc để app ngoài nhận diện website.", "Có trong Native Host; chưa xác minh cài đặt pipe."],
        ["FR05", "Chuẩn hóa host tên miền và gọi bộ phân loại web theo chính sách hiện hành.", "Đọc thấy trong HakinetKid Window; ngoài phần trích xuất."],
        ["FR06", "Khi bị chặn, gửi lệnh điều hướng tới agent-ui và hiển thị trang thông báo cục bộ.", "Đọc thấy nhánh FORCE_BLOCK_NAVIGATE; chưa E2E."],
        ["FR07", "Hiển thị cho quản trị viên lịch sử/trạng thái truy cập theo chính sách quyền riêng tư.", "Yêu cầu tổng thể; cần rà soát giao diện và dữ liệu lưu."],
        ["FR08", "Khi host hoặc dịch vụ lỗi, thể hiện trạng thái gửi thất bại và cho phép khôi phục.", "Yêu cầu đề xuất; chưa chứng minh cơ chế retry."],
        ["FR09", "Nếu cần phân biệt nhiều browser/window/tab, giữ tabId, windowId, browser và thời điểm qua Native Host tới app ngoài.", "Chưa có: IPC hiện chỉ gửi URL và correlationId."],
    ], [1.3 * cm, 9.2 * cm, 4.5 * cm]),
    heading("2.5. Yêu cầu phi chức năng", 1),
    p("Bảng 2.4. Yêu cầu phi chức năng cần được đưa vào thiết kế và nghiệm thu", "Caption"),
    make_table([
        ["Mã", "Yêu cầu", "Cách xác nhận"],
        ["NFR01", "Độ chính xác: URL app nhận phải thuộc tab đang hoạt động tại thời điểm gửi; không dùng title thay URL để xác định website.", "Đổi tab, điều hướng, focus nhiều cửa sổ và SPA; so URL nguồn với URL app nhận."],
        ["NFR02", "Thu thập tối thiểu dữ liệu cần để nhận diện website; công khai rõ URL nào được truyền, lưu và hiển thị.", "Kiểm tra payload, log, lưu trữ, quyền truy cập và chính sách công bố."],
        ["NFR03", "Không đọc nội dung trang, biểu mẫu, phím bấm hoặc tệp nếu không có yêu cầu riêng được phê duyệt.", "Rà soát manifest, content scripts, mã nguồn và kiểm tra lưu lượng."],
        ["NFR04", "Phục hồi an toàn khi host/pipe/service mất kết nối; không đánh dấu URL là đã nhận nếu chưa có xác nhận.", "Mô phỏng ngắt kết nối, khởi động lại và quan sát retry/dedup."],
        ["NFR05", "Duy trì độ trễ phù hợp từ sự kiện tab tới lúc ứng dụng ngoài nhận URL; ngưỡng cần chủ dự án chốt.", "Đo phân vị độ trễ trên thiết bị chuẩn."],
        ["NFR06", "Chỉ cấp quyền Chromium cần cho việc nhận diện URL tab và kết nối host.", "Rà soát permission tabs, webNavigation, nativeMessaging cùng lý do sử dụng."],
        ["NFR07", "Lỗi kết nối phải có log chẩn đoán nhưng không làm lộ URL nhạy cảm ngoài mức cần thiết.", "Kiểm tra log với URL chứa tham số nhạy cảm giả lập."],
        ["NFR08", "Tương thích phiên bản Chrome/Edge và cấu hình đăng ký host được hỗ trợ.", "Kiểm tra ma trận phiên bản, ID extension, allowed_origins và cài đặt."],
    ], [1.4 * cm, 8.0 * cm, 5.6 * cm]),
    heading("2.6. Sơ đồ Use Case tổng thể", 1),
    p(
        "Hình 2.1 mô tả ranh giới toàn sản phẩm. Hai ca sử dụng có nét đậm là phần "
        "được thể hiện trực tiếp trong extension/Native Messaging Host; phần cấu hình, "
        "phân loại, lưu lịch sử và điều hướng khi chặn thuộc tích hợp ứng dụng cha hoặc "
        "yêu cầu tổng thể. Mũi tên nét đứt minh họa quan hệ luồng dữ liệu, không phải "
        "khẳng định mọi bước đã chạy thành công.",
    ),
    make_use_case_diagram(),
    p("Hình 2.1. Sơ đồ Use Case tổng thể và ranh giới chứng cứ", "Caption"),
    p(
        "Đây là phiên bản sơ bộ của Use Case tổng thể; có thể cập nhật trong các báo "
        "cáo tiếp theo khi tác nhân, phạm vi chính sách và luồng xử lý lỗi được xác nhận.",
        "BodyNoIndent",
    ),
])

# Chương 3
story.extend([
    heading("3. PHƯƠNG ÁN TÍCH HỢP VÀ ĐỐI CHIẾU NGUỒN", 0),
    heading("3.1. Cầu nối từ Browser API tới ứng dụng ngoài", 1),
    p(
        "Đường truyền gồm năm chặng: API Tabs/WebNavigation cung cấp trạng thái tab; "
        "service worker của extension nhận sự kiện và URL; Native Messaging mở kênh tới "
        "host đã đăng ký; host gửi thông điệp WEB qua named pipe; agent-svc của Hakinet "
        "Kids nhận URL để xác định host website. Đây là cầu nối từ browser API sang ứng "
        "dụng chạy ngoài trình duyệt, không phải kết nối trực tiếp browser tới dịch vụ "
        "Internet. [7]-[9]",
    ),
    make_dataflow_diagram(),
    p("Hình 3.1. Luồng URL từ API trình duyệt qua extension tới ứng dụng Hakinet Kids", "Caption"),
    p(
        "Extension gửi URL, title, tabId, windowId, browser và timestamp tới Native "
        "Messaging Host. NativeRequest khai báo title, tabId, windowId và browser nhưng "
        "không có trường timestamp. Quan trọng hơn, ForwardAsync chỉ chuyển clientMessage "
        "bằng URL và correlationId qua IPC WEB; các metadata nhận diện tab không được "
        "chuyển tiếp. Vì vậy ứng dụng desktop hiện nhận URL để xác định website, nhưng "
        "không nhận được browser/window/tab cụ thể. Nếu yêu cầu cần phân biệt chính xác "
        "nhiều tab hoặc cửa sổ đồng thời, phải mở rộng schema IPC và xác minh runtime.",
        "BodyNoIndent",
    ),
    p(
        "manifest.json khai báo Manifest V3, service_worker.js làm background worker, "
        "và ba quyền tabs, webNavigation, nativeMessaging. Manifest không khai báo "
        "content_scripts hoặc host_permissions. Theo tài liệu Chromium, Tabs API cho phép "
        "làm việc với tab; WebNavigation cung cấp sự kiện điều hướng; Native Messaging "
        "mở kênh giao tiếp giữa extension và chương trình host đã đăng ký. [7]-[9]",
    ),
    p(
        "Service worker lắng nghe tabs.onActivated, tabs.onUpdated, tabs.onReplaced, "
        "tabs.onRemoved, windows.onFocusChanged, webNavigation.onCommitted và "
        "webNavigation.onHistoryStateUpdated cho frame chính. Payload gồm type, URL, "
        "title, tabId, windowId, browser và timestamp. README xác định title là metadata "
        "hỗ trợ còn URL được dùng làm nguồn phân loại.",
    ),
    p(
        "Native Messaging Host chỉ chấp nhận type activeTab và URL không rỗng. Nó đóng "
        "gói URL thành IPC_CODE_REQUEST.WEB, đặt correlationId, kết nối named pipe với "
        "timeout 3 giây và chờ phản hồi tối đa 5 giây. Khung Native Messaging dùng độ "
        "dài 32-bit little-endian; mã giới hạn một thông điệp ở 1 MiB. Host chuyển "
        "serverCode thành trường Blocked trong phản hồi extension.",
    ),
    heading("3.2. Xác nhận trích xuất từ HakinetKid Window", 1),
    p(
        "Phép đối chiếu dùng các đường dẫn Git được theo dõi và SHA-256 của từng tệp "
        "tại hai thư mục làm việc. Đối với mọi đường dẫn trong phạm vi module/"
        "hakiextendsion và NamedPipeWrapper, báo cáo xác nhận cả đường dẫn lẫn nội dung "
        "đều khớp với HakinetKid Window. [10], [11]",
    ),
    p("Bảng 3.1. Kết quả đối chiếu SHA-256 tại ngày 02/10/2026", "Caption"),
    make_table([
        ["Phạm vi", "Tệp trong bản này", "Khớp SHA-256", "Kết luận"],
        ["module/hakiextendsion/", "15", "15/15", "Đầy đủ trong tập tệp Git được theo dõi."],
        ["NamedPipeWrapper/", "16", "16/16", "Đầy đủ trong tập tệp Git được theo dõi."],
        ["Hai thư mục trên", "31", "31/31", "Trùng từng byte với các đường dẫn tương ứng ở bản cha."],
        ["Toàn bản trích xuất", "35", "33/35", "README.md và .gitignore khác; hai tệp này là nội dung mô tả/cấu hình repo."],
        ["HakinetKid Window", "426", "35 đường dẫn tồn tại", "Ứng dụng cha lớn hơn; không được xem là đã trích xuất toàn bộ sản phẩm."],
    ], [3.8 * cm, 2.1 * cm, 2.6 * cm, 6.5 * cm]),
    Spacer(1, 5),
    p(
        "Kết luận chính xác: nếu “phần cần lấy” là extension, Native Messaging Host "
        "và NamedPipeWrapper theo hai thư mục trên, kết quả là chính xác và đầy đủ đối "
        "với tệp Git được theo dõi tại thời điểm kiểm tra. Nếu “đầy đủ” nghĩa là toàn "
        "bộ Hakinet Kids hoặc mọi phụ thuộc để chạy độc lập, câu trả lời là không. "
        "Bản trích xuất có 35 tệp so với 426 tệp theo dõi ở ứng dụng cha; README cũng "
        "nêu rõ ứng dụng desktop và Native Messaging Host được cài trên Windows là "
        "điều kiện bắt buộc. Kết quả hash không thay thế kiểm tra build, cài đặt hay "
        "chạy tích hợp.",
    ),
    heading("3.3. Nhận URL và xử lý phía ứng dụng desktop", 1),
    p(
        "Trong agent-svc/app/IpcServer.cs, nhánh WEB đọc URL, lấy host, chuyển tên miền "
        "IDN sang ASCII khi cần, loại tiền tố www. rồi gọi AppControl.Instance.classifyWeb. "
        "Kết quả được trả bằng serverCode. Khi bị chặn, service còn phát lệnh "
        "FORCE_BLOCK_NAVIGATE kèm URL trang chặn cục bộ tới giao diện tương tác. "
        "agent-ui/app/IpcClient.cs nhận mã lệnh và xếp hàng điều hướng qua "
        "BrowserForceNavigator.NavigateToBlockPage. [11]",
    ),
    p(
        "Điểm ranh giới quan trọng: dù Native Host tạo phản hồi Blocked, service worker "
        "không đăng ký port.onMessage để đọc phản hồi đó. Mã nguồn phía service ghi rõ "
        "extension/native host chỉ báo URL; giao diện sở hữu phiên trình duyệt desktop "
        "và nhận lệnh điều hướng riêng. Vì vậy không nên mô tả extension như một bộ "
        "chặn độc lập. Kết luận này dựa trên tĩnh mã nguồn, chưa xác nhận hành vi runtime.",
    ),
    heading("3.4. Rủi ro và điểm cần hoàn thiện", 1),
    p(
        "Thứ nhất, service worker lưu URL vào lastSentUrlByTab trước khi đảm bảo kết nối "
        "Native Messaging và trước khi postMessage. Nếu kết nối hoặc gửi lỗi, cùng URL "
        "có thể bị bỏ qua ở lần phát hiện tiếp theo cho tới khi trạng thái tab đổi. Đây "
        "là rủi ro suy ra từ thứ tự mã lệnh, chưa phải lỗi đã tái hiện.",
    ),
    p(
        "Thứ hai, payload gửi toàn bộ URL, bao gồm đường dẫn và query string, trong khi "
        "service chỉ cần host để phân loại. Query có thể chứa mã phiên hoặc dữ liệu định "
        "danh. Trong IpcServer.cs, sau các nhánh riêng DEVICE_PAIR và CAPTURE_SCREENSHOT, "
        "nhánh ghi log chung gọi Trace.WriteLine với clientMessage cho các mã khác "
        "GET_TIME_REMAINING; WEB thuộc nhóm này. Điều đó chứng minh có đường mã phát "
        "Trace.WriteLine, còn việc ghi ra đâu và có bật hay không phụ thuộc listener; "
        "chưa chứng minh URL đang được lưu trên thiết bị. Cần kiểm tra cấu hình listener, "
        "chuẩn hóa/giảm dữ liệu ở extension hoặc host, thời hạn lưu, quyền xem và thông "
        "báo cho người dùng.",
    ),
    p(
        "Thứ ba, phản hồi Blocked hiện không được worker sử dụng. Việc chặn phụ thuộc "
        "agent-svc đang chạy và agent-ui có thể tiếp cận cửa sổ tương tác. Cần kiểm tra "
        "trình duyệt đóng/mở lại, nhiều hồ sơ, nhiều cửa sổ, mất pipe, lỗi host, tab "
        "được thay thế và trạng thái người dùng đang nhập thanh địa chỉ.",
    ),
    p(
        "Thứ tư, README mô tả extension không đọc nội dung trang, mật khẩu, biểu mẫu, "
        "phím bấm hoặc tệp; kiểm tra tĩnh xác nhận không thấy content_scripts trong "
        "manifest. Đây không phải kiểm toán bảo mật đầy đủ của toàn ứng dụng hoặc bằng "
        "chứng runtime rằng mọi thành phần chỉ thu thập các dữ liệu này.",
    ),
    heading("3.5. Ma trận kiểm chứng đề xuất", 1),
    p("Bảng 3.2. Các kiểm chứng cần thực hiện trước nghiệm thu tích hợp", "Caption"),
    make_table([
        ["Mã", "Kịch bản", "Bằng chứng cần lưu"],
        ["AT01", "Mở trang HTTP/HTTPS, đổi tab và đổi tiêu điểm cửa sổ.", "Log correlationId và URL đã giảm dữ liệu nhạy cảm; so sánh với tab thực."],
        ["AT02", "Điều hướng SPA bằng history API và chuyển hướng bình thường.", "Ghi nhận đúng URL cuối, không trùng vô hạn."],
        ["AT03", "Mở URL nội bộ chrome://, edge://, about:, file: và trang extension.", "Không gửi URL thuộc danh sách bị lọc."],
        ["AT04", "Dừng Native Host hoặc agent-svc rồi khởi động lại.", "Lỗi được quan sát; URL không bị mất âm thầm; retry có giới hạn."],
        ["AT05", "Tên miền cho phép và tên miền bị chặn.", "Phản hồi WEB, sự kiện FORCE_BLOCK_NAVIGATE và kết quả điều hướng UI."],
        ["AT06", "URL có query chứa chuỗi giả lập nhạy cảm.", "Xác nhận tối thiểu hóa, che log và chính sách lưu trữ."],
        ["AT07", "Chrome và Edge trên phiên bản Windows được hỗ trợ.", "Phiên bản, ID extension, đăng ký host và kết quả lặp lại."],
    ], [1.3 * cm, 6.3 * cm, 7.4 * cm]),
    Spacer(1, 4),
    p(
        "Các mục trên là kế hoạch nghiệm thu đề xuất, chưa chạy trong phạm vi báo cáo. "
        "Trước khi chạy, cần thống nhất thiết bị chuẩn, cách lấy log đã che URL nhạy cảm "
        "và tiêu chí độ trễ định lượng.",
        "BodyNoIndent",
    ),
    PageBreak(),
])

# Chương 4
story.extend([
    heading("4. KẾT LUẬN VÀ HƯỚNG HOÀN THIỆN", 0),
    p(
        "Mục đích của đề tài là tạo cầu nối để ứng dụng Hakinet Kids chạy ngoài trình "
        "duyệt nhận URL của tab Chromium đang hoạt động và từ URL xác định website được "
        "sử dụng. Đường đi mã nguồn gồm Browser API, extension, Native Messaging Host, "
        "named pipe và agent-svc. Ở trạng thái hiện tại, app nhận URL nhưng chưa nhận "
        "tabId/windowId/browser; cần mở rộng IPC nếu sản phẩm phải xác định chính xác "
        "ngữ cảnh tab/cửa sổ khi nhiều phiên cùng chạy. Không cần đọc nội dung trang.",
    ),
    p(
        "Đối chiếu đường dẫn và SHA-256 cho thấy extension Hakinet Kids, Native Messaging "
        "Host và NamedPipeWrapper đã được sao chép chính xác, đầy đủ trong 31/31 tệp Git "
        "thuộc phạm vi hai thư mục này. Trong toàn bộ 35 tệp của bản trích xuất, 33 tệp "
        "trùng với ứng dụng cha; README.md và .gitignore là hai khác biệt có chủ đích. "
        "Ứng dụng cha có 426 tệp được theo dõi; bản hiện tại không phải bản trích xuất "
        "toàn bộ Hakinet Kids.",
    ),
    p(
        "Mã nguồn xác nhận kiến trúc tĩnh; chưa có bằng chứng chạy end-to-end. Giai đoạn "
        "tiếp theo cần so khớp URL ứng dụng nhận với tab đang hoạt động qua các tình huống "
        "đổi tab, điều hướng, SPA, nhiều cửa sổ và mất kết nối; đo độ trễ; kiểm tra log "
        "và giảm dữ liệu nhạy cảm trong query. Thông tin sinh viên, mã số, học phần và "
        "giảng viên cần được điền trước khi nộp.",
    ),
    PageBreak(),
    heading("TÀI LIỆU THAM KHẢO", 0),
])

references = [
    ("Trường Công nghệ Thông tin và Truyền thông, Đại học Bách khoa Hà Nội. “Template và quy cách đóng quyển đồ án tốt nghiệp.” Truy cập 02/10/2026.",
     "https://soict.hust.edu.vn/trang-chu/template-va-quy-cach-dong-quyen-do-an-tot-nghiep", "Trang SoICT"),
    ("SOICT. “Đồ án tốt nghiệp - Template định hướng ứng dụng, tiếng Việt.” Dự án mẫu chính thức trên Overleaf; truy cập 02/10/2026.",
     "https://www.overleaf.com/read/vwyvykhjhzmx", "Mẫu Overleaf"),
    ("T. V. Chiến, SoICT. “Hướng dẫn trình bày đồ án, bảo vệ tốt nghiệp.” Tài liệu hướng dẫn chính thức.",
     "https://soict.hust.edu.vn/wp-content/uploads/Huong-dan-trinh-bay-do-an-Bao-ve-tot-nghiep-TS.-Trinh-Van-Chien-1.pdf", "Tài liệu SoICT"),
    ("Google. “Chrome & your child’s Google Account.” Google Families Help; truy cập 02/10/2026.",
     "https://support.google.com/families/answer/7087030?hl=en-2", "Google Families Help"),
    ("Microsoft. “Filter websites and searches using Microsoft Family Safety.” Microsoft Support; truy cập 02/10/2026.",
     "https://support.microsoft.com/en-us/family-safety/filter-websites-and-searches-using-microsoft-family-safety", "Microsoft Support"),
    ("Bark. “FAQs: Web Filtering.” Bark Support; truy cập 02/10/2026.",
     "https://support.bark.us/en/articles/13461530-faqs-web-filtering", "Bark Support"),
    ("Google Chrome for Developers. “chrome.tabs API.” Tài liệu chính thức; truy cập 02/10/2026.",
     "https://developer.chrome.com/docs/extensions/reference/api/tabs?hl=en", "Chrome tabs API"),
    ("Google Chrome for Developers. “chrome.webNavigation API.” Tài liệu chính thức; truy cập 02/10/2026.",
     "https://developer.chrome.com/docs/extensions/reference/api/webNavigation", "Chrome webNavigation API"),
    ("Google Chrome for Developers. “Native messaging.” Tài liệu chính thức; truy cập 02/10/2026.",
     "https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging", "Chrome Native Messaging"),
]
for idx, (description, url, label) in enumerate(references, 1):
    story.append(rich(
        f'<b>[{idx}]</b> {escape(description)} '
        f'<link href="{escape(url, quote=True)}"><u>{escape(label)}</u></link>.',
        "Reference",
    ))
story.append(Spacer(1, 6))
story.append(rich(
    "<b>[10]</b> Hakinet Kids - Active Tab Monitor, các tệp đã đối chiếu: "
    "module/hakiextendsion/manifest.json, service_worker.js, native-host/Program.cs, "
    "README.md và NamedPipeWrapper/. Mã nguồn trong workspace "
    "C:/Dev/Hakinet_Extendsion, SHA-256 theo Git tree; kiểm tra ngày 02/10/2026.",
    "Reference",
))
story.append(rich(
    "<b>[11]</b> HakinetKid Window, các tệp agent-svc/app/IpcServer.cs và "
    "agent-ui/app/IpcClient.cs dùng để xác minh phía nhận WEB và FORCE_BLOCK_NAVIGATE. "
    "Mã nguồn local C:/Dev/HakinetKid_Window; kiểm tra ngày 02/10/2026.",
    "Reference",
))


OUT.parent.mkdir(parents=True, exist_ok=True)
doc = ReportDoc(str(OUT))
doc.multiBuild(story)
print("Wrote report PDF")
print("Page size: A4")
print("Title: Báo cáo đồ án - Cầu nối Browser API và Hakinet Kids")
