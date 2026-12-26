# 7. Website and User Features

The website (`frontend/`) is a single-page application written in React. All pages work on phones,
support keyboard use, and have labels for screen readers. It has a dark green theme by default and a
light theme one click away.

## 7.1 Home: the scanner

The home page is built around one box. The user can paste text or a link, drop files, attach files,
or paste a copied screenshot with **Ctrl+V**. There is no "choose the type" step: Detecto recognises
everything itself. Up to 10 files of 15 MB each can be checked together, and three example scams can
be loaded with one click. The scanner can expand to full screen (Esc closes it), and Ctrl+Enter
submits.

While the user types, a **local preview** strip appears under the box. It lists the links (with
warnings such as "shortener", "no HTTPS" or "risky ending"), UPI IDs, phone numbers, e-mails, wallets
and warning words it finds, and shows the **on-device estimate** of the distilled model (Section
6.18). All of it runs in the browser; nothing is sent until Analyze Now is pressed. It also reads
defanged links (`hxxps://site[.]com`) and bare domains with a path (`sbi-verify.top/login`). A
**Defang** button rewrites links as `hxxps://...[.]...` so a message can be shared without anyone
clicking them by accident, and **Clear** empties the box.

## 7.2 Scan progress

After submitting, the user sees the five real stages, a progress bar and live notes such as "Opening
PDF 1 of 2" or "Reading page 2 of 3 with OCR". Notes never contain file names or content. Screen
readers announce them politely.

## 7.3 The report

| Section | What it shows |
|---|---|
| Verdict | Low / limited / moderate / high / critical / inconclusive, with the most likely scam type |
| Summary | A plain-language summary built only from the findings |
| Scores | The four separate quantities, each with an explanation of what it means and does not mean |
| What we found | Findings ordered by importance, each linked to its evidence |
| What to do next | Actions for this scam type, including 1930 and cybercrime.gov.in where money is involved |
| Warn family | A short message to send on WhatsApp, share or copy |
| Highlighted text | The original (masked) text with the words that raised concern highlighted |
| Conversation analysis | For WhatsApp chat exports: whether the chat follows the trust, opportunity, payment script, the steps in order, and a timeline of the risky messages (names replaced) |
| Evidence | Every signal with its source, time, confidence and kind (verified, model, rule) |
| Inputs and entities | What was submitted, how it was recognised, and the phone numbers, UPI IDs and domains found |
| Limitations | Everything that could not be checked and why |
| External calls | Every outside service contacted and what was sent to it |
| Technical | Module outputs, model versions, fusion details and timings |
| Feedback | "Was this right?", which goes to a human review queue |

The report can be downloaded as a PDF or as JSON, its summary copied to the clipboard, printed (a
print stylesheet removes the site's header, footer and buttons), or added to an investigation case.
In "What we found", clicking an evidence ID jumps to that row of the Evidence table and highlights
it; the Evidence table can be filtered by kind (verified, AI model, rules), searched and sorted by
confidence, and a row jumped to is never hidden by a filter. Reports are deleted automatically after
24 hours.

## 7.4 Warn family

Older relatives are frequent targets. Each report has a short message (verdict, up to three reasons,
one action, the 1930 helpline) with buttons for **Send on WhatsApp**, **Share** and **Copy**. It
contains no link to the report, none of the checked text and no score, and it never calls anything
"safe". A low-risk message says that this "does not prove it is safe".

## 7.5 History

The last checks are listed on the History page. They are kept in the user's own browser
(localStorage) and matched with the reports this browser's session still has on the server (24-hour
reports), so the list survives clearing the browser storage. The page shows totals (checks, high or
critical, average risk score, most common scam type), and can be searched, filtered by verdict, sorted
by date or risk, and exported as CSV (protected against spreadsheet-formula injection) or JSON.
**Delete all history** asks for confirmation, then removes both the browser list and this session's
reports on the server, and says whether the server part worked.

## 7.6 Investigations and the complaint pack

A **case** groups several reports from one incident (for example the first SMS, the follow-up
WhatsApp, the payment screenshot). The case page shows:

- **Evidence**: each report as E1, E2... with its verdict.
- **Entities**: phone numbers, UPI IDs, domains and wallets with the evidence they appear in.
- **Assistant**: a deterministic investigation assistant that uses Detecto's own tools and separates
  verified facts, model inferences and unresolved questions.
- **Timeline and notes**, status and priority, export to Markdown.
- **Report it (1930)**: a draft complaint for cybercrime.gov.in: suggested portal category, a drafted
  description, suspect identifiers (marked if partly masked), the evidence to attach, a checklist,
  and clearly marked fields only the victim can fill (amount, transaction ID, date). Each field has a
  copy button, and the draft can be downloaded. Detecto never files anything itself.

Members of the same **organisation** (set up by an administrator) see each other's cases.

## 7.7 Safety suite

A hub with eight centres (email, website, document, QR and payment, identity, account, social,
financial), each with advice and the shared scanner. It also has:

- a security checklist (stored only in the browser);
- a password strength estimator that runs only in the browser;
- a **breached-password check** using k-anonymity: the browser hashes the password with SHA-1 and
  sends only the first five characters of the hash; the full password never leaves the device.
- a **UPI ID, phone number and e-mail lookup** (in the QR and payment and the financial centres).
  It searches only the human-reviewed blacklist and the reviewed scam database. Phone numbers are
  compared by their last ten digits, so "+91 98765 43210" and "09876543210" match. Phone numbers inside
  scam reports are stored masked for privacy, so for numbers only the blacklist is searched. "No
  reports" is never shown as "safe".

## 7.8 Intelligence

Feed status and trends, a search over the downloaded threat feeds, a similarity search ("which
known scams look like this message?"), an evidence-only **fraud graph** (phone numbers, domains and
UPI IDs linked by the reports they appear in), and community reports that enter the scam database
only after review. The **threat explorer** gives a domain profile (look-alike brand check, threat-feed and
blacklist matches, and the registration and DNS facts that could be looked up), a chart of the domain endings most common in phishing feeds, and a tool
that extracts the masked links, phone numbers and UPI IDs from a pasted message. The fraud graph can
be zoomed, fitted to the screen, laid out in different ways and filtered by node type; clicking a
node highlights its neighbours.

A **command palette** (Ctrl+K) jumps to any page, action or recent scan by typing.

**Scam campaigns** (Section 6.16) group reviewed reports that come from the same operation: similar
wording after undoing disguises, or a shared phone number, UPI ID, e-mail, wallet or website. Each
campaign shows its size, kinds of scam, shared evidence, key words, first and last sighting and a
bar for each of the last eight weeks, and says why its members were linked. A pasted message can be
checked against the known campaigns.

## 7.9 Installable app and "Share to Detecto"

Detecto is a **Progressive Web App (PWA)**: it has a web manifest, icons and a service worker, so it
can be installed on a phone or computer. On Android, the installed app appears in the **share sheet**:
sharing a WhatsApp message or a screenshot to Detecto opens it with the content already in the
scanner (nothing is sent until the user presses Analyze; shares older than ten minutes are
discarded). The service worker also caches the app's files for fast repeat visits and an offline
start, but never caches API responses.

## 7.10 Developers

The Developers page has a quick start with copyable cURL, Python and JavaScript examples, the list of
endpoints, a live playground, and account and API-key management. The **Detecto API** uses scoped,
hashed API keys with per-key rate limits, can wait for a result (`?wait=true`), and can call a
webhook signed with HMAC-SHA256. Python and JavaScript SDKs are included.

## 7.11 Browser extension (Detecto Guard)

A Chrome/Edge (Manifest V3) extension adds "Check with Detecto" to the right-click menu for selected
text, links and pages, plus a popup and an options page. It asks only for the `contextMenus` and
`storage` permissions, requests access to the Detecto server at run time, and has no content scripts
reading web pages. The popup shows an **on-device estimate** from the distilled model (Section 6.18)
while the user types; nothing is sent until Analyze Now is pressed.

## 7.12 Admin console (Detecto Command)

Staff sign in with roles (user, analyst, admin). Modules include: overview and live monitor, threat
intelligence (feed refresh and antivirus status), investigations, community review, scam database,
two-person blacklist review, feedback review and export, model control (including the fraud model's
metrics), an evaluation lab that re-runs the model, dataset and experiment labs, the fusion monitor,
security operations, users and organisations, API and extension keys, and a privacy centre. Every
staff action is written to the audit log.

**Model monitoring.** Each day the gateway counts how many scanned messages fell into each tenth of the
fraud-probability scale (counts only, no content). The monitor compares the last 30 days with the
model's test split at release using the **population stability index** (PSI = the sum over bands of
(recent share - release share) x ln(recent share / release share)). Below 0.1 is stable, 0.1 to 0.25 a
moderate shift and above 0.25 a large shift, which means real messages no longer look like the
training data and the model should be checked and retrained. It also shows the share of uncertain
predictions (0.4 to 0.6), the first candidates for human labelling. With fewer than 100 scored
messages it says the comparison is not yet meaningful.

**Usability study.** Shows the results of the anonymous study page (Section 10.6).

## 7.13 Other pages

About (how it works and its limits), Privacy (what is stored and for how long), Terms of use, FAQ, and
a not-found page. The site loads quickly: heavy pages load only when visited (the first download fell
from 1.6 MB to about 530 KB), and pages are pre-loaded when the user hovers over a link.

<<PAGEBREAK>>
