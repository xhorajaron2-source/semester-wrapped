"""Check the 3 sample WrapResults against CHANGES-v3 §2/§3 (stats, self, persona).

Recomputes everything from data/samples/<key>-read.json (+ the sample's study style)
and asserts that data/samples/<key>-wrap.json matches, plus a few shape/text rules.
Run from anywhere:  python tools/check-samples.py
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = {"software": None, "philosophy": "last-minute", "nursing": "early"}  # key -> studyStyle

FIELDS = {"Mathematics": "📐", "Computer Science": "💻", "Engineering": "⚙️", "Physics": "🔭",
          "Chemistry": "🧪", "Biology": "🧬", "Medicine & Health": "🩺", "Psychology": "🧠",
          "Philosophy": "🏛️", "History": "📜", "Literature & Languages": "📚", "Law": "⚖️",
          "Business & Economics": "📈", "Social Sciences": "🌍", "Education": "🍎",
          "Arts & Design": "🎨", "Music": "🎵", "Sports": "⚽", "Other": "✨"}
STYLES = {"early": ("Early Bird", "🌅"), "night": ("Night Owl", "🦉"),
          "last-minute": ("Procrastinator", "⏰"), "steady": ("Planner", "🗓️")}
# persona.key when a study style is the main persona (§4 example: last-minute -> "procrastinator").
STYLE_KEYS = {"early": "earlybird", "night": "nightowl", "last-minute": "procrastinator", "steady": "planner"}
PERSONAS = {"mastermind": ("Mastermind", "🧠"), "perfectionist": ("Perfectionist", "💎"),
            "nerd": ("Nerd", "🤓"), "specialist": ("Specialist", "🎯"), "comeback": ("Comeback Kid", "🔥"),
            "natural": ("Natural", "🌊"), "explorer": ("Explorer", "🧭"), "allrounder": ("All-Rounder", "⚖️"),
            "grinder": ("Grinder", "💪"), "fighter": ("Fighter", "🥊"), "dreamer": ("Dreamer", "✨")}
# Words that would mean "comparison with other students" (CHANGES-v3 §3).
BANNED = re.compile(r"percentile|top \d+ ?%|other students|everyone else|classmates|rank", re.I)


def r1(x):
    return round(x + 1e-9, 1)


def compute(read, style):
    cs = read["courses"]
    grades = [c["grade"] for c in cs]
    est = any(c["hours"] is None for c in cs)
    hours = sum(c["hours"] if c["hours"] is not None else 32 for c in cs)
    avg = r1(sum(grades) / len(grades))
    att = None if read["absences"] is None else r1((hours - read["absences"]) / hours * 100)
    top = max(cs, key=lambda c: c["grade"]); low = min(cs, key=lambda c: c["grade"])
    stats = {"average": avg, "hours": hours, "hoursEstimated": est, "attendance": att,
             "courseCount": len(cs), "top": {"name": top["name"], "grade": top["grade"]},
             "lowest": {"name": low["name"], "grade": low["grade"]}}
    gap = top["grade"] - low["grade"]
    counts = {}
    for c in cs:
        counts[c["field"]] = counts.get(c["field"], 0) + 1
    fc = sorted(counts.items(), key=lambda kv: -kv[1])  # stable: ties keep first appearance
    self_ = {"gap": gap, "aboveAverage": sum(g > avg for g in grades),
             "consistency": "steady" if gap <= 8 else "balanced" if gap <= 18 else "spiky",
             "fieldsCount": len(counts), "topField": fc[0][0],
             "fieldCounts": [{"field": f, "count": n} for f, n in fc]}
    best, lowest = top["grade"], low["grade"]
    rules = [("mastermind", avg >= 93), ("perfectionist", lowest >= 88 and gap <= 6), ("nerd", avg >= 88),
             ("specialist", best - avg >= 10), ("comeback", gap >= 20 and best >= 85),
             ("natural", att is not None and att < 85 and avg >= 80), ("explorer", len(counts) >= 4),
             ("allrounder", gap <= 10), ("grinder", att is not None and att >= 95),
             ("fighter", avg < 70), ("dreamer", True)]
    gkey = next(k for k, ok in rules if ok)
    gword, gemoji = PERSONAS[gkey]
    if style:
        word, emoji = STYLES[style]
        persona = {"key": STYLE_KEYS[style], "word": word, "emoji": emoji, "badge": {"key": gkey, "word": gword, "emoji": gemoji}}
    else:
        persona = {"key": gkey, "word": gword, "emoji": gemoji, "badge": None}
    persona["title"] = "The " + persona["word"]
    return stats, self_, persona


def main():
    fails = 0
    for key, style in SAMPLES.items():
        read = json.loads((ROOT / f"data/samples/{key}-read.json").read_text(encoding="utf-8"))
        wrap = json.loads((ROOT / f"data/samples/{key}-wrap.json").read_text(encoding="utf-8"))
        stats, self_, persona = compute(read, style)
        problems = []

        def eq(label, got, want):
            if got != want:
                problems.append(f"{label}: got {got!r}, want {want!r}")

        eq("id", wrap.get("id"), f"sample-{key}")
        eq("studyStyle", wrap.get("studyStyle"), style)
        eq("term", wrap.get("term"), read["term"])
        eq("stats", wrap.get("stats"), stats)
        eq("self", wrap.get("self"), self_)
        wp = dict(wrap.get("persona", {}))
        line = wp.pop("line", "")
        if not (isinstance(line, str) and 10 < len(line) < 200):
            problems.append("persona.line missing/too long")
        if style is None and wp.get("key") in STYLE_KEYS.values():
            problems.append("study-style persona without a study style")
        eq("persona", wp, persona)
        eq("course names", [c["name"] for c in wrap["courses"]], [c["name"] for c in read["courses"]])
        for c, rc in zip(wrap["courses"], read["courses"]):
            for f in ("grade", "hours", "field"):
                eq(f"{c['name']}.{f}", c[f], rc[f])
            eq(f"{c['name']}.emoji", c.get("emoji"), FIELDS.get(rc["field"]))
            if not c.get("blurb"):
                problems.append(f"{c['name']}: no blurb")
        names = {c["name"] for c in read["courses"]}
        eq("awards count", len(wrap.get("awards", [])), 3)
        for a in wrap.get("awards", []):
            if a.get("course") not in names or not a.get("emoji") or not a.get("title") or not a.get("line"):
                problems.append(f"bad award {a!r}")
        if not (1 <= len(wrap.get("funFacts", [])) <= 3):
            problems.append("funFacts must be 1..3")
        for k in ("roast", "prediction"):
            if not wrap.get(k):
                problems.append(f"missing {k}")
        mood = wrap.get("mood") or {}
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", mood.get("color", "")) or not mood.get("song"):
            problems.append("bad mood")
        if "compare" in wrap:
            problems.append("old 'compare' field still present")
        if BANNED.search(json.dumps(wrap, ensure_ascii=False)):
            problems.append("comparison wording found: " + BANNED.search(json.dumps(wrap, ensure_ascii=False)).group(0))
        if problems:
            fails += 1
            print(f"FAIL {key}:\n  " + "\n  ".join(problems))
        else:
            print(f"ok   {key}: {persona['title']} {persona['emoji']}"
                  + (f" + badge {persona['badge']['word']}" if persona["badge"] else "")
                  + f" | avg {stats['average']} gap {self_['gap']} ({self_['consistency']})")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    if "--print" in sys.argv:  # helper: print the computed blocks to paste into a wrap file
        for key, style in SAMPLES.items():
            read = json.loads((ROOT / f"data/samples/{key}-read.json").read_text(encoding="utf-8"))
            print(key, json.dumps(compute(read, style), ensure_ascii=False))
    else:
        main()
