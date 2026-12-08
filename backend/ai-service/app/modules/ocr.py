"""OCR with OpenCV preprocessing. Engines: Tesseract (if the binary is installed) or RapidOCR
(ONNX, pure pip). Runs inside the isolated parse worker."""

import re
import shutil
from functools import lru_cache
from typing import Any

import numpy as np

LOW_CONFIDENCE = 0.6


@lru_cache(maxsize=1)
def available_engine() -> str | None:
    if shutil.which("tesseract"):
        try:
            import pytesseract

            pytesseract.get_tesseract_version()
            return "tesseract"
        except Exception:  # noqa: BLE001, S110 - any failure means unavailable
            pass
    try:
        import rapidocr_onnxruntime  # noqa: F401

        return "rapidocr"
    except ImportError:
        return None


@lru_cache(maxsize=1)
def _rapid() -> Any:
    from rapidocr_onnxruntime import RapidOCR

    # det_limit_type="max" caps the longest side (not shortest), preventing OOM and 8s+ inference
    # on tall phone screenshots while keeping text crisp.
    return RapidOCR(
        det_limit_type="max",
        det_limit_side_len=960,
        intra_op_num_threads=4,
        inter_op_num_threads=1,
    )


_RUN = re.compile(r"[A-Za-z]{9,}")


def resegment(text: str) -> str:
    """RapidOCR's default recogniser often drops spaces in English; re-split long letter runs."""
    try:
        import wordninja
    except ImportError:
        return text

    def fix(m: re.Match[str]) -> str:
        parts = wordninja.split(m.group(0))
        return " ".join(parts) if len(parts) > 1 else m.group(0)

    return _RUN.sub(fix, text)


def preprocess(img_bgr: np.ndarray) -> np.ndarray:
    import cv2

    h, w = img_bgr.shape[:2]
    max_dim = max(h, w)
    if max_dim > 1600:
        scale = 1600 / max_dim
        img_bgr = cv2.resize(
            img_bgr, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA
        )
    elif max_dim < 600:
        img_bgr = cv2.resize(img_bgr, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    # Dark-mode screenshots: invert so text is dark on light
    if float(gray.mean()) < 110:
        gray = cv2.bitwise_not(gray)
    return gray


def ocr(img_bgr: np.ndarray) -> dict[str, Any]:
    engine = available_engine()
    if engine is None:
        return {
            "engine": None,
            "text": "",
            "regions": [],
            "meanConfidence": None,
            "error": "no OCR engine installed (install Tesseract or rapidocr_onnxruntime)",
        }
    gray = preprocess(img_bgr)
    regions: list[dict[str, Any]] = []
    if engine == "tesseract":
        import cv2
        import pytesseract

        _, binar = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        data = pytesseract.image_to_data(
            binar, output_type=pytesseract.Output.DICT, config="--psm 6", timeout=15
        )
        lines: dict[tuple[int, int, int], list[tuple[str, float]]] = {}
        for i, word in enumerate(data["text"]):
            conf = float(data["conf"][i])
            if word.strip() and conf >= 0:
                key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
                lines.setdefault(key, []).append((word, conf / 100))
        for words in lines.values():
            regions.append(
                {
                    "text": " ".join(w for w, _ in words),
                    "confidence": round(sum(c for _, c in words) / len(words), 3),
                }
            )
    else:
        import cv2

        # use_cls=False: skip the 180° text-angle classifier (screenshots are upright; ~17% faster)
        result, _ = _rapid()(cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR), use_cls=False)
        for box, text, conf in result or []:
            ys = [p[1] for p in box]
            xs = [p[0] for p in box]
            regions.append(
                {
                    "text": resegment(str(text)),
                    "confidence": round(float(conf), 3),
                    "y": float(min(ys)),
                    "x": float(min(xs)),
                }
            )
        regions.sort(key=lambda r: (round(r["y"] / 20), r["x"]))
        for r in regions:
            r.pop("x", None)
            r.pop("y", None)
    text = "\n".join(r["text"] for r in regions)
    mean = round(sum(r["confidence"] for r in regions) / len(regions), 3) if regions else None
    return {
        "engine": engine,
        "text": text,
        "regions": regions,
        "meanConfidence": mean,
        "error": None,
    }
