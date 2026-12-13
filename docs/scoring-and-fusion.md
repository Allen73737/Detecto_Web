# Scoring and fusion

Implemented in `backend/ai-service/app/fusion/engine.py` (version `fusion-1.0.0`).

## Four distinct quantities (never conflated)
| Quantity | Range | Meaning | Current source |
|---|---|---|---|
| `riskScore` | 0–100 or null | Heuristic severity from fusing all signals. **Not a probability.** | Fusion |
| `modelConfidence` | 0–1 or null | How sure the text classifier is of its own prediction: max(p, 1−p) | Text classifier |
| `fraudProbability` | 0–1 or null | Calibrated probability that a short message is fraud, from its wording only. Null for links, images without text, long documents and unsupported scripts. Never derived from the risk score. | Fraud model (`app/modules/fraud_model.py`) |
| `externalEvidenceStrength` | none/weak/moderate/strong | Independent external evidence | Feed listings, blacklist, RDAP, key-gated sources |

A 90/100 risk score does **not** mean a 90% chance of fraud. The report UI and PDF say this.

## Signals
Every module emits signals with a `strength` (base weight), a `confidence`, a `kind`
(`rule_match`, `model_inference`, `verified_external`), categories, an optional hard-evidence `floor`
and an optional external-evidence tier. Findings and evidence in the report are built from these
signals, so every explanation traces to a real module output.

## Combination
1. Signals are grouped by finding. Each group contributes its strongest signal's effective strength
   `e = strength × confidence`, so repeated matches of one rule do not stack.
2. Groups combine by noisy-OR: `risk = 100 × (1 − Π(1 − e_g))`.
3. Hard evidence raises the floor: threat-feed or Google Safe Browsing listing → 85; Detecto
   human-reviewed blacklist → 80; VirusTotal with 3+ engines or Spamhaus DBL → 70.
4. Text-model contribution: `min(0.6, (p − 0.5) × 1.2)` when p ≥ 0.5, so the model alone cannot
   push a message past "moderate".

## Verdict bands (illustrative, uncalibrated)
0–19 low · 20–39 limited · 40–59 moderate · 60–79 high · 80–100 critical.

**inconclusive** (with `riskScore: null`) when nothing could be analysed, when fewer than 15
readable characters were found with no link/QR/document structure and no signals, or when every
input was only partially readable and no signal was found. "Low" means no strong indicators were
found; the UI says this is not a guarantee of safety.

## Context-dependent signals
- Domain age: < 30 days adds 0.15 (0.22 if < 7 days), marked weak; never proof of fraud.
- Missing SPF/DKIM/DMARC information is a limitation, not a failure; only an explicit `fail` result
  in the receiving server's Authentication-Results header counts.
- DNS lookups that fail are recorded as "unknown", not "missing".

## Category
Each group's top signal votes for its categories, weighted by `e`. The primary category is the
highest; its confidence is its share of the total (a share, not a probability).
