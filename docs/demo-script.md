# Demo script (about 12 minutes)

All inputs are **samples** in `docs/samples/` (fabricated, `.example` domains, no malware).
Regenerate them with `backend/ai-service/.venv/Scripts/python docs/samples/generate_samples.py`.

Setup: start the AI service and gateway (README), then the frontend. Sign in once at `/admin` with
the bootstrap admin to show Detecto Command.

1. **Home: no login, no type picker.** Paste `scam_sms.txt` and click Analyze Now. Point out the
   real progress stages.
2. **Report.** Walk through: the verdict banner (text + icon + colour), the gauge ("heuristic, not a
   probability"), the four separate quantities (fraud probability "Not available"), findings, the
   evidence table (rule match vs model inference vs verified external), highlighted text (phone
   number masked), recommended actions (1930 / cybercrime.gov.in), limitations, external
   transmissions, the technical accordion. Download the PDF.
3. **Honesty cases.**
   - Paste `safe_sms.txt`: "low", with "not a guarantee of safety".
   - Drop `corrupt_image.png`: **inconclusive**, never "safe".
   - Paste `http://169.254.169.254/latest/meta-data/`: the SSRF guard refuses to fetch it; nothing is
     sent anywhere.
4. **Multimodal.** Drop `scam_screenshot.png` (OCR; warn that it takes ~30 s on a laptop CPU),
   `upi_payment_qr.png` ("scanning a UPI QR always sends money"), `fake_offer_letter.pdf`
   (training-fee scam), `phishing_email.eml` (DMARC fail, display-name spoof, link-text mismatch) and
   `evidence_bundle.zip` (the archive member is analysed; the `.exe` is flagged, never run).
5. **Investigations.** From a report, use "Add to a case", attach a second report, open the
   Entities tab (shared UPI ID), run the assistant (verified facts / inferences / unresolved), and
   export the Markdown summary.
6. **Safety suite.** Show the QR & payment center and the local-only password check.
7. **Intelligence.** Show the live OpenPhish feed count, the threat explorer search, and similarity
   search. Submit a community report; then in **Admin → Community reports** accept it. It appears in
   the scam database and the fraud graph (only after human review).
8. **Admin.** Propose a blacklist entry as an analyst. Show that the same person cannot approve it.
   Show the audit log, and the evaluation lab re-running the model on the test split.
9. **API.** In `/developers`, create a key and run the playground (`analyze/text?wait=true`). Mention
   the SDKs and signed webhooks.
10. **Close with the measured numbers** (`docs/testing.md`) and the honest gaps (`docs/roadmap.md`).
