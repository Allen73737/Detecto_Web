**Abstract—**Scam messages and links cause large financial losses, especially for users who receive them in several languages and on many channels. We present Detecto, an open-source system that checks a message, link, e-mail, screenshot, document or chat export and returns an explained verdict. Detecto keeps four quantities separate (a calibrated fraud probability, model confidence, a heuristic risk score and the strength of external evidence) and never reports content as safe without evidence. Its fraud model is an equal-weight ensemble of TF-IDF logistic regression, DistilBERT and multilingual MiniLM, calibrated with Platt scaling. Adding 2,500 real reported scam SMS raised the share of real scams caught on an independent test set from 62% to 90%, while false alarms on real adverts fell from 30% to 19%. We further contribute (i) a normalisation defence that restores detection of disguised scams (for example, look-alike letters: 78% back to 90%) without changing false alarms, (ii) evidence-based scam-campaign grouping with 93% purity on held-out real reports, (iii) a deletion test showing that occlusion explanations are about four times more faithful than random phrases, and (iv) a 554 KB distilled student model that runs in the browser and agrees with the 123 MB ensemble on 93–96% of decisions.

**Index Terms—**fraud detection, smishing, phishing, explainable AI, calibration, adversarial robustness, knowledge distillation.

# I. Introduction

Fraudsters send fake bank, delivery, job and investment messages through SMS, e-mail and chat apps. Users need an answer before they pay or share a code, and the answer must be understandable and honest about its limits. Most published detectors report a single accuracy on one dataset; they rarely say how calibrated their probabilities are, how they behave on data from another source, whether their explanations are faithful, or how easily they are fooled by simple disguises.

Detecto addresses these gaps. It is a full system (a React web application, a Node.js gateway and a Python analysis service) that combines rules, trained models, threat feeds and antivirus scanning. This paper describes its design and reports measured results on public and independent data. All code, data sources and evaluation scripts are open, and every number in this paper is generated from the evaluation result files.

# II. Related Work

Public SMS corpora label spam versus ham [1] or smishing versus ham and spam [2]; spam includes honest advertising, so a spam detector cannot give a fraud probability. Agarwal et al. mined public user reports of smishing [3], which we use as real-world data. Transformer models such as DistilBERT [4] and multilingual MiniLM [5], [6] are strong text classifiers. Platt scaling [7] and the analysis of Guo et al. [8] motivate calibrated outputs. Model cards [9] encourage reporting data, settings and limits. Knowledge distillation [10] transfers a large model's behaviour to a small one. The System Usability Scale [11], [12] is a standard usability measure.

# III. System Overview

A submission is recognised by content (not file name), masked for personal data, and analysed by modules for text, links, e-mails, documents, images (OCR), QR codes and archives. Each module emits signals with a source and a strength. Signals are combined by a noisy-OR fusion with hard-evidence floors (for example, an antivirus detection or an OpenPhish listing). The calibrated fraud probability is given only for short messages (4–120 words in Latin or Devanagari script), where the model was calibrated; otherwise it is absent rather than guessed. Large language models are not used to decide anything.

# IV. Data

Training uses five sources after cleaning, masking and removal of duplicates and label conflicts: real SMS with smishing labels [2], audited synthetic Indian scams and look-alikes, real Indian adverts, 2,500 real reported scam SMS plus real adverts and personal messages from Scam Shield (from [3] and NCSU releases), and 260 examples written for missing scam types. Splits group near-duplicates (character 4-gram cosine similarity of at least 0.75) so that one template family never appears in both training and test data.

{{FRAUD_DATA}}

Two independent tests are kept apart: a hand-labelled Indian set (328 messages, adverts from brands seen and unseen in training) and Scam Shield's own test split of real reports, from which any message similar to a training message was removed (972 messages left).

# V. Fraud Model

Candidates were TF-IDF logistic regression, DistilBERT (English), multilingual DistilBERT, multilingual MiniLM, and two equal-weight ensembles that average calibrated log-odds. Transformers were fine-tuned for three epochs (AdamW, learning rate 3e-5, batch 16, 128 tokens), exported to ONNX and quantised to 8 bits; all numbers are measured on the quantised files. The selection rule, fixed before training, was the highest validation PR-AUC; it chose the ensemble of TF-IDF, DistilBERT and MiniLM.

Results on the independent real-report test set:

{{FRAUD_REAL}}

The effect of adding real reported data, compared on the same messages with the previous version (v4):

{{FRAUD_REAL_COMPARE}}

On the Indian set the shipped model catches 48 of 51 scams with 23 false alarms (v4: 45 and 17), so the real-data gain has a measurable cost on Indian adverts.

# VI. Robustness to Disguised Text

Scammers write "0TP", "K.Y.C" or swap Latin letters for identical-looking Cyrillic ones. Detecto normalises text before the rules and models read it: NFKC normalisation (outside Devanagari), removal of invisible characters and of emoji inside words, look-alike letter mapping inside Latin words, and undoing digit-for-letter swaps and spaced letters only when the result is a known scam word, so "2GB" or "COVID19" stay unchanged. We disguised 451 real and Indian scams in seven ways; each word of four or more letters was disguised with probability 0.5, chosen at random rather than from the defence's word list.

{{ROBUSTNESS}}

Every disguise lowered detection without the defence; with it, most disguises return to the undisguised rate, and false alarms on 382 honest messages are unchanged.

# VII. Scam Campaigns

Reviewed reports are linked when their normalised wording is at least 60% similar (character 3–5-gram TF-IDF cosine) or when they share a phone number, UPI ID, e-mail, wallet or website; connected components form campaigns, each listing why its members were linked. Link shorteners, shared hosts and masked values are not evidence. The threshold was the lowest whose campaigns were at least 95% pure on training data, measured against scam-family labels:

{{CAMPAIGN_EVAL}}

# VIII. Faithfulness of Explanations

Detecto explains the fraud model by occlusion: phrases whose removal lowers the fraud log-odds most are highlighted. If the explanation is faithful, deleting the highlighted phrases should lower the probability more than deleting random phrases of the same size.

{{EXPLANATIONS}}

Removing the single top phrase lowers the probability about four times as much as a random phrase, and removing three highlighted phrases pushes 40% of flagged scams below 0.5, against 11% for random phrases.

# IX. On-Device Model by Distillation

The ensemble (about 123 MB) is too large for a browser extension. A TF-IDF student (word 1–2-grams, character 3–5-grams, 24,000 features) was trained on targets that mix the true label with the teacher's probability, plus 6,000 extra real messages labelled by the teacher only. It is exported as JSON and evaluated in JavaScript; tests check that the browser reproduces the Python reference to within 10^-6.

{{STUDENT}}

# X. Other Components

Specialised models check links (character n-grams with gradient-boosted shape features; F1 0.927 on held-out sites, 83% of current phishing links caught), e-mails (F1 0.986; 0.5% false alarms on an unseen honest archive), job adverts and scam type (83% correct on unseen real scams against 15% for the rules alone). A WhatsApp chat export is scored message by message and flagged when it follows the scam order of trust, opportunity and payment request. Fake login pages are detected from logos that are hotlinked from, named after or visually hashed to a brand, without rendering the page. A drift monitor compares recent fraud-probability distributions with the release distribution using the population stability index.

# XI. Limitations and Ethics

The real reports are mostly American and British; Indian test sets are small and were labelled once with AI assistance. Tamil, Telugu, Malayalam and Bengali are not supported for lack of openly licensed labelled data. Our robustness attacks are generated by us, and the campaign evaluation was run twice after its first run exposed two flaws. A usability study instrument (SUS, tasks, explanation ratings) is built into the application, but no participants had taken part at the time of writing. Detecto stores no submitted content in logs, masks personal data, never executes uploads and requires human review before community reports enter its database.

# XII. Conclusion

Detecto shows that a free, open system can give calibrated, explained and honest scam verdicts. Real reported data mattered more than model size, a simple normalisation step removed most of the effect of common disguises, and a small distilled model brings the same judgement to the user's device without sending anything.

# References

1. T. A. Almeida, J. M. Gómez Hidalgo and A. Yamakami, "Contributions to the study of SMS spam filtering: new collection and results," in Proc. ACM DocEng, 2011.
2. S. Mishra and D. Soni, "SMS phishing dataset for machine learning and pattern recognition," Mendeley Data, 2022, doi:10.17632/f45bkkt8pr.1.
3. S. Agarwal, A. Papasavva, G. Suarez-Tangil and M. Vasek, "Fishing for smishing: understanding SMS phishing infrastructure and strategies by mining public user reports," in Proc. ACM IMC, 2025, doi:10.1145/3730567.3764431.
4. V. Sanh, L. Debut, J. Chaumond and T. Wolf, "DistilBERT, a distilled version of BERT: smaller, faster, cheaper and lighter," arXiv:1910.01108, 2019.
5. N. Reimers and I. Gurevych, "Making monolingual sentence embeddings multilingual using knowledge distillation," in Proc. EMNLP, 2020.
6. W. Wang, F. Wei, L. Dong, H. Bao, N. Yang and M. Zhou, "MiniLM: deep self-attention distillation for task-agnostic compression of pre-trained transformers," in Proc. NeurIPS, 2020.
7. J. Platt, "Probabilistic outputs for support vector machines and comparisons to regularized likelihood methods," in Advances in Large Margin Classifiers, 1999.
8. C. Guo, G. Pleiss, Y. Sun and K. Q. Weinberger, "On calibration of modern neural networks," in Proc. ICML, 2017.
9. M. Mitchell et al., "Model cards for model reporting," in Proc. ACM FAT*, 2019.
10. G. Hinton, O. Vinyals and J. Dean, "Distilling the knowledge in a neural network," arXiv:1503.02531, 2015.
11. J. Brooke, "SUS: a quick and dirty usability scale," in Usability Evaluation in Industry, Taylor & Francis, 1996.
12. A. Bangor, P. Kortum and J. Miller, "Determining what individual SUS scores mean: adding an adjective rating scale," J. Usability Studies, vol. 4, no. 3, 2009.
