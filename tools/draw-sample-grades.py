"""Draw the 3 FICTIONAL student-portal screenshots used by the "Try a sample" button.

    python tools/draw-sample-grades.py            # writes assets/samples/<key>.png for all 3
    python tools/draw-sample-grades.py nursing    # just one

Why Pillow and not a headless browser: the dev machine has no Node/Chrome automation.
Each PNG has an .html source next to it with the same layout and numbers. If you change
a number, change it in the .html, here, and in data/samples/<key>-read.json + -wrap.json,
then run tools/check-samples.py.
All universities, students and IDs are invented. Windows fonts from C:\\Windows\\Fonts.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "samples"
FONTS = Path(r"C:\Windows\Fonts")
S = 2  # supersample, then downscale for crisp text


class Canvas:
    """Tiny drawing helper that works in 1x coordinates and draws at S x."""

    def __init__(self, w, h, bg):
        self.w, self.h = w, h
        self.img = Image.new("RGB", (w * S, h * S), bg)
        self.d = ImageDraw.Draw(self.img)

    def font(self, name, size):
        return ImageFont.truetype(str(FONTS / name), size * S)

    def rect(self, x0, y0, x1, y1, **k):
        self.d.rectangle([x0 * S, y0 * S, x1 * S, y1 * S], **k)

    def rrect(self, x0, y0, x1, y1, r, **k):
        if "width" in k:
            k["width"] *= S
        self.d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], r * S, **k)

    def circle(self, cx, cy, r, **k):
        self.d.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S], **k)

    def text(self, x, y, t, font, fill, anchor="la"):
        self.d.text((x * S, y * S), t, font=font, fill=fill, anchor=anchor)

    def tw(self, t, font):
        return self.d.textlength(t, font=font) / S

    def save(self, path):
        out = self.img.resize((self.w, self.h), Image.LANCZOS)
        out.save(path, optimize=True)
        print("ok", path.name, out.size)


# ---------------------------------------------------------------------------
# 1. software — "Northbridge University": navy top bar, Segoe UI, percent + letter
# ---------------------------------------------------------------------------
def draw_software(path):
    W, H = 1080, 704
    c = Canvas(W, H, "#eef1f5")
    reg = lambda s: c.font("segoeui.ttf", s)
    semi = lambda s: c.font("seguisb.ttf", s) if (FONTS / "seguisb.ttf").exists() else c.font("segoeuib.ttf", s)
    bold = lambda s: c.font("segoeuib.ttf", s)
    NAVY, INK, MUTED, LINE, LINE2 = "#1d3557", "#1f2933", "#616e7c", "#d9dee5", "#edf0f3"

    c.rect(0, 0, W, 64, fill=NAVY)
    c.rrect(32, 14, 68, 50, 6, fill="#f1c453"); c.text(50, 32, "N", bold(20), NAVY, "mm")
    c.text(82, 14, "Northbridge University", semi(19), "white")
    c.text(82, 39, "Student Portal", reg(12), "#c5cfdc")
    c.text(W - 32, 32, "Alex Example  ·  ID NB-00-000000", reg(14), "#e3e8ef", "rm")
    c.rect(0, 64, W, 112, fill="white"); c.rect(0, 111, W, 112, fill=LINE)
    x = 32
    for n in ["Dashboard", "Registration", "Grades", "Attendance", "Finances", "Messages"]:
        f = semi(14) if n == "Grades" else reg(14)
        c.text(x, 88, n, f, NAVY if n == "Grades" else "#52606d", "lm")
        w = c.tw(n, f)
        if n == "Grades":
            c.rect(x, 108, x + w, 111, fill=NAVY)
        x += w + 30
    c.text(32, 132, "Final Grades — Fall 2026", semi(24), INK)
    c.text(32, 170, "B.Sc. Software Engineering · Year 1 · Grades shown in percent (letter in brackets)", reg(14), MUTED)

    top, rowh, headh = 204, 50, 40
    rows = [("SE 101", "Programming Fundamentals", 4, 60, 2, 94, "A"),
            ("MATH 151", "Calculus I", 4, 56, 3, 88, "B+"),
            ("MATH 170", "Discrete Mathematics", 3, 42, 0, 91, "A-"),
            ("SE 110", "Introduction to Software Engineering", 3, 42, 0, 96, "A"),
            ("CS 120", "Computer Organization", 3, 45, 1, 85, "B"),
            ("ENG 105", "Academic Writing", 2, 28, 1, 82, "B-")]
    bot = top + headh + rowh * len(rows)
    c.rrect(32, top, W - 32, bot, 8, fill="white", outline=LINE, width=1)
    c.rrect(32, top, W - 32, top + 16, 8, fill="#f5f7fa", outline=LINE, width=1)
    c.rect(33, top + 8, W - 33, top + headh, fill="#f5f7fa"); c.rect(33, top + headh, W - 33, top + headh + 1, fill=LINE)
    cols = [("CODE", 48, "l"), ("COURSE", 150, "l"), ("CREDITS", 590, "r"), ("CONTACT HRS", 710, "r"),
            ("ABSENCES (HRS)", 850, "r"), ("GRADE %", 950, "r"), ("LETTER", 1030, "r")]
    for name, cx, al in cols:
        c.text(cx, top + headh / 2, name, semi(11), MUTED, "lm" if al == "l" else "rm")
    for i, r in enumerate(rows):
        y = top + headh + i * rowh; cy = y + rowh / 2
        if i:
            c.rect(33, y, W - 33, y + 1, fill=LINE2)
        c.text(48, cy, r[0], reg(15), MUTED, "lm"); c.text(150, cy, r[1], reg(15), INK, "lm")
        c.text(590, cy, str(r[2]), reg(15), INK, "rm"); c.text(710, cy, str(r[3]), reg(15), INK, "rm")
        c.text(850, cy, str(r[4]), reg(15), INK, "rm"); c.text(950, cy, str(r[5]), semi(15), INK, "rm")
        c.rrect(984, cy - 12, 1030, cy + 12, 12, fill="#e3ecf7"); c.text(1007, cy, r[6], semi(13), NAVY, "mm")
    by = bot + 20; bw = (W - 64 - 3 * 16) / 4
    for i, (lab, val) in enumerate([("CREDITS EARNED", "19"), ("TERM GPA", "3.51"),
                                    ("TOTAL ABSENCES", "7 hrs"), ("ACADEMIC STANDING", "Good")]):
        x0 = 32 + i * (bw + 16)
        c.rrect(x0, by, x0 + bw, by + 78, 8, fill="white", outline=LINE, width=1)
        c.text(x0 + 18, by + 16, lab, reg(12), MUTED); c.text(x0 + 18, by + 36, val, semi(22), NAVY)
    c.text(32, by + 100, "Fictional sample for Semester Wrapped. Not a real institution or student.", reg(12), "#9aa5b1")
    c.save(path)


# ---------------------------------------------------------------------------
# 2. philosophy — "Ashgrove College": burgundy + cream, serif, left sidebar, letter grades, ECTS only
# ---------------------------------------------------------------------------
def draw_philosophy(path):
    W, H = 1080, 720
    c = Canvas(W, H, "#f7f2e8")
    serif = lambda s: c.font("georgia.ttf", s)
    serifb = lambda s: c.font("georgiab.ttf", s)
    serifi = lambda s: c.font("georgiai.ttf", s)
    sans = lambda s: c.font("verdana.ttf", s)
    sansb = lambda s: c.font("verdanab.ttf", s)
    WINE, INK, MUTED, LINE, GOLD = "#6b1d2a", "#2b2320", "#7a6e66", "#e2d8c6", "#c9a45c"

    # left sidebar
    SB = 230
    c.rect(0, 0, SB, H, fill=WINE)
    c.circle(SB / 2, 70, 34, fill="#f7f2e8"); c.circle(SB / 2, 70, 29, outline=GOLD, width=2 * S)
    c.text(SB / 2, 71, "AC", serifb(22), WINE, "mm")
    c.text(SB / 2, 124, "Ashgrove College", serifb(17), "#fbf6ee", "mm")
    c.text(SB / 2, 146, "of Arts & Humanities", serifi(13), "#e8cfc8", "mm")
    c.rect(28, 172, SB - 28, 173, fill="#8e3a47")
    items = ["My Overview", "Course Enrolment", "Transcript", "Timetable", "Library Account", "Student Mail"]
    for i, n in enumerate(items):
        y = 205 + i * 44
        if n == "Transcript":
            c.rect(0, y - 18, SB, y + 18, fill="#8a2d3c"); c.rect(0, y - 18, 5, y + 18, fill=GOLD)
        c.text(32, y, n, sansb(13) if n == "Transcript" else sans(13), "#fbf6ee" if n == "Transcript" else "#e8cfc8", "lm")
    c.text(SB / 2, H - 34, "Ashgrove Online · v4.2", sans(10), "#c79aa1", "mm")

    # header strip
    X0 = SB + 40; X1 = W - 40
    c.rect(SB, 0, W, 70, fill="#fffdf8"); c.rect(SB, 70, W, 71, fill=LINE)
    c.text(X0, 35, "Transcript of Results", serif(15), MUTED, "lm")
    c.circle(X1 - 14, 35, 15, fill="#ead9c6"); c.text(X1 - 14, 35, "SP", sansb(10), WINE, "mm")
    c.text(X1 - 40, 35, "Sam Placeholder  ·  Student no. AC-0000-000", sans(12), INK, "rm")

    c.text(X0, 100, "Autumn 2026 — Final Results", serifb(26), WINE)
    c.text(X0, 140, "BA (Hons) Philosophy · Year 2 · Letter grades · Credits in ECTS", sans(13), MUTED)

    top = 178; headh = 42; rowh = 50
    rows = [("PHIL 201", "Ethics", 6, "A", "Passed"),
            ("PHIL 210", "Logic", 6, "C", "Passed"),
            ("PHIL 220", "Ancient Philosophy", 5, "A-", "Passed"),
            ("PHIL 235", "Philosophy of Mind", 5, "B+", "Passed"),
            ("HUM 105", "Academic Writing", 4, "B+", "Passed"),
            ("HIST 240", "Modern History", 4, "B-", "Passed")]
    bot = top + headh + rowh * len(rows)
    c.rect(X0, top, X1, bot, fill="#fffdf8", outline=LINE, width=S)
    c.rect(X0, top, X1, top + headh, fill="#efe5d3")
    c.rect(X0, top + headh - 2, X1, top + headh, fill=GOLD)
    cols = [("Module", X0 + 20, "lm"), ("Title", X0 + 130, "lm"), ("ECTS", X0 + 470, "mm"),
            ("Grade", X0 + 570, "mm"), ("Status", X1 - 30, "rm")]
    for name, cx, an in cols:
        c.text(cx, top + headh / 2, name, serifb(14), WINE, an)
    for i, (code, title, ects, g, st) in enumerate(rows):
        y = top + headh + i * rowh; cy = y + rowh / 2
        if i % 2:
            c.rect(X0 + 1, y, X1 - 1, y + rowh, fill="#faf5ec")
        c.text(X0 + 20, cy, code, sans(12), MUTED, "lm")
        c.text(X0 + 130, cy, title, serif(16), INK, "lm")
        c.text(X0 + 470, cy, str(ects), sans(13), INK, "mm")
        c.text(X0 + 570, cy, g, serifb(19), WINE, "mm")
        c.rrect(X1 - 100, cy - 12, X1 - 24, cy + 12, 4, fill="#e4efe0")
        c.text(X1 - 62, cy, st, sans(11), "#3d6b35", "mm")
    c.rect(X0, bot - 1, X1, bot, fill=LINE)  # rows paint over the card's bottom border; redraw it
    # summary line
    y = bot + 26
    c.text(X0, y, "ECTS earned: 30 / 30", sansb(13), INK)
    c.text(X0 + 230, y, "Term GPA: 3.17", sansb(13), INK)
    c.text(X0 + 410, y, "Standing: Good", sansb(13), INK)
    c.rect(X0, y + 34, X1, y + 35, fill=LINE)
    c.text(X0, y + 50, "Grade key: A 4.0 · A- 3.7 · B+ 3.3 · B 3.0 · B- 2.7 · C+ 2.3 · C 2.0 · D 1.0 · F 0",
           sans(11), MUTED)
    c.text(X0, y + 76, "Fictional sample for Semester Wrapped. Not a real institution or student.", serifi(12), "#a39689")
    c.save(path)


# ---------------------------------------------------------------------------
# 3. nursing — "Lakeshore Institute of Health Sciences": teal app style, cards, 1–10 scale
# ---------------------------------------------------------------------------
def draw_nursing(path):
    W, H = 1080, 740
    c = Canvas(W, H, "#f2f7f7")
    reg = lambda s: c.font("calibri.ttf", s)
    bold = lambda s: c.font("calibrib.ttf", s)
    num = lambda s: c.font("bahnschrift.ttf", s)
    TEAL, DEEP, INK, MUTED, LINE = "#0f8b8d", "#0b5e60", "#1b2b2d", "#5f7476", "#d6e4e4"

    # gradient-ish header
    for i in range(150):
        t = i / 149
        col = tuple(int(a + (b - a) * t) for a, b in zip((11, 94, 96), (20, 150, 150)))
        c.rect(0, i, W, i + 1, fill=col)
    # logo: white cross in a circle
    c.circle(58, 46, 24, fill="white")
    c.rect(53, 32, 63, 60, fill=TEAL); c.rect(44, 41, 72, 51, fill=TEAL)
    c.text(94, 32, "Lakeshore Institute of Health Sciences", bold(22), "white", "lm")
    c.text(94, 58, "myLakeshore · student app", reg(14), "#cdeeee", "lm")
    c.rrect(W - 300, 24, W - 36, 68, 22, fill="#2a9a9b")
    c.circle(W - 276, 46, 15, fill="white"); c.text(W - 276, 46, "JS", bold(13), DEEP, "mm")
    c.text(W - 252, 46, "Jordan Sample · LIHS-000000", reg(15), "white", "lm")
    # tabs
    tabs = ["Home", "Results", "Placements", "Timetable", "Documents"]
    x = 40
    for n in tabs:
        f = bold(16) if n == "Results" else reg(16)
        w = c.tw(n, f)
        if n == "Results":
            c.rrect(x - 14, 92, x + w + 14, 126, 17, fill="white")
            c.text(x, 109, n, f, DEEP, "lm")
        else:
            c.text(x, 109, n, f, "#e3f6f6", "lm")
        x += w + 44

    c.text(40, 176, "Results · Winter Semester 2026/27", bold(26), INK, "lm")
    c.text(40, 204, "Bachelor of Nursing · Semester 3 · Grades on a 1–10 scale (pass from 5.5)", reg(16), MUTED, "lm")

    rows = [("Anatomy & Physiology", 64, 1, "9.2"), ("Pharmacology", 48, 0, "8.8"),
            ("Clinical Practice", 120, 2, "9.4"), ("Microbiology", 48, 0, "9.0"),
            ("Health Psychology", 32, 1, "9.3"), ("Medical English", 30, 0, "8.9")]
    cw, ch, gap = (W - 80 - 2 * 20) / 3, 150, 20
    for i, (name, hrs, ab, g) in enumerate(rows):
        x0 = 40 + (i % 3) * (cw + gap); y0 = 232 + (i // 3) * (ch + gap)
        c.rrect(x0, y0, x0 + cw, y0 + ch, 14, fill="white", outline=LINE, width=1)
        c.rrect(x0, y0, x0 + 6, y0 + ch, 3, fill=TEAL)
        c.text(x0 + 24, y0 + 30, name, bold(19), INK, "lm")
        c.text(x0 + 24, y0 + 58, f"{hrs} hours  ·  absent {ab} h", reg(15), MUTED, "lm")
        c.text(x0 + 24, y0 + 108, g, num(44), DEEP, "lm")
        c.text(x0 + 24 + c.tw(g, num(44)) + 6, y0 + 116, "/ 10", reg(16), MUTED, "lm")
        c.rrect(x0 + cw - 104, y0 + 96, x0 + cw - 20, y0 + 122, 13, fill="#e0f4ef")
        c.text(x0 + cw - 62, y0 + 109, "Passed", bold(14), "#1d7a5c", "mm")

    # summary bar
    y = 232 + 2 * (ch + gap) + 4
    c.rrect(40, y, W - 40, y + 84, 14, fill=DEEP)
    stats = [("Semester average", "9.10"), ("Total hours", "342"), ("Absences", "4 h"), ("ECTS", "30 / 30")]
    sw = (W - 80) / 4
    for i, (lab, val) in enumerate(stats):
        cx = 40 + i * sw + 28
        if i:
            c.rect(40 + i * sw, y + 18, 40 + i * sw + 1, y + 66, fill="#2f8384")
        c.text(cx, y + 26, lab, reg(15), "#bfe6e6", "lm")
        c.text(cx, y + 56, val, num(26), "white", "lm")
    c.text(40, y + 112, "Fictional sample for Semester Wrapped. Not a real institution or student.", reg(14), "#8aa0a2", "lm")
    c.save(path)


DRAW = {"software": draw_software, "philosophy": draw_philosophy, "nursing": draw_nursing}

if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for key in (sys.argv[1:] or DRAW):
        DRAW[key](OUT_DIR / f"{key}.png")
