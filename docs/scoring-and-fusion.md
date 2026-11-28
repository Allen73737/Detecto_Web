# Scoring and fusion

**Status: Planned (Phase 1).** No scoring exists yet.

## Four distinct quantities (never conflated)
| Quantity | Range | Meaning |
| --- | --- | --- |
| `modelConfidence` | 0–1 or null | How confident a model is in its own prediction. |
| `fraudProbability` | 0–1 or null | A calibrated probability. **Null unless a calibrated model supports it.** |
| `riskScore` | 0–100 or null | A heuristic severity score from fusion. **Not a probability.** |
| `externalEvidenceStrength` | none / weak / moderate / strong | How much independent external evidence (e.g. threat-intel listings) supports the result. |

A risk score of 90/100 does **not** mean a 90% chance of fraud. The report UI will state this.

## Illustrative risk bands (uncalibrated)
0–19 low · 20–39 limited · 40–59 moderate · 60–79 high · 80–100 critical. When the available evidence is not enough to decide, the verdict is `inconclusive`.

## Planned fusion design
Weighted late fusion of module outputs, with hard-evidence overrides (for example, a confirmed threat-intel listing raises the score floor). Weights, overrides and calibration will be documented here with their measured justification in Phase 1.

## Context-dependent signals
- Domain age alone is never proof of fraud.
- Missing SPF/DKIM/DMARC information is a limitation, not a failure.
