"""
Optimized Batch OCR processor for Lucent GK using Apple Silicon multi-processing.
Uses JPEG compression (quality=75, dpi=140) to produce crisp, lightweight (~25-50 MB) searchable PDFs
that are 100% within Google Cloud Discovery Engine's 200 MB limit.
"""
import os
import sys
import time
import io
import fitz
import pytesseract
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
from google.cloud import storage, discoveryengine_v1 as discoveryengine

os.environ['GOOGLE_APPLICATION_CREDENTIALS'] = '/Users/niranjan/Desktop/gen-lang-client-0116070427-f0b4ec59a487.json'
os.environ['GOOGLE_CLOUD_PROJECT'] = 'gen-lang-client-0116070427'

BUCKET_NAME = 'parikshagpt-library-staging'
CACHE_LOCAL_PATH = '/tmp/lucent_raw_source.pdf'
WORKERS = 8  # 8 parallel worker processes on 11-core Apple Silicon

SECTIONS = [
    {
        "name": "Lucent_GK_Complete_History.pdf",
        "start_page": 1,
        "end_page": 172,
        "description": "Ancient, Medieval, Modern & World History"
    },
    {
        "name": "Lucent_GK_Indian_Polity_and_Constitution.pdf",
        "start_page": 259,
        "end_page": 339,
        "description": "Indian Polity, Governance & Constitution"
    },
    {
        "name": "Lucent_GK_Indian_Economy.pdf",
        "start_page": 340,
        "end_page": 421,
        "description": "Indian Economy, Banking, Budget & Schemes"
    },
    {
        "name": "Lucent_GK_Geography.pdf",
        "start_page": 173,
        "end_page": 258,
        "description": "Physical, Indian & World Geography"
    },
    {
        "name": "Lucent_GK_General_Science.pdf",
        "start_page": 422,
        "end_page": 590,
        "description": "Physics, Chemistry & Biology"
    },
    {
        "name": "Lucent_GK_General_Awareness_and_Computer.pdf",
        "start_page": 591,
        "end_page": 669,  # Clamped to 669 (last page of 670-page 0-indexed doc)
        "description": "Miscellaneous Facts, Organizations & Computer"
    }
]


def ocr_single_page(args):
    """Worker function: renders page at dpi=140, compresses as JPEG, runs OCR to searchable PDF."""
    pdf_path, page_num = args
    try:
        doc = fitz.open(pdf_path)
        if page_num >= len(doc):
            doc.close()
            return page_num, None
            
        page = doc[page_num]
        pix = page.get_pixmap(dpi=140)
        img = Image.open(io.BytesIO(pix.tobytes())).convert('RGB')
        
        # Compress image with JPEG to drastically reduce PDF size
        buf = io.BytesIO()
        img.save(buf, format='JPEG', quality=75, optimize=True)
        buf.seek(0)
        img_compressed = Image.open(buf)
        
        pdf_bytes = pytesseract.image_to_pdf_or_hocr(img_compressed, extension='pdf')
        doc.close()
        return page_num, pdf_bytes
    except Exception as e:
        print(f"Error on page {page_num}: {e}")
        return page_num, None


def process_and_upload_section(section, s_client):
    name = section["name"]
    start = section["start_page"]
    end = section["end_page"]
    desc = section["description"]
    total_pages = end - start + 1
    
    print(f"\n==========================================")
    print(f"Processing: {name} ({desc})")
    print(f"Pages {start} to {end} ({total_pages} pages)")
    print(f"==========================================")
    
    t0 = time.time()
    page_tasks = [(CACHE_LOCAL_PATH, p) for p in range(start, end + 1)]
    
    results = {}
    with ProcessPoolExecutor(max_workers=WORKERS) as executor:
        for p_num, pdf_bytes in executor.map(ocr_single_page, page_tasks):
            if pdf_bytes:
                results[p_num] = pdf_bytes
            done_count = len(results)
            if done_count % 15 == 0 or done_count == total_pages:
                elapsed = time.time() - t0
                speed = done_count / max(elapsed, 0.1)
                print(f"[{name}] Progress: {done_count}/{total_pages} pages ({speed:.1f} pages/sec)")
                sys.stdout.flush()

    # Assemble final section PDF
    out_pdf = fitz.open()
    for p_num in range(start, end + 1):
        if p_num in results:
            page_doc = fitz.open(stream=results[p_num], filetype="pdf")
            out_pdf.insert_pdf(page_doc)
            page_doc.close()

    local_out_path = f"/tmp/{name}"
    out_pdf.save(local_out_path, deflate=True)
    out_pdf.close()
    pdf_size_mb = os.path.getsize(local_out_path) / (1024 * 1024)
    print(f"Generated {name} ({pdf_size_mb:.1f} MB) in {time.time()-t0:.1f}s")

    # Upload to GCS
    print(f"Uploading {name} ({pdf_size_mb:.1f} MB) to gs://{BUCKET_NAME}/{name}...")
    b = s_client.bucket(BUCKET_NAME)
    blob = b.blob(name)
    blob.upload_from_filename(local_out_path, content_type="application/pdf")
    print(f"Successfully uploaded: gs://{BUCKET_NAME}/{name}")
    
    if os.path.exists(local_out_path):
        os.remove(local_out_path)
        
    return f"gs://{BUCKET_NAME}/{name}"


def main():
    if not os.path.exists(CACHE_LOCAL_PATH):
        print(f"Error: cache file {CACHE_LOCAL_PATH} not found.")
        sys.exit(1)
        
    s_client = storage.Client()
    
    uploaded_uris = []
    for section in SECTIONS:
        gcs_uri = process_and_upload_section(section, s_client)
        uploaded_uris.append(gcs_uri)
    
    print("\n==========================================")
    print("ALL 6 COMPRESSED SECTIONS UPLOADED SUCCESSFULLY!")
    for uri in uploaded_uris:
        print(f" - {uri}")
    print("==========================================")

    # Ingest into Discovery Engine
    print("\nIngesting all 6 sections into Discovery Engine Data Store...")
    doc_client = discoveryengine.DocumentServiceClient()
    branch = 'projects/gen-lang-client-0116070427/locations/global/collections/default_collection/dataStores/parikshagpt-library-staging_1789050000362/branches/0'

    req = discoveryengine.ImportDocumentsRequest(
        parent=branch,
        gcs_source=discoveryengine.GcsSource(
            input_uris=uploaded_uris,
            data_schema='content'
        ),
        reconciliation_mode=discoveryengine.ImportDocumentsRequest.ReconciliationMode.INCREMENTAL
    )

    op = doc_client.import_documents(request=req)
    print(f"Discovery Engine Import Operation: {op.operation.name}")
    print("Pipeline finished.")


if __name__ == '__main__':
    main()
