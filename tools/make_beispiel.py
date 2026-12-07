#!/usr/bin/env python3
"""Erzeugt beispiel.lernpfad.json (alle Aufgabentypen, Formeln, SVG, PNG, Merke-Box, Checkpoints)."""
import base64, io, json, math, os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'beispiel.lernpfad.json')

# ---------- SVG: linear vs. exponentiell (Werte aus der Tabelle der Lektion)
def X(x): return 60 + x * 80          # x: 0..4 Stunden → 60..380
def Y(y): return 220 - y * 2.25       # y: 0..80 → 220..40
exp_pts = ' '.join(f'{X(t/10):.1f},{Y(5*2**(t/10)):.1f}' for t in range(0, 41))
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 270" font-family="sans-serif">
<rect width="420" height="270" fill="#ffffff"/>
<g stroke="#e3e5ec" stroke-width="1">{''.join(f'<line x1="60" y1="{Y(v):.1f}" x2="390" y2="{Y(v):.1f}"/>' for v in (20,40,60,80))}</g>
<line x1="60" y1="220" x2="395" y2="220" stroke="#222" stroke-width="2"/>
<line x1="60" y1="225" x2="60" y2="28" stroke="#222" stroke-width="2"/>
<polygon points="395,215 405,220 395,225" fill="#222"/>
<polygon points="55,30 60,20 65,30" fill="#222"/>
<g font-size="14" fill="#333" text-anchor="middle">{''.join(f'<text x="{X(i)}" y="240">{i}</text>' for i in range(5))}</g>
<g font-size="14" fill="#333" text-anchor="end">{''.join(f'<text x="52" y="{Y(v)+5:.1f}">{v}</text>' for v in (20,40,60,80))}</g>
<text x="390" y="262" font-size="14" fill="#333" text-anchor="end">Zeit in Stunden</text>
<text x="70" y="22" font-size="14" fill="#333">Anzahl</text>
<polyline points="{' '.join(f'{X(i)},{Y(5+5*i):.1f}' for i in range(5))}" fill="none" stroke="#2f80ed" stroke-width="3"/>
<polyline points="{exp_pts}" fill="none" stroke="#e8590c" stroke-width="3"/>
{''.join(f'<circle cx="{X(i)}" cy="{Y(5+5*i):.1f}" r="4.5" fill="#2f80ed"/>' for i in range(5))}
{''.join(f'<circle cx="{X(i)}" cy="{Y(5*2**i):.1f}" r="4.5" fill="#e8590c"/>' for i in range(5))}
<text x="300" y="{Y(25)-12:.1f}" font-size="15" fill="#2f80ed" font-weight="bold">linear (+5)</text>
<text x="232" y="62" font-size="15" fill="#e8590c" font-weight="bold">exponentiell (·2)</text>
</svg>'''

# ---------- PNG: Verdopplung als Punkte (1, 2, 4, 8)
img = Image.new('RGB', (480, 170), 'white')
d = ImageDraw.Draw(img)
cols = [(1, 1), (2, 1), (4, 2), (8, 4)]
for c, (n, rows) in enumerate(cols):
    cx0 = 30 + c * 120
    per_row = math.ceil(n / rows)
    for k in range(n):
        r, col = divmod(k, per_row)
        x = cx0 + col * 22 + (4 - per_row) * 11
        y = 40 + r * 22 + (4 - rows) * 11
        d.ellipse([x, y, x + 16, y + 16], fill=(232, 89, 12))
    if c < 3:
        d.text((cx0 + 96, 70), '×2', fill=(60, 60, 60))
    d.text((cx0 + 30, 140), f'{c} h', fill=(60, 60, 60))
buf = io.BytesIO(); img.save(buf, 'PNG', optimize=True)
png_b64 = base64.b64encode(buf.getvalue()).decode()

# ---------- Fiktive Schulbuchseite (für die Quellen-Ansicht mit markierten Bereichen)
from PIL import ImageFont
FONT = '/usr/share/fonts/truetype/dejavu/'
f_txt = ImageFont.truetype(FONT + 'DejaVuSerif.ttf', 21)
f_bold = ImageFont.truetype(FONT + 'DejaVuSerif-Bold.ttf', 21)
f_h = ImageFont.truetype(FONT + 'DejaVuSans-Bold.ttf', 30)
f_small = ImageFont.truetype(FONT + 'DejaVuSans.ttf', 17)
PW, PH, M = 760, 1100, 56
page = Image.new('RGB', (PW, PH), (253, 252, 248))
pd = ImageDraw.Draw(page)
def wrap(text, font, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if pd.textlength(t, font=font) <= width: cur = t
        else: lines.append(cur); cur = w
    return lines + [cur]
def para(y, text, font=f_txt, x=M, width=PW - 2 * M, lh=31, color=(35, 35, 40)):
    for line in wrap(text, font, width):
        pd.text((x, y), line, font=font, fill=color); y += lh
    return y
pd.text((M, 30), '42', font=f_small, fill=(120, 120, 130))
pd.text((PW - M - pd.textlength('Kapitel 3 · Wachstum', font=f_small), 30), 'Kapitel 3 · Wachstum', font=f_small, fill=(120, 120, 130))
pd.line([(M, 60), (PW - M, 60)], fill=(200, 200, 210), width=2)
HEAD = '3.1  Lineares und exponentielles Wachstum'
hs = 30
while pd.textlength(HEAD, font=ImageFont.truetype(FONT + 'DejaVuSans-Bold.ttf', hs)) > PW - 2 * M: hs -= 1
pd.text((M, 88), HEAD, font=ImageFont.truetype(FONT + 'DejaVuSans-Bold.ttf', hs), fill=(40, 70, 160))
y = 150
blocks = {}
y0 = y; y = para(y, 'Nimmt eine Größe in gleichen Zeitabschnitten immer um denselben Betrag zu, spricht man von linearem Wachstum. Aufeinanderfolgende Werte unterscheiden sich dann um eine feste Differenz d.'); blocks['linear'] = (M - 8, y0 - 8, PW - M + 8, y + 2)
y += 18
y0 = y; y = para(y, 'Wird die Größe dagegen in gleichen Zeitabschnitten immer mit demselben Faktor b multipliziert, liegt exponentielles Wachstum vor. Der Quotient zweier aufeinanderfolgender Werte ist dann konstant.'); blocks['exp'] = (M - 8, y0 - 8, PW - M + 8, y + 2)
y += 24
pd.text((M, y), 'Beispiel', font=f_bold, fill=(35, 35, 40)); y += 36
y = para(y, 'Eine Bakterienkultur verdoppelt sich jede Stunde. Aus 5 Bakterien werden 10, 20, 40, 80, … Der Wachstumsfaktor ist b = 2. Ein Sparschwein, in das jede Stunde 5 Cent wandern, wächst dagegen linear: 5, 10, 15, 20, …', x=M + 20, width=PW - 2 * M - 20)
y += 26
box_top = y
pd.rounded_rectangle([M, box_top, PW - M, box_top + 150], radius=14, fill=(255, 243, 205), outline=(240, 180, 60), width=3)
pd.text((M + 20, box_top + 16), 'Merke', font=f_h, fill=(170, 100, 0))
yy = para(box_top + 62, 'Linear:  y(n+1) − y(n) = konstant', font=f_bold, x=M + 20, width=PW - 2 * M - 40)
para(yy + 2, 'Exponentiell:  y(n+1) : y(n) = konstant', font=f_bold, x=M + 20, width=PW - 2 * M - 40)
blocks['merke'] = (M - 6, box_top - 6, PW - M + 6, box_top + 156)
y = box_top + 190
pd.text((M, y), 'Aufgaben', font=f_bold, fill=(35, 35, 40)); y += 38
y = para(y, '1   Entscheide, ob lineares oder exponentielles Wachstum vorliegt.', x=M + 10)
y = para(y + 4, 'a) 3, 6, 12, 24        b) 3, 6, 9, 12        c) 2, 6, 18, 54', x=M + 50)
y = para(y + 14, '2   Ein Kapital von 1000 € wird mit 3 % pro Jahr verzinst. Gib den Wachstumsfaktor an und berechne das Kapital nach 10 Jahren.', x=M + 10)
buf = io.BytesIO(); page.save(buf, 'JPEG', quality=72, optimize=True, progressive=True)
page_b64 = base64.b64encode(buf.getvalue()).decode()
def pct(box):
    x1, y1, x2, y2 = box
    return {"x": round(x1 / PW * 100, 1), "y": round(y1 / PH * 100, 1), "w": round((x2 - x1) / PW * 100, 1), "h": round((y2 - y1) / PH * 100, 1)}

pkg = {
  "format": "lernpfad", "formatVersion": 1,
  "id": "exponentielles-wachstum", "version": 1,
  "title": "Exponentielles Wachstum",
  "subject": "Mathematik",
  "description": "Von der Verdopplung bis zur Halbwertszeit – Beispielpaket mit allen Aufgabentypen.",
  "icon": "📈", "color": "#4C6EF5",
  "assets": {
    "wachstum-vergleich": {"type": "svg", "alt": "Diagramm: Die blaue Gerade (linear, +5 pro Stunde) steigt gleichmäßig von 5 auf 25, die orange Kurve (exponentiell, ·2 pro Stunde) steigt von 5 auf 80 und wird immer steiler.", "data": svg},
    "buch-s42": {"type": "image", "mime": "image/jpeg", "alt": "Schulbuchseite 42: Lineares und exponentielles Wachstum mit Beispiel, Merkkasten und Aufgaben", "data": page_b64},
    "verdopplung-punkte": {"type": "image", "mime": "image/png", "alt": "Punkte-Darstellung: nach 0, 1, 2 und 3 Stunden sind es 1, 2, 4 und 8 Punkte – jede Stunde verdoppelt sich die Anzahl.", "data": png_b64},
  },
  "sources": {
    "buch-s42-arten": {"title": "Mathematik 10, S. 42", "kind": "buch", "image": "buch-s42", "marks": [pct(blocks['linear']), pct(blocks['exp'])],
      "text": "Nimmt eine Größe in gleichen Zeitabschnitten immer um denselben Betrag zu, spricht man von ==linearem Wachstum==. Aufeinanderfolgende Werte unterscheiden sich dann um eine feste Differenz $d$.\n\nWird die Größe dagegen in gleichen Zeitabschnitten immer mit demselben Faktor $b$ multipliziert, liegt ==exponentielles Wachstum== vor. Der Quotient zweier aufeinanderfolgender Werte ist dann konstant."},
    "buch-s42-merke": {"title": "Mathematik 10, S. 42 – Merkkasten", "kind": "buch", "image": "buch-s42", "marks": [pct(blocks['merke'])]},
    "lernzettel-wachstum": {"title": "Lernzettel Nr. 2: Wachstum", "kind": "lernzettel",
      "text": "**Linear** → immer + gleicher Betrag (Gerade)\n\n**Exponentiell** → immer · gleicher Faktor (Kurve wird immer steiler)\n\n==Test: Quotienten bilden! Alle gleich → exponentiell==" },
    "arbeitsheft-s18": {"title": "Arbeitsheft S. 18, Nr. 4", "kind": "arbeitsheft",
      "text": "Gib jeweils den Wachstumsfaktor an: a) +5 % b) −12 % c) +100 %\n\n*Lösungshinweis aus dem Unterricht:* ==Faktor = 1 ± Prozentsatz / 100==, also a) 1,05 b) 0,88 c) 2"}
  },
  "units": [
    {"id": "grundlagen", "title": "Grundlagen des Wachstums", "lessons": [
      {"id": "linear-oder-exponentiell", "kind": "lesson", "title": "Linear oder exponentiell?",
       "summary": r"""## Zwei Arten von Wachstum
Beim **linearen Wachstum** kommt pro Zeitschritt immer **derselbe Betrag** hinzu. Beim **exponentiellen Wachstum** wird pro Zeitschritt mit **demselben Faktor** multipliziert.

### Beispiel
Ein Sparschwein bekommt jede Stunde 5 Cent dazu (linear). Eine Bakterienkultur mit 5 Bakterien verdoppelt sich jede Stunde (exponentiell).

| Stunde | linear (+5) | exponentiell (·2) |
|---|---|---|
| 0 | 5 | 5 |
| 1 | 10 | 10 |
| 2 | 15 | 20 |
| 3 | 20 | 40 |
| 4 | 25 | 80 |

![Linear und exponentiell im Vergleich](asset:wachstum-vergleich)

Anfangs liegen beide gleichauf – doch das exponentielle Wachstum zieht schnell davon.

[Buch S. 42](quelle:buch-s42-arten) [Lernzettel 2](quelle:lernzettel-wachstum)

> Linear: Die **Differenz** aufeinanderfolgender Werte ist konstant. Exponentiell: Der **Quotient** aufeinanderfolgender Werte ist konstant.

[Merkkasten S. 42](quelle:buch-s42-merke)

> [!gans]
> Stell dir vor, du bekommst jeden Tag 1 € mehr Taschengeld – das ist linear. Wenn sich dein Taschengeld aber jeden Tag **verdoppelt**, hast du nach 30 Tagen über eine **Milliarde** Euro! Genau das ist exponentielles Wachstum: erst gemütlich, dann explodiert es.

### Woran erkennt man es?
Teile in einer Wertetabelle jeden Wert durch seinen Vorgänger. Sind alle Quotienten gleich, liegt exponentielles Wachstum vor, z. B. $\frac{20}{10} = \frac{40}{20} = \frac{80}{40} = 2$.

Als Rechenvorschrift sieht die Verdopplung so aus:

```
Bestand = 5
wiederhole 4-mal:  Bestand = Bestand · 2
```
""",
       "keyPoints": [
         "Linear: pro Schritt kommt ein **fester Betrag** hinzu.",
         "Exponentiell: pro Schritt wird mit einem **festen Faktor** multipliziert.",
         r"Test: Sind die Quotienten $\frac{y_{n+1}}{y_n}$ konstant, ist das Wachstum exponentiell."
       ],
       "tasks": [
         {"id": "lin-1", "type": "truefalse",
          "prompt": "Bei exponentiellem Wachstum kommt pro Zeitschritt immer **derselbe Betrag** hinzu.",
          "answer": False,
          "explanation": "Das beschreibt lineares Wachstum. Bei exponentiellem Wachstum ist der **Faktor** konstant – der hinzukommende Betrag wird immer größer."},
         {"id": "lin-2", "type": "single",
          "prompt": "Welche Wertetabelle zeigt exponentielles Wachstum?",
          "options": ["3, 6, 12, 24", "3, 6, 9, 12", "3, 5, 8, 12", "3, 4, 6, 9"],
          "answer": 0,
          "hint": "Teile jeden Wert durch seinen Vorgänger.",
          "explanation": "Bei 3, 6, 12, 24 ist der Quotient immer 2. Bei 3, 6, 9, 12 ist dagegen die *Differenz* konstant (+3) – das ist linear.\n\nNachlesen: [Buch S. 42](quelle:buch-s42-arten)"},
         {"id": "lin-3", "type": "match",
          "prompt": "Ordne jeder Funktion zu, was pro Schritt passiert.",
          "pairs": [[r"$f(x) = 2x + 1$", "+2 pro Schritt"],
                    [r"$f(x) = 3 \cdot 2^x$", "·2 pro Schritt"],
                    [r"$f(x) = 5 \cdot 1{,}1^x$", "+10 % pro Schritt"],
                    [r"$f(x) = 0{,}5x + 4$", "+0,5 pro Schritt"]],
          "explanation": r"Bei $f(x) = mx + t$ kommt pro Schritt $m$ hinzu, bei $f(x) = a \cdot b^x$ wird mit $b$ multipliziert. Der Faktor $1{,}1$ bedeutet +10 %."},
         {"id": "lin-4", "type": "multi",
          "prompt": "Welche Folgen wachsen exponentiell?",
          "options": ["2, 6, 18, 54", "1, 2, 4, 8", "10, 20, 30, 40", "1, 4, 9, 16"],
          "answer": [0, 1],
          "explanation": "2, 6, 18, 54 (Faktor 3) und 1, 2, 4, 8 (Faktor 2) haben konstante Quotienten. Bei 1, 4, 9, 16 (Quadratzahlen) sind die Quotienten 4; 2,25; 1,78 – nicht konstant."},
         {"id": "lin-5", "type": "flashcard",
          "front": "Exponentielles Wachstum",
          "back": r"Pro Zeitschritt wird der Bestand mit einem **konstanten Faktor** $b > 1$ multipliziert."},
         {"id": "lin-6", "type": "cloze",
          "prompt": "Ergänze die Lücken.",
          "text": "Bei linearem Wachstum ist die [[1]] aufeinanderfolgender Werte konstant, bei exponentiellem Wachstum der [[2]].",
          "gaps": [{"accept": ["Differenz"], "choices": ["Differenz", "Quotient", "Summe"]},
                   {"accept": ["Quotient"], "choices": ["Quotient", "Unterschied", "Exponent"]}],
          "explanation": "Linear: $y_{n+1} - y_n$ bleibt gleich. Exponentiell: $\\frac{y_{n+1}}{y_n}$ bleibt gleich."},
         {"id": "lin-7", "type": "input",
          "prompt": "Eine Bakterienkultur hat 5 Bakterien und verdoppelt sich jede Stunde. Wie viele Bakterien sind es nach 6 Stunden?",
          "answer": {"number": 320},
          "hint": "Sechsmal verdoppeln heißt: mit $2^6$ multiplizieren.",
          "explanation": "$5 \\cdot 2^6 = 5 \\cdot 64 = 320$.\n\n![Verdopplung als Punkte](asset:verdopplung-punkte)"}
       ]},
      {"id": "exponentialfunktion", "kind": "lesson", "title": "Die Exponentialfunktion",
       "summary": r"""## Der Funktionsterm
Exponentielles Wachstum beschreibt man mit

$$f(x) = a \cdot b^x$$

- $a$: **Anfangswert** (der Wert bei $x = 0$)
- $b$: **Wachstumsfaktor** pro Zeitschritt
- $x$: Anzahl der Zeitschritte

Für $b > 1$ wächst $f$, für $0 < b < 1$ nimmt $f$ ab (**exponentielle Abnahme**).

## Prozent und Faktor
Bei einer Zunahme um $p\,\%$ pro Schritt gilt $b = 1 + \frac{p}{100}$, bei einer Abnahme $b = 1 - \frac{p}{100}$.

> Aus Prozent wird Faktor: $+p\,\%$ → $b = 1 + \frac{p}{100}$ und $-p\,\%$ → $b = 1 - \frac{p}{100}$.

> [!gans]
> Mein Trick: Frag dich, wie viel Prozent du **danach** hast. Bei +3 % hast du 103 %, also $1{,}03$. Bei −20 % bleiben 80 % übrig, also $0{,}8$. Fertig!

[Arbeitsheft S. 18, Nr. 4](quelle:arbeitsheft-s18)

### Beispiel
1000 € werden mit 3 % pro Jahr verzinst. Dann ist $b = 1{,}03$ und

$$K(x) = 1000 \cdot 1{,}03^x$$

Nach 10 Jahren: $K(10) = 1000 \cdot 1{,}03^{10} \approx 1343{,}92$ €.
""",
       "keyPoints": [
         r"$f(x) = a \cdot b^x$ mit Anfangswert $a$ und Wachstumsfaktor $b$.",
         r"$b > 1$: Wachstum, $0 < b < 1$: Abnahme.",
         r"Zunahme um $p\,\%$: $b = 1 + \frac{p}{100}$."
       ],
       "tasks": [
         {"id": "expf-1", "type": "single",
          "prompt": r"Was gibt $a$ in $f(x) = a \cdot b^x$ an?",
          "options": [r"Den Anfangswert $f(0)$", "Den Wachstumsfaktor", "Die Verdopplungszeit", "Den Wert nach einem Zeitschritt"],
          "answer": 0,
          "explanation": r"Für $x = 0$ ist $b^0 = 1$, also $f(0) = a$. Der Wachstumsfaktor ist $b$, der Wert nach einem Schritt ist $a \cdot b$."},
         {"id": "expf-2", "type": "input",
          "prompt": r"Wie heißt $b$ in $f(x) = a \cdot b^x$?",
          "answer": {"accept": ["Wachstumsfaktor", "Wachstums-Faktor", "Faktor", "Basis"]},
          "explanation": r"$b$ ist der **Wachstumsfaktor** – mathematisch die Basis der Potenz $b^x$."},
         {"id": "expf-3", "type": "input",
          "prompt": "Ein Kapital wächst um 4 % pro Jahr. Wie groß ist der Wachstumsfaktor $b$?",
          "answer": {"number": 1.04},
          "explanation": r"$b = 1 + \frac{4}{100} = 1{,}04$. Häufiger Fehler: $b = 0{,}04$ – damit würde das Kapital fast verschwinden."},
         {"id": "expf-4", "type": "truefalse",
          "prompt": r"$f(x) = 200 \cdot 0{,}8^x$ beschreibt eine Abnahme um 20 % pro Schritt.",
          "answer": True,
          "explanation": r"$b = 0{,}8 = 1 - \frac{20}{100}$. Pro Schritt bleiben 80 % übrig, es gehen also 20 % verloren."},
         {"id": "expf-5", "type": "order",
          "prompt": r"Bringe die Schritte zur Berechnung von $K(10)$ (1000 € bei 3 % Zinsen) in die richtige Reihenfolge.",
          "items": [r"Wachstumsfaktor bestimmen: $b = 1{,}03$",
                    r"Funktionsterm aufstellen: $K(x) = 1000 \cdot 1{,}03^x$",
                    r"$x = 10$ einsetzen",
                    r"Ausrechnen: $K(10) \approx 1343{,}92$ €"],
          "explanation": "Erst den Faktor aus dem Prozentsatz bestimmen, dann den Term aufstellen, einsetzen und ausrechnen."},
         {"id": "expf-6", "type": "cloze",
          "prompt": "Ein Bestand von 50 nimmt pro Jahr um 10 % ab. Ergänze den Anfangswert und den Wachstumsfaktor.",
          "text": "Anfangswert $a$ = [[1]], Wachstumsfaktor $b$ = [[2]]",
          "gaps": [{"accept": ["50"]}, {"accept": ["0,9", "0.9", "0,90", "0.90"]}],
          "explanation": r"$f(x) = 50 \cdot 0{,}9^x$, denn $b = 1 - \frac{10}{100} = 0{,}9$."},
         {"id": "expf-7", "type": "multi",
          "prompt": "Welche Funktionen beschreiben exponentielles **Wachstum** (keine Abnahme)?",
          "options": [r"$f(x) = 3 \cdot 1{,}5^x$", r"$f(x) = 100 \cdot 0{,}5^x$", r"$f(x) = 0{,}2 \cdot 4^x$", r"$f(x) = 5 \cdot x^2$"],
          "answer": [0, 2],
          "explanation": r"Entscheidend ist $b > 1$: Das gilt für $1{,}5$ und $4$. Bei $0{,}5$ nimmt der Bestand ab, und $5x^2$ ist keine Exponentialfunktion – $x$ steht nicht im Exponenten."},
         {"id": "expf-8", "type": "flashcard",
          "prompt": "Was bedeutet dieser Wachstumsfaktor?",
          "front": r"$b = 0{,}97$",
          "back": r"Abnahme um **3 %** pro Zeitschritt, denn $1 - 0{,}97 = 0{,}03$."}
       ]},
      {"id": "grundlagen-check", "kind": "checkpoint", "title": "Checkpoint: Grundlagen", "passPercent": 80,
       "tasks": [
         {"id": "gc-1", "type": "single",
          "prompt": "Ein Wert von 200 steigt jedes Jahr um 7 %. Welcher Term beschreibt ihn?",
          "options": [r"$200 \cdot 1{,}07^x$", r"$200 \cdot 0{,}07^x$", r"$200 + 7x$", r"$200 \cdot 7^x$"],
          "answer": 0,
          "explanation": r"+7 % pro Jahr bedeutet $b = 1{,}07$. $200 + 7x$ wäre linear, $0{,}07$ wäre eine starke Abnahme."},
         {"id": "gc-2", "type": "truefalse",
          "prompt": "Die Werte 4, 8, 12, 16 wachsen exponentiell.",
          "answer": False,
          "explanation": "Die Differenz ist immer 4 – das ist lineares Wachstum. Die Quotienten 2; 1,5; 1,33 sind nicht konstant."},
         {"id": "gc-3", "type": "input",
          "prompt": r"Berechne $f(3)$ für $f(x) = 2 \cdot 3^x$.",
          "answer": {"number": 54},
          "explanation": r"$f(3) = 2 \cdot 3^3 = 2 \cdot 27 = 54$. Achtung: Erst potenzieren, dann multiplizieren – nicht $6^3$."},
         {"id": "gc-4", "type": "match",
          "prompt": r"Ordne die Bestandteile von $f(x) = a \cdot b^x$ zu.",
          "pairs": [["Anfangswert", "$a$"], ["Wachstumsfaktor", "$b$"], ["Anzahl der Zeitschritte", "$x$"], ["Bestand nach $x$ Schritten", "$f(x)$"]],
          "explanation": r"$a$ ist der Startwert, $b$ der Faktor pro Schritt, $x$ zählt die Schritte und $f(x)$ ist der Bestand danach."},
         {"id": "gc-5", "type": "cloze",
          "prompt": "Vervollständige den Satz.",
          "text": "Für $0 < b < 1$ liegt exponentielle [[1]] vor.",
          "gaps": [{"accept": ["Abnahme"], "choices": ["Abnahme", "Zunahme", "Stagnation"]}],
          "explanation": r"Ist $b$ kleiner als 1, wird der Bestand pro Schritt kleiner, z. B. $b = 0{,}5$: Halbierung."},
         {"id": "gc-6", "type": "order",
          "prompt": "Ordne nach der Größe des Wachstumsfaktors, vom kleinsten zum größten.",
          "items": ["Abnahme um 50 %", "Abnahme um 10 %", "keine Veränderung", "Zunahme um 5 %", "Verdopplung"],
          "explanation": "Die Faktoren sind 0,5; 0,9; 1; 1,05 und 2."}
       ]}
    ]},
    {"id": "anwendungen", "title": "Anwendungen", "lessons": [
      {"id": "halbwertszeit", "kind": "lesson", "title": "Halbwertszeit und Verdopplungszeit",
       "summary": r"""## Verdopplungszeit
Die **Verdopplungszeit** $T_2$ ist die Zeit, nach der sich ein exponentiell wachsender Bestand verdoppelt hat. Sie hängt **nicht** vom Startwert ab: Ob 5 oder 5000 Bakterien – nach $T_2$ sind es doppelt so viele.

## Halbwertszeit
Bei exponentieller Abnahme halbiert sich der Bestand nach der **Halbwertszeit** $T_{1/2}$. Damit gilt

$$N(t) = N_0 \cdot \left(\tfrac{1}{2}\right)^{t / T_{1/2}}$$

- $N_0$: Anfangsbestand
- $t$: vergangene Zeit
- $T_{1/2}$: Halbwertszeit

### Beispiel
Iod-131 hat eine Halbwertszeit von etwa 8 Tagen. Von 80 mg sind nach 24 Tagen (drei Halbwertszeiten) noch $80 \cdot \left(\tfrac12\right)^3 = 10$ mg übrig.

> Nach $n$ Halbwertszeiten ist noch der Anteil $\left(\tfrac12\right)^n$ vorhanden: nach einer 50 %, nach zwei 25 %, nach drei 12,5 %.

> [!gans]
> Halbwertszeit ist wie eine Pizza, von der du jede Viertelstunde die Hälfte isst: erst die ganze, dann eine halbe, dann ein Viertel … Ganz weg ist sie theoretisch nie – nur irgendwann ein winziger Krümel.

### Ausblick
Mit der Zerfallskonstante $\lambda$ schreibt man oft $N(t) = N_0 \cdot e^{-\lambda t}$. Setzt man $N = \frac{N_0}{2}$ ein, folgt:

$$\frac{N_0}{2} = N_0 \cdot e^{-\lambda T_{1/2}} \;\Longrightarrow\; \ln\tfrac{1}{2} = -\lambda T_{1/2} \;\Longrightarrow\; T_{1/2} = \frac{\ln 2}{\lambda}$$
""",
       "keyPoints": [
         "Die Verdopplungs- bzw. Halbwertszeit hängt nicht vom Startwert ab.",
         r"$N(t) = N_0 \cdot \left(\tfrac{1}{2}\right)^{t / T_{1/2}}$",
         r"Nach $n$ Halbwertszeiten ist noch $\left(\tfrac12\right)^n$ des Bestands übrig."
       ],
       "tasks": [
         {"id": "hwz-1", "type": "single",
          "prompt": "Ein Stoff hat eine Halbwertszeit von 5 Jahren. Welcher Anteil ist nach 10 Jahren noch vorhanden?",
          "options": ["25 %", "50 %", "0 %", "12,5 %"],
          "answer": 0,
          "hint": "Wie viele Halbwertszeiten sind 10 Jahre?",
          "explanation": r"10 Jahre sind zwei Halbwertszeiten: $\left(\tfrac12\right)^2 = \tfrac14 = 25\,\%$. Der Bestand ist **nicht** nach zwei Halbwertszeiten verschwunden."},
         {"id": "hwz-2", "type": "input",
          "prompt": r"Von 64 g eines Stoffs mit $T_{1/2} = 3\,\text{h}$: Wie viel ist nach 12 Stunden noch übrig?",
          "answer": {"number": 4, "unit": "g"},
          "explanation": r"12 h sind 4 Halbwertszeiten: $64 \cdot \left(\tfrac12\right)^4 = 64 : 16 = 4$ g."},
         {"id": "hwz-3", "type": "truefalse",
          "prompt": "Je größer der Startwert, desto länger dauert die Verdopplung.",
          "answer": False,
          "explanation": "Die Verdopplungszeit hängt nur vom Wachstumsfaktor ab, nicht vom Startwert."},
         {"id": "hwz-4", "type": "cloze",
          "prompt": "Ergänze.",
          "text": "Nach drei Halbwertszeiten ist noch [[1]] % des Anfangsbestands vorhanden.",
          "gaps": [{"accept": ["12,5", "12.5"]}],
          "explanation": r"$\left(\tfrac12\right)^3 = \tfrac18 = 12{,}5\,\%$."},
         {"id": "hwz-5", "type": "flashcard",
          "front": r"Halbwertszeit $T_{1/2}$",
          "back": "Die Zeit, nach der sich ein exponentiell abnehmender Bestand **halbiert** hat."},
         {"id": "hwz-6", "type": "multi",
          "prompt": r"Welche Aussagen zu $N(t) = 80 \cdot 0{,}5^{t/8}$ ($t$ in Tagen) stimmen?",
          "options": ["Der Anfangsbestand ist 80.", "Die Halbwertszeit beträgt 8 Tage.", "Nach 16 Tagen sind noch 40 übrig.", "Nach 8 Tagen sind noch 40 übrig."],
          "answer": [0, 1, 3],
          "explanation": r"Nach 16 Tagen (zwei Halbwertszeiten) sind es $80 \cdot \tfrac14 = 20$, nicht 40."}
       ]},
      {"id": "anwendungen-check", "kind": "checkpoint", "title": "Checkpoint: Anwendungen", "passPercent": 75,
       "tasks": [
         {"id": "ac-1", "type": "input",
          "prompt": "Eine Population verdoppelt sich alle 4 Jahre. Anfangs sind es 150 Tiere. Wie viele sind es nach 12 Jahren?",
          "answer": {"number": 1200, "unit": "Tiere"},
          "explanation": r"12 Jahre sind 3 Verdopplungszeiten: $150 \cdot 2^3 = 1200$."},
         {"id": "ac-2", "type": "single",
          "prompt": "Nach wie vielen Halbwertszeiten ist erstmals **weniger als 10 %** übrig?",
          "options": ["4", "3", "2", "10"],
          "answer": 0,
          "explanation": "Nach 3 Halbwertszeiten sind es noch 12,5 % (mehr als 10 %), nach 4 nur noch 6,25 %."},
         {"id": "ac-3", "type": "truefalse",
          "prompt": "Bei 2 % Abnahme pro Jahr ist der Wachstumsfaktor 0,98.",
          "answer": True,
          "explanation": r"$b = 1 - \frac{2}{100} = 0{,}98$."},
         {"id": "ac-4", "type": "order",
          "prompt": "Bringe die Schritte zur Berechnung einer Restmenge in die richtige Reihenfolge.",
          "items": [r"Halbwertszeit $T_{1/2}$ ablesen",
                    r"Anzahl der Halbwertszeiten $n = t : T_{1/2}$ berechnen",
                    r"Anteil $\left(\tfrac12\right)^n$ bestimmen",
                    r"Anteil mit dem Anfangsbestand $N_0$ multiplizieren"],
          "explanation": "Erst die Zahl der Halbwertszeiten bestimmen, dann den verbleibenden Anteil, zuletzt mit dem Anfangsbestand multiplizieren."},
         {"id": "ac-5", "type": "match",
          "prompt": "Welcher Anteil ist nach wie vielen Halbwertszeiten noch übrig?",
          "pairs": [["1 Halbwertszeit", "50 %"], ["2 Halbwertszeiten", "25 %"], ["3 Halbwertszeiten", "12,5 %"], ["4 Halbwertszeiten", "6,25 %"]],
          "explanation": r"Jede Halbwertszeit halbiert den Rest: $50 \to 25 \to 12{,}5 \to 6{,}25$ %."}
       ]}
    ]}
  ]
}

pkg["decks"] = [{
  "id": "fachbegriffe", "title": "Fachbegriffe Wachstum",
  "description": "Die wichtigsten Begriffe aus dem Pfad – zum schnellen Wiederholen.",
  "labels": {"front": "Begriff", "back": "Bedeutung"},
  "defaults": {"direction": "front-back", "mode": "flip"},
  "cards": [
    {"id": "wachstumsfaktor", "front": "Wachstumsfaktor $b$", "back": "Faktor, mit dem der Bestand pro Zeitschritt multipliziert wird; $b = 1 + \\frac{p}{100}$"},
    {"id": "anfangswert", "front": "Anfangswert $a$", "back": "Bestand zum Zeitpunkt $x = 0$, also $f(0) = a$"},
    {"id": "verdopplungszeit", "front": "Verdopplungszeit $T_2$", "back": "Zeit, nach der sich ein exponentiell wachsender Bestand verdoppelt hat"},
    {"id": "halbwertszeit", "front": "Halbwertszeit $T_{1/2}$", "back": "Zeit, nach der sich ein exponentiell abnehmender Bestand halbiert hat"},
    {"id": "exp-abnahme", "front": "exponentielle Abnahme", "back": "Wachstumsfaktor $0 < b < 1$: pro Schritt bleibt derselbe Anteil übrig", "note": "Beispiel: $b = 0{,}9$ heißt −10 % pro Schritt."}
  ]
}]

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(pkg, f, ensure_ascii=False, indent=1)
    f.write('\n')
print('geschrieben:', os.path.normpath(OUT), os.path.getsize(OUT), 'Bytes')

# ---------- Zweites Beispiel: nur Karteikarten (Vokabeln)
VOK = os.path.join(HERE, '..', 'beispiel-vokabeln.lernpfad.json')
def card(cid, front, back, accept_back=None, accept_front=None, note=None, hint=None):
    c = {"id": cid, "front": front, "back": back}
    acc = {}
    if accept_front: acc["front"] = accept_front
    if accept_back: acc["back"] = accept_back
    if acc: c["accept"] = acc
    if note: c["note"] = note
    if hint: c["hint"] = hint
    return c
vok = {
  "format": "lernpfad", "formatVersion": 1, "id": "englisch-vokabeln-unit-1", "version": 1,
  "title": "Englisch Vokabeln – Unit 1", "subject": "Englisch",
  "description": "Beispiel für ein Paket nur aus Karteikarten (ohne Lernpfad).",
  "icon": "🇬🇧", "color": "#2F9E44",
  "decks": [{
    "id": "unit-1", "title": "Unit 1: Growing up",
    "labels": {"front": "Englisch", "back": "Deutsch"},
    "defaults": {"direction": "both", "mode": "type"},
    "cards": [
      card("give-up", "to give up", "aufgeben", note="*Don't give up – you're nearly there!*"),
      card("look-forward", "to look forward to sth.", "sich auf etw. freuen",
           accept_back=["sich auf etw. freuen", "sich auf etwas freuen", "sich freuen auf"],
           accept_front=["to look forward to sth.", "to look forward to something", "to look forward to"],
           note="*I'm looking forward to the holidays.* – Nach *to* folgt die *-ing*-Form."),
      card("take-care", "to take care of", "sich kümmern um", accept_back=["sich kümmern um", "aufpassen auf", "sorgen für"]),
      card("reliable", "reliable", "zuverlässig", hint="Verwandt mit *to rely on* – sich verlassen auf."),
      card("succeed", "to succeed", "Erfolg haben", accept_back=["Erfolg haben", "gelingen", "erfolgreich sein"]),
      card("environment", "the environment", "die Umwelt"),
      card("decision", "to make a decision", "eine Entscheidung treffen", accept_back=["eine Entscheidung treffen", "sich entscheiden"],
           note="Nicht *to do a decision* – im Englischen heißt es immer *make*."),
      card("apologise", "to apologise (BE) / to apologize (AE)", "sich entschuldigen", accept_front=["to apologise", "to apologize"]),
      card("although", "although", "obwohl"),
      card("able", "to be able to", "(etwas tun) können", accept_back=["können", "fähig sein", "in der Lage sein"]),
      card("unfortunately", "unfortunately", "leider"),
      card("improve", "to improve", "(sich) verbessern")
    ]
  }, {
    "id": "unit-2", "title": "Unit 2: School life",
    "labels": {"front": "Englisch", "back": "Deutsch"},
    "defaults": {"direction": "front-back", "mode": "type"},
    "cards": [
      card("timetable", "the timetable", "der Stundenplan"),
      card("subject", "the subject", "das Schulfach", accept_back=["das Schulfach", "das Fach"]),
      card("exam", "the exam", "die Prüfung", accept_back=["die Prüfung", "die Klausur"]),
      card("break", "the break", "die Pause"),
      card("homework", "the homework", "die Hausaufgaben", note="*homework* ist im Englischen unzählbar: nie *homeworks*."),
      card("pass", "to pass an exam", "eine Prüfung bestehen", note="Achtung: *to pass* heißt **bestehen**, nicht „ablegen“.")
    ]
  }]
}
with open(VOK, 'w', encoding='utf-8') as f:
    json.dump(vok, f, ensure_ascii=False, indent=1)
    f.write('\n')
print('geschrieben:', os.path.normpath(VOK))
