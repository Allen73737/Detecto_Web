"""Text scam module: rule layer + trained classifier with exact linear explanations."""

from app.core.context import AnalysisContext, Signal, Span
from app.modules.rules import RULESET_VERSION, run_rules
from app.modules.text_model import load_text_model
from app.xai.linear import linear_contributions, locate_feature

MIN_WORDS_FOR_MODEL = 3


def analyze_text(ctx: AnalysisContext, input_id: str, text: str, modality: str = "text") -> None:
    text = text[: ctx.settings.max_text_chars]
    if not text.strip():
        return
    ctx.model_versions["rules"] = RULESET_VERSION

    with ctx.timed("text.rules"):
        hits = run_rules(text)
    seen: set[str] = set()
    for hit in hits:
        ctx.spans.append(Span(input_id, hit.start, hit.end, hit.rule.title, hit.rule.weight))
        if hit.rule.id in seen:
            continue
        seen.add(hit.rule.id)
        ctx.add_signal(
            Signal(
                module="text.rules",
                kind="rule_match",
                group=f"rule:{hit.rule.id}",
                title=hit.rule.title,
                reason=f'{hit.rule.description} Matched: "{hit.text[:120]}"',
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=hit.rule.weight,
                confidence=0.9,
                severity=hit.rule.severity,
                modality=modality,
                input_id=input_id,
                categories=dict(hit.rule.categories),
            )
        )
    ctx.output(
        "text.rules", input_id, [{"rule": h.rule.id, "start": h.start, "end": h.end} for h in hits]
    )

    excl = text.count("!")
    letters = [c for c in text if c.isalpha()]
    caps_ratio = sum(c.isupper() for c in letters) / len(letters) if len(letters) > 40 else 0.0
    if excl >= 4 or caps_ratio > 0.6:
        ctx.add_signal(
            Signal(
                module="text.style",
                kind="rule_match",
                group="style",
                title="Shouting style",
                reason=f"{excl} exclamation marks; {caps_ratio:.0%} capital letters. Weak signal.",
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=0.06,
                confidence=0.6,
                severity="info",
                modality=modality,
                input_id=input_id,
            )
        )

    model = load_text_model(ctx.settings.models_dir)
    if model is None:
        ctx.limit(
            "The text classifier is not installed (run training/train_text_model.py); "
            "text was checked with rules only."
        )
        return
    if len(text.split()) < MIN_WORDS_FOR_MODEL:
        ctx.limit(f"Text input {input_id} is too short for the classifier; rules only.")
        return

    with ctx.timed("text.model"):
        score = model.score(text)
        contribs = linear_contributions(model.vectorizer, model.clf, text)
    ctx.model_versions["text_classifier"] = model.version
    ctx.model_confidences.append(max(score, 1 - score))
    ctx.limit(
        "The text classifier was trained on the UCI SMS Spam Collection (English SMS). Its "
        "accuracy on other languages and on regional scam formats has not been measured."
    )
    ctx.output("text.model", input_id, {"score": round(score, 4), "version": model.version})

    for c in contribs:
        ctx.contributions.append(
            {
                "feature": c.feature,
                "contribution": round(c.contribution, 4),
                "module": "text.model",
                "inputId": input_id,
            }
        )
        if c.contribution > 0.15:
            for start, end in locate_feature(text, c.feature):
                ctx.spans.append(
                    Span(input_id, start, end, f"model: '{c.feature}'", round(c.contribution, 3))
                )

    if score >= 0.5:
        strength = min(0.6, (score - 0.5) * 1.2)
        top = ", ".join(f"'{c.feature}'" for c in contribs if c.contribution > 0)[:200]
        ctx.add_signal(
            Signal(
                module="text.model",
                kind="model_inference",
                group="text.model",
                title="Message resembles known spam/scam messages",
                reason=(
                    f"Classifier score {score:.2f} (calibrated on SMS spam data; this is not a "
                    f"fraud probability). Most influential terms: {top or 'n/a'}."
                ),
                source=f"Detecto text classifier {model.version}",
                strength=strength,
                confidence=max(score, 1 - score),
                severity="medium" if score < 0.85 else "high",
                modality=modality,
                input_id=input_id,
                categories={"communication.phishing": 0.6},
            )
        )
