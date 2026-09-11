# Google Cloud Setup — AI Knowledge Layer (Staging)

This document outlines the architecture, setup, bucket hierarchy, and configuration required to run the **ParikshaGPT AI Knowledge Layer** using **Google Cloud Storage (GCS)**, **Vertex AI Search (Discovery Engine)**, and the **Gemini Enterprise Agent Platform**.

---

## 1. Architecture Overview

```
[ Aspirant Client / Web UI ]
            │
            ▼
[ FastAPI Backend on Render ]
    │                      │
    ▼                      ▼
[ Vertex AI Search ]    [ Vertex AI Gemini ]
  (Discovery Engine)      (GenerativeModel)
            │                      │
            ▼                      │
[ GCS Knowledge Library ]          │
(parikshagpt-library-staging)      │
            │                      │
            └─────────► Grounded Response ◄─────────┘
```

- **Database**: Supabase (PostgreSQL) continues to handle users, questions, sessions, attempts, and subscriptions.
- **Auth**: Supabase and Firebase Auth remain untouched.
- **AI Knowledge Layer**: A modular, decoupled service mounted under `/ai` that performs semantic search over verified civil services reference material and grounds Gemini responses.

---

## 2. Required Google Cloud APIs

In your Google Cloud Console for the target project (or via `gcloud`), enable the following APIs:

```bash
gcloud services enable \
  aiplatform.googleapis.com \
  discoveryengine.googleapis.com \
  storage.googleapis.com
```

| API Name | Service Identifier | Purpose |
|----------|-------------------|---------|
| **Vertex AI API** | `aiplatform.googleapis.com` | Powers Gemini models (`gemini-1.5-flash`, `gemini-1.5-pro`) via Vertex AI. |
| **Discovery Engine API** | `discoveryengine.googleapis.com` | Powers Vertex AI Search / Agent Builder over unstructured documents in Cloud Storage. |
| **Cloud Storage API** | `storage.googleapis.com` | Hosts verified NCERT, standard reference books, and curriculum documents. |

---

## 3. Google Cloud Storage (GCS) Hierarchy

Create the staging bucket:
```bash
gcloud storage buckets create gs://parikshagpt-library-staging \
  --location=asia-south1 \
  --uniform-bucket-level-access
```

### Bucket Directory Structure
```
gs://parikshagpt-library-staging/
├── ncert/
│   ├── class-06-12-history/
│   │   ├── our-pasts-class-6.pdf
│   │   ├── our-pasts-class-7.pdf
│   │   ├── themes-in-indian-history-part-1.pdf
│   │   ├── themes-in-indian-history-part-2.pdf
│   │   └── themes-in-indian-history-part-3.pdf
│   ├── class-06-12-geography/
│   ├── class-06-12-polity/
│   ├── class-09-12-economics/
│   └── class-06-10-science/
├── reference-books/
│   ├── polity/
│   │   └── indian-polity-standard-handbook.pdf
│   ├── modern-history/
│   │   └── brief-history-of-modern-india.pdf
│   ├── economy/
│   │   └── indian-economy-key-concepts.pdf
│   └── environment/
│       └── ecology-and-environment-notes.pdf
├── syllabus-and-guidelines/
│   ├── upsc-cse-prelims-syllabus.pdf
│   ├── appsc-group-1-syllabus.pdf
│   ├── tspsc-group-1-syllabus.pdf
│   └── police-si-mains-guidelines.pdf
├── verified-keys-and-explanations/
│   ├── upsc-prelims-official-keys/
│   ├── appsc-official-keys/
│   └── tspsc-official-keys/
└── current-affairs/
    └── monthly-compilations-2024-2025/
```

---

## 4. Discovery Engine (Vertex AI Search) Setup

1. In Google Cloud Console, navigate to **Agent Builder** (or **Vertex AI Search and Conversation**).
2. Click **Apps** → **Create App** → Select **Search**.
3. Configure the search app:
   - **Tier**: Standard or Enterprise (Enterprise includes grounding and advanced summaries).
   - **App Name**: `parikshagpt-knowledge-staging`
   - **Data Store**: Click **Create Data Store** → Select **Cloud Storage**.
   - **GCS URI**: `gs://parikshagpt-library-staging/*`
   - **Type of data**: `Unstructured documents (PDF, HTML, TXT)`.
   - **Data Store ID**: Set to `parikshagpt-library-staging` (matches default in router).
   - **Location**: `global`
4. Wait for indexing to complete. Once indexed, the documents will be searchable with semantic embeddings and snippet generation.

---

## 5. Render Dashboard Environment Variables

In your Render service dashboard (under **Environment**), configure the following environment variables:

```ini
# Google Cloud Project & Location
GOOGLE_CLOUD_PROJECT_ID="your-gcp-project-id"
GOOGLE_CLOUD_LOCATION="global"
VERTEX_AI_LOCATION="us-central1"

# Discovery Engine / Vertex AI Search
DISCOVERY_ENGINE_DATA_STORE_ID="parikshagpt-library-staging_1789050000362"
DISCOVERY_ENGINE_SERVING_CONFIG="default_config"

# Gemini Model Selection
GEMINI_MODEL_NAME="gemini-1.5-flash"

# Credentials (Render Secret File or Service Account Key)
# Set GOOGLE_APPLICATION_CREDENTIALS to the secret file path configured in Render
GOOGLE_APPLICATION_CREDENTIALS="/etc/secrets/gcp-sa-key.json"
```

### Safety & Credentials Rule
> [!IMPORTANT]
> **NEVER commit any `.json` service account key to git.**
> In Render, use **Secret Files** to upload `gcp-sa-key.json` securely at `/etc/secrets/gcp-sa-key.json` and reference it via the `GOOGLE_APPLICATION_CREDENTIALS` environment variable.

---

## 6. Endpoints Available in `/ai` Router

Once deployed, the following endpoints are available:

### 1. `GET /ai/status`
Health check for the knowledge layer.
```json
{
  "status": "healthy",
  "service": "AI Knowledge Layer",
  "project_configured": true,
  "location": "global",
  "vertex_location": "us-central1",
  "data_store_id": "parikshagpt-library-staging",
  "gemini_model": "gemini-1.5-flash"
}
```

### 2. `POST /ai/tutor`
Direct AI tutor queries using Gemini on Vertex AI.
```bash
curl -X POST "https://your-api.onrender.com/ai/tutor" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Explain the difference between Article 32 and Article 226 for UPSC Prelims.",
    "context": "Indian Constitution, Fundamental Rights vs High Court jurisdiction"
  }'
```

### 3. `POST /ai/search`
Semantic search across the `parikshagpt-library-staging` document repository via Discovery Engine.
```bash
curl -X POST "https://your-api.onrender.com/ai/search" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Regulating Act of 1773 provisions",
    "page_size": 3
  }'
```

### 4. `POST /ai/grounded-tutor`
Retrieves relevant documents from Discovery Engine and generates a grounded response with citations.
```bash
curl -X POST "https://your-api.onrender.com/ai/grounded-tutor" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Which statements about the Regulating Act of 1773 are correct?",
    "exam_context": "UPSC Prelims History",
    "max_sources": 3
  }'
```

---

## 5. Render Staging Environment Variables

Add these to your **Render Dashboard → Environment Variables**:

| Variable Name | Value | Purpose |
| :--- | :--- | :--- |
| `GOOGLE_CLOUD_PROJECT_ID` | `gen-lang-client-0116070427` | GCP Project ID |
| `GOOGLE_CLOUD_LOCATION` | `global` | Location of Search App / Engine |
| `DISCOVERY_ENGINE_DATA_STORE_ID` | `parikshagpt-library-staging_1789050000362` | Data Store ID |
| `DISCOVERY_ENGINE_ENGINE_ID` | `parikshagpt-knowledge-stag_1789050169025` | Vertex AI Search Engine / App ID |
| `VERTEX_AI_LOCATION` | `us-central1` | Vertex AI Gemini region |
| `GEMINI_MODEL_NAME` | `gemini-1.5-flash` | Gemini generative model |

