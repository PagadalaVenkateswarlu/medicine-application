import base64
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image

from app.api import vision_scanner
from app.auth import AuthenticatedUser


class FakeDb:
    def __init__(self, notice_version="vision-v1"):
        self.notice_version = notice_version
        self.statements = []
        self.commits = 0

    def execute(self, statement, params=None):
        sql = str(statement)
        self.statements.append((sql, params))
        if "cdsco_recall_registry" in sql:
            return SimpleNamespace(mappings=lambda: SimpleNamespace(all=lambda: []))
        return SimpleNamespace(first=lambda: SimpleNamespace(notice_version=self.notice_version))

    def commit(self):
        self.commits += 1


def _png_data() -> str:
    output = BytesIO()
    Image.new("RGB", (2, 2), color=(0, 0, 0)).save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode("ascii")


def _body(image_base64=None):
    return vision_scanner.VisionScanInput(
        scan_type="blister_pack",
        media_type="image/png",
        image_base64=image_base64 or _png_data(),
        consent_notice_version="vision-v1",
    )


def test_synthetic_scanner_returns_explicit_non_extracted_fixture(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("VISION_SCANNER_MODE", "synthetic")
    monkeypatch.setattr(vision_scanner, "require_feature", lambda _name: None)
    monkeypatch.setattr(vision_scanner, "require_synthetic_test_identity", lambda _user: None)

    result = vision_scanner.scan_image(
        _body(),
        AuthenticatedUser(uid="customer-1", email="", name=None),
        FakeDb(),
    )

    assert result["status"] == "synthetic_preview"
    assert result["image_stored"] is False
    assert result["image_sent_to_provider"] is False
    assert "not derived from the uploaded image" in result["disclaimer"]
    assert result["mode"] == "synthetic_vlm"
    assert result["structured_extraction"]["confidence"] == 0.0


def test_local_ocr_returns_unverified_text_and_audits_without_provider(monkeypatch):
    db = FakeDb()
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("VISION_SCANNER_MODE", "local_ocr")
    monkeypatch.setattr(vision_scanner, "require_feature", lambda _name: None)
    monkeypatch.setattr(vision_scanner.shutil, "which", lambda _name: "/usr/bin/tesseract")
    monkeypatch.setattr(
        vision_scanner.subprocess,
        "run",
        lambda *_args, **_kwargs: SimpleNamespace(returncode=0, stdout=b"Example label 10 mg"),
    )

    result = vision_scanner.scan_image(
        _body(),
        AuthenticatedUser(uid="customer-1", email="", name=None),
        db,
    )

    assert result["status"] == "local_ocr"
    assert result["recognized_text"] == "Example label 10 mg"
    assert result["image_sent_to_provider"] is False
    assert db.commits == 1
    assert "vision_scanner.local_ocr_requested" in db.statements[-1][0]


def test_scanner_rejects_malformed_image_data(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("VISION_SCANNER_MODE", "synthetic")
    monkeypatch.setattr(vision_scanner, "require_feature", lambda _name: None)
    monkeypatch.setattr(vision_scanner, "require_synthetic_test_identity", lambda _user: None)

    with pytest.raises(HTTPException) as error:
        vision_scanner.scan_image(
            _body(base64.b64encode(b"not an image").decode("ascii")),
            AuthenticatedUser(uid="customer-1", email="", name=None),
            FakeDb(),
        )

    assert error.value.status_code == 422
