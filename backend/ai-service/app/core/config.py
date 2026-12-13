"""Service configuration, loaded from environment variables (and an optional .env file)."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_NAME = "ai-service"
SERVICE_VERSION = "1.0.0"
SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DETECTO_", env_file=".env", extra="ignore")

    env: str = "development"
    log_level: str = "INFO"

    # Shared secret the gateway sends in X-Internal-Token. Empty disables the check (dev only).
    internal_token: str = ""

    # Network lookups (DNS, RDAP, TLS, page fetch, threat feeds). Off => recorded as limitations.
    network_lookups: bool = True
    fetch_timeout_s: float = 5.0
    fetch_max_bytes: int = 1_000_000
    fetch_max_redirects: int = 5

    # Threat feeds (downloaded lists, matched locally: submitted URLs are never sent to them)
    feeds_enabled: bool = True
    feeds_refresh_hours: float = 6.0
    feeds_dir: Path = SERVICE_ROOT / "data" / "feeds"
    # URLhaus exports need a free abuse.ch Auth-Key (https://auth.abuse.ch/) since Oct 2026.
    abusech_auth_key: str = ""
    urlhaus_export_url: str = ""

    # Optional key-gated reputation sources (all off unless a key is supplied)
    google_safe_browsing_key: str = ""
    virustotal_key: str = ""
    abuseipdb_key: str = ""
    spamhaus_dbl: bool = False  # Spamhaus blocks queries made via public resolvers

    # Antivirus: host of a ClamAV daemon (clamd). Empty = off, and reports say so.
    clamav_host: str = ""
    clamav_port: int = 3310
    clamav_timeout_s: float = 20.0

    # Optional LLM explainer (only rephrases established findings)
    llm_provider: str = ""  # "" | "groq" | "ollama" | "openai_compatible"
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""
    llm_timeout_s: float = 8.0

    # Limits
    max_text_chars: int = 10_000
    max_file_bytes: int = 15 * 1024 * 1024
    max_archive_members: int = 20
    max_archive_total_bytes: int = 50 * 1024 * 1024
    max_archive_ratio: float = 100.0
    max_pdf_pages: int = 50
    max_image_pixels: int = 40_000_000
    parse_timeout_s: float = 45.0
    # Scanned PDFs: page 1 is OCR'd during extraction; pages 2..N each get their own isolated
    # parse, stopping once the total OCR time passes the budget.
    max_ocr_pages: int = 3
    ocr_total_budget_s: float = 90.0
    # Identical submissions within this window reuse the earlier report (0 disables).
    result_cache_ttl_s: float = 1800.0

    models_dir: Path = SERVICE_ROOT / "models"


@lru_cache
def get_settings() -> Settings:
    return Settings()
