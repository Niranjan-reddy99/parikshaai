import os
from pathlib import Path

import requests


def reprocess_aee():
    url = os.getenv("ADMIN_UPLOAD_URL", "http://127.0.0.1:8000/admin/upload-pdf")
    pdf_path = os.getenv("AEE_CBT_PDF_PATH")
    admin_key = os.getenv("ADMIN_API_KEY")

    if not admin_key:
        print("ADMIN_API_KEY is required to call the admin upload endpoint.")
        return

    if not pdf_path:
        print("AEE_CBT_PDF_PATH is required and should point to the source PDF.")
        return

    pdf = Path(pdf_path).expanduser()
    if not pdf.exists():
        print(f"PDF file not found at {pdf}")
        return

    print(f"Uploading {pdf} to reprocess TSPSC AEE CIVIL GS 2 using the CBT pipeline...")

    headers = {"x-admin-key": admin_key}
    data = {
        "exam_name": "TSPSC AEE CIVIL GS 2",
        "exam_year": "2023",
        "is_cbt": "true",
        "force_replace": "true",
        "clear_cache": "true",
        "expected_count": "150"
    }
    
    try:
        with pdf.open("rb") as handle:
            files = {
                "file": (pdf.name, handle, "application/pdf")
            }
            response = requests.post(url, headers=headers, files=files, data=data, timeout=120)
        print(f"Response Status: {response.status_code}")
        print(f"Response Content: {response.text}")
    except Exception as e:
        print(f"Request failed: {e}")


if __name__ == "__main__":
    reprocess_aee()
