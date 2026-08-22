# Voice-Enabled RAG System

A FastAPI backend for a multilingual Voice-Enabled RAG system, built for a hackathon.

## Features
- Speech-to-text via Sarvam AI API for optimal Indic language support.
- Local multilingual embeddings using `intfloat/multilingual-e5-large`.
- Fast local vector search using FAISS.
- Offline indexing of Hugging Face dataset `ai4bharat/MSMARCO-XI`.
- Generation using Groq's low-latency `llama-3.1-8b-instant`.
- Three chunking strategies for comparison.
- Guardrails to prevent hallucinations when context is insufficient.

## Setup

1. Create a virtual environment and install dependencies:
```bash
python -m venv venv
# Windows: venv\Scripts\activate
# Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
```

2. Configure environment variables:
Copy `.env.example` to `.env` and fill in your actual API keys.
```bash
cp .env.example .env
```

## Running the Pipeline

### 1. Build the Index (Offline)
This script downloads a subset of the dataset and builds three separate FAISS indices for comparison.
```bash
python scripts/build_index.py
```

### 2. Run the Server
Start the FastAPI application.
```bash
uvicorn app.main:app --reload
```

### 3. Run Benchmark (Optional)
Run the automated latency and accuracy benchmarks.
```bash
python scripts/benchmark.py
```

## Deployment
A `Dockerfile` is provided for easy deployment to services like Railway, Render, or AWS AppRunner. Ensure you provide the `.env` variables in your platform's configuration panel.
