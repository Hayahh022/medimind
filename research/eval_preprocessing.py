"""Does OpenCV pre-processing improve prescription OCR? (synthetic prescriptions only, never real patient data)

Conditions compared on the SAME images:  raw | gray | threshold | full (gray + median blur + adaptive threshold + deskew)
Degradation levels: clean | phone (tilt, shadow, blur, noise) | hard (stronger + low contrast + smaller)
Metrics: medicine names found, name+dose+frequency fully correct (using the app's own parser.js), false extras, text similarity.

Setup:  pip install opencv-python-headless pytesseract numpy pillow   (and install the Tesseract program)
Run:    python research/eval_preprocessing.py --n 30 --seed 1
"""
import argparse, json, random, subprocess, tempfile, os, difflib, csv
import cv2, numpy as np, pytesseract
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
MEDS = [("Metformin", ["500mg", "850mg"]), ("Lisinopril", ["5mg", "10mg", "20mg"]), ("Atorvastatin", ["10mg", "20mg", "40mg"]), ("Amlodipine", ["5mg", "10mg"]),
        ("Omeprazole", ["20mg", "40mg"]), ("Levothyroxine", ["50mcg", "100mcg"]), ("Losartan", ["25mg", "50mg"]), ("Cetirizine", ["10mg"]),
        ("Amoxicillin", ["250mg", "500mg"]), ("Paracetamol", ["500mg", "650mg"]), ("Metoprolol", ["25mg", "50mg"]), ("Aspirin", ["75mg"])]
FREQ = [("twice daily", 2), ("once daily", 1), ("at night", 1), ("TID", 3), ("BD", 2), ("1-0-1", 2), ("OD", 1)]
FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"]

def make_prescription(rng):
    items = rng.sample(MEDS, rng.randint(3, 4)); lines, truth = ["Dr. A. Sample", "Rx"], []
    for i, (name, doses) in enumerate(items, 1):
        dose, (ftxt, per) = rng.choice(doses), rng.choice(FREQ)
        lines.append(f"{i}. Tab {name} {dose} {ftxt}"); truth.append({"name": name, "dose": dose, "perDay": per})
    img = Image.new("L", (1100, 150 + 70 * len(lines)), 255); d = ImageDraw.Draw(img); f = ImageFont.truetype(rng.choice(FONTS), 34)
    for k, t in enumerate(lines): d.text((60, 50 + 70 * k), t, font=f, fill=20)
    return np.array(img), "\n".join(lines), truth

def degrade(img, level, rng):
    if level == "clean": return img
    p = {"phone": dict(rot=5, blur=1.2, noise=12, shade=.35, contrast=1.0, scale=1.0), "hard": dict(rot=9, blur=2.0, noise=25, shade=.55, contrast=.6, scale=.6)}[level]
    h, w = img.shape; ang = rng.uniform(-p["rot"], p["rot"]); M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1)
    out = cv2.warpAffine(img, M, (w, h), borderValue=255).astype(np.float32)
    out = 255 - (255 - out) * p["contrast"]                                   # lower contrast
    grad = np.tile(np.linspace(1 - p["shade"], 1, w, dtype=np.float32), (h, 1)); out *= grad if rng.random() < .5 else grad[:, ::-1]   # uneven light
    out = cv2.GaussianBlur(out, (0, 0), p["blur"]) + np.random.default_rng(rng.randint(0, 10**6)).normal(0, p["noise"], out.shape)
    out = np.clip(out, 0, 255).astype(np.uint8)
    if p["scale"] != 1: out = cv2.resize(out, None, fx=p["scale"], fy=p["scale"], interpolation=cv2.INTER_AREA)
    return out

def skew_angle(bw):                                                            # same idea as preprocess.js: pick the tilt that makes text rows sharpest
    s = min(1, 500 / bw.shape[1]); small = cv2.resize(255 - bw, None, fx=s, fy=s, interpolation=cv2.INTER_AREA); h, w = small.shape; best, bv = 0, -1
    for a in np.arange(-10, 10.01, .5):
        r = cv2.warpAffine(small, cv2.getRotationMatrix2D((w / 2, h / 2), a, 1), (w, h)); v = cv2.reduce(r, 1, cv2.REDUCE_SUM, dtype=cv2.CV_32S).astype(np.float64).var()
        if v > bv: bv, best = v, a
    return best

def pipeline(img, name):
    if name == "raw": return img
    if name == "gray": return img                                              # input is already grayscale; kept so the table shows the step
    g = cv2.resize(img, None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC) if img.shape[1] < 1200 else img
    bw = cv2.adaptiveThreshold(cv2.medianBlur(g, 3), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
    if name == "threshold": return bw
    a = skew_angle(bw); h, w = bw.shape
    bw = cv2.warpAffine(bw, cv2.getRotationMatrix2D((w / 2, h / 2), a, 1), (w, h), flags=cv2.INTER_LINEAR, borderValue=255)
    return cv2.copyMakeBorder(bw, 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)

def parse_all(texts):                                                          # uses the app's own parser.js so the study measures the real pipeline
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f: json.dump(texts, f); path = f.name
    js = "const {parse}=require(process.argv[1]);console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(process.argv[2])).map(t=>parse(t))))"
    out = subprocess.run(["node", "-e", js, os.path.join(HERE, "..", "parser.js"), path], capture_output=True, text=True, check=True).stdout; os.unlink(path); return json.loads(out)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--n", type=int, default=30); ap.add_argument("--seed", type=int, default=1); ap.add_argument("--save", default="")
    a = ap.parse_args(); rng = random.Random(a.seed); levels, pipes = ["clean", "phone", "hard"], ["raw", "gray", "threshold", "full"]
    cases = [make_prescription(rng) for _ in range(a.n)]; rows = []
    for lv in levels:
        imgs = [degrade(c[0], lv, rng) for c in cases]
        if a.save: os.makedirs(a.save, exist_ok=True); [cv2.imwrite(f"{a.save}/{lv}_{i}.png", im) for i, im in enumerate(imgs[:3])]
        for pn in pipes:
            texts = [pytesseract.image_to_string(pipeline(im, pn), config="--psm 6") for im in imgs]; parsed = parse_all(texts)
            exp = found = full = fp = 0; sim = []
            for (img, gt, truth), txt, ps in zip(cases, texts, parsed):
                sim.append(difflib.SequenceMatcher(None, " ".join(gt.split()).lower(), " ".join(txt.split()).lower()).ratio())
                for e in truth:
                    exp += 1; m = next((x for x in ps if x["name"].lower() == e["name"].lower()), None)
                    if m: found += 1; full += (m["dose"] == e["dose"] and m["perDay"] == e["perDay"])
                fp += sum(1 for x in ps if not any(x["name"].lower() == e["name"].lower() for e in truth))
            rows.append([lv, pn, f"{100 * found / exp:.0f}%", f"{100 * full / exp:.0f}%", fp, f"{np.mean(sim):.2f}"])
    hdr = ["Image quality", "Pipeline", "Names found", "Name+dose+frequency correct", "False extras", "Text similarity"]
    print(f"\n{a.n} synthetic prescriptions per level, seed {a.seed}\n"); print("| " + " | ".join(hdr) + " |\n|" + "---|" * len(hdr))
    [print("| " + " | ".join(map(str, r)) + " |") for r in rows]
    with open(os.path.join(HERE, "results.csv"), "w", newline="") as f: csv.writer(f).writerows([hdr] + rows)
