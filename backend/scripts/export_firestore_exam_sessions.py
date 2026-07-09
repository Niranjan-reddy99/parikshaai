#!/usr/bin/env python3
"""Create a local, read-only JSON backup of Firestore exam_sessions."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import firebase_admin
from firebase_admin import credentials, firestore


BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_CREDENTIALS = BACKEND_DIR / "secrets" / "firebase-service-account.json"
DEFAULT_BACKUP_DIR = BACKEND_DIR / "backups" / "firestore"
DEFAULT_DATABASE_ID = "ai-studio-5cd61f3f-7182-4025-9aa7-b351b8650884"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Read every document from Firestore exam_sessions and write an "
            "offline JSON backup. This script never writes to Firestore."
        )
    )
    parser.add_argument("--credentials", type=Path, default=DEFAULT_CREDENTIALS)
    parser.add_argument(
        "--database-id",
        default=os.getenv("FIRESTORE_DATABASE_ID", DEFAULT_DATABASE_ID),
    )
    parser.add_argument("--collection", default="exam_sessions")
    parser.add_argument("--output", type=Path)
    return parser.parse_args()


def json_safe(value: Any) -> Any:
    """Convert Firestore-specific values into JSON-friendly values."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, bytes):
        return {"__type__": "bytes", "base64": base64.b64encode(value).decode("ascii")}
    if isinstance(value, dict):
        return {str(key): json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]
    if hasattr(value, "latitude") and hasattr(value, "longitude"):
        return {
            "__type__": "geopoint",
            "latitude": value.latitude,
            "longitude": value.longitude,
        }
    if hasattr(value, "path"):
        return {"__type__": "document_reference", "path": str(value.path)}
    raise TypeError(f"Unsupported Firestore value: {type(value).__name__}")


def make_firestore_client(app, database_id: str):
    try:
        return firestore.client(app=app, database_id=database_id)
    except TypeError:
        return firestore.client(app=app, database=database_id)


def main() -> int:
    args = parse_args()
    credentials_path = args.credentials.expanduser().resolve()
    if not credentials_path.is_file():
        print(f"ERROR: credential file not found: {credentials_path}", file=sys.stderr)
        return 2

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    output_path = (
        args.output.expanduser().resolve()
        if args.output
        else DEFAULT_BACKUP_DIR / f"{args.collection}_{timestamp}.json"
    )
    output_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)

    credential = credentials.Certificate(str(credentials_path))
    project_id = credential.project_id
    if not project_id:
        print("ERROR: project_id is missing from the service-account file", file=sys.stderr)
        return 2

    app = firebase_admin.initialize_app(
        credential,
        options={"projectId": project_id},
        name=f"exam-session-export-{timestamp}",
    )
    try:
        db = make_firestore_client(app, args.database_id)
        documents = [
            {
                "firestoreDocumentId": snapshot.id,
                "data": json_safe(snapshot.to_dict() or {}),
            }
            for snapshot in db.collection(args.collection).stream()
        ]
        documents.sort(key=lambda item: item["firestoreDocumentId"])
        payload = {
            "schemaVersion": 1,
            "exportedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "projectId": project_id,
            "databaseId": args.database_id,
            "collection": args.collection,
            "documentCount": len(documents),
            "documents": documents,
        }
        encoded = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        temporary_path = output_path.with_suffix(output_path.suffix + ".tmp")
        with temporary_path.open("wb") as backup_file:
            backup_file.write(encoded)
            backup_file.flush()
            os.fsync(backup_file.fileno())
        os.chmod(temporary_path, 0o600)
        temporary_path.replace(output_path)

        print("Firestore export completed successfully")
        print(f"Project: {project_id}")
        print(f"Database: {args.database_id}")
        print(f"Collection: {args.collection}")
        print(f"Documents: {len(documents)}")
        print(f"Backup: {output_path}")
        print(f"Size: {len(encoded)} bytes")
        print(f"SHA-256: {hashlib.sha256(encoded).hexdigest()}")
        return 0
    except Exception as exc:
        print(f"ERROR: export failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    finally:
        firebase_admin.delete_app(app)


if __name__ == "__main__":
    raise SystemExit(main())
