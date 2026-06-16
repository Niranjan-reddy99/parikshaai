import os
import requests

def reprocess_aee():
    url = "http://127.0.0.1:8000/admin/upload-pdf"
    pdf_path = "/Users/niranjan/Downloads/AEE CIVIL GS 21-05-2023.pdf"
    
    if not os.path.exists(pdf_path):
        print(f"❌ PDF file not found at {pdf_path}")
        return

    print(f"🚀 Uploading {pdf_path} to reprocess TSPSC AEE CIVIL GS 2 using the CBT pipeline...")
    
    headers = {
        "x-admin-key": "upsc-admin-secret-2024"
    }
    
    files = {
        "file": (os.path.basename(pdf_path), open(pdf_path, "rb"), "application/pdf")
    }
    
    data = {
        "exam_name": "TSPSC AEE CIVIL GS 2",
        "exam_year": "2023",
        "is_cbt": "true",
        "force_replace": "true",
        "clear_cache": "true",
        "expected_count": "150"
    }
    
    try:
        response = requests.post(url, headers=headers, files=files, data=data)
        print(f"Response Status: {response.status_code}")
        print(f"Response Content: {response.text}")
    except Exception as e:
        print(f"❌ Request failed: {e}")

if __name__ == "__main__":
    reprocess_aee()
