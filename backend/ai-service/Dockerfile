FROM python:3.11-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Tesseract is the OCR engine in containers (RapidOCR is the pip-only alternative for Windows dev).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app
COPY training ./training

# Train the text model at build time from the public dataset (artifacts are not committed).
# If the download fails the service still starts and reports "rules only" as a limitation.
RUN mkdir -p models data/raw \
 && (python training/download_data.py && python training/train_text_model.py --quick \
     || echo "WARNING: text model not trained; service will run with rules only")
# Fraud model: the released bundle if reachable (checksum pinned), else train the baseline here.
COPY scripts ./scripts
RUN python scripts/download_fraud_model.py \
 || python training/train_fraud_model.py baseline \
 || echo "WARNING: no fraud model; reports will have no fraud probability"

RUN useradd --create-home --uid 10001 detecto && chown -R detecto /app
USER detecto

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).status == 200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
