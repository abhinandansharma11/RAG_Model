import os
import time
import pickle
# pyrefly: ignore [missing-import]
import faiss
import requests
# pyrefly: ignore [missing-import]
import numpy as np
# pyrefly: ignore [missing-import]
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query
# pyrefly: ignore [missing-import]
from fastapi.middleware.cors import CORSMiddleware
# pyrefly: ignore [missing-import]
from sentence_transformers import SentenceTransformer
# pyrefly: ignore [missing-import]
from groq import Groq
# pyrefly: ignore [missing-import]
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type
# pyrefly: ignore [missing-import]
from dotenv import load_dotenv
# pyrefly: ignore [missing-import]
from .schemas import RAGResponse, SourceInfo, LatencyMetrics

load_dotenv()

app = FastAPI(title="Voice-Enabled RAG Backend")

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-large")
GUARDRAIL_THRESHOLD = float(os.getenv("GUARDRAIL_THRESHOLD", "0.65"))
DATA_DIR = os.getenv("DATA_DIR", "data")

# Global state
indices = {}
metadata_stores = {}
embedder = None
groq_client = None

@app.on_event("startup")
async def startup_event():
    global embedder, groq_client
    print("Loading embedding model...")
    embedder = SentenceTransformer(EMBEDDING_MODEL)
    
    if GROQ_API_KEY:
        groq_client = Groq(api_key=GROQ_API_KEY)
        
    strategies = ["fixed", "semantic", "metadata"]
    for strategy in strategies:
        index_path = os.path.join(DATA_DIR, f"index_{strategy}.faiss")
        meta_path = os.path.join(DATA_DIR, f"meta_{strategy}.pkl")
        
        if os.path.exists(index_path) and os.path.exists(meta_path):
            print(f"Loading {strategy} index...")
            indices[strategy] = faiss.read_index(index_path)
            with open(meta_path, "rb") as f:
                metadata_stores[strategy] = pickle.load(f)
        else:
            print(f"WARNING: Index files for {strategy} not found.")

@retry(
    stop=stop_after_attempt(3), 
    wait=wait_exponential(multiplier=1, min=1, max=10),
    retry=retry_if_exception_type(requests.exceptions.RequestException)
)
def transcribe_audio(file_bytes: bytes, filename: str) -> str:
    if not SARVAM_API_KEY:
        raise ValueError("SARVAM_API_KEY is not set")
    
    url = "https://api.sarvam.ai/speech-to-text"
    headers = {"api-subscription-key": SARVAM_API_KEY}
    
    files = {"file": (filename, file_bytes, "audio/wav")}
    data = {"model": "saaras:v3"}
    
    response = requests.post(url, headers=headers, files=files, data=data, timeout=30)
    response.raise_for_status()
    
    return response.json().get("transcript", "")

@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=10)
)
def generate_answer(query: str, context: str) -> str:
    if not groq_client:
        raise ValueError("GROQ_API_KEY is not set")
        
    system_prompt = (
        "You are an AI assistant answering questions based ONLY on the provided context. "
        "If the context does not contain enough information to answer the query, "
        "reply EXACTLY with: 'I don't have enough grounded information to answer that'."
    )
    
    user_prompt = f"Context:\n{context}\n\nQuery:\n{query}"
    
    response = groq_client.chat.completions.create(
        model=os.getenv("GENERATION_MODEL", "llama-3.1-8b-instant"),
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        temperature=0.1,
        max_tokens=512,
    )
    return response.choices[0].message.content

@app.post("/ask", response_model=RAGResponse)
async def ask_question(
    audio: UploadFile = File(...),
    strategy: str = Query("semantic", enum=["fixed", "semantic", "metadata"])
):
    if strategy not in indices:
        raise HTTPException(status_code=400, detail=f"Index for strategy '{strategy}' is not loaded.")
        
    total_start = time.perf_counter()
    
    # 1. Speech to Text
    stt_start = time.perf_counter()
    audio_bytes = await audio.read()
    try:
        transcript = transcribe_audio(audio_bytes, audio.filename)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"STT failed: {str(e)}")
    stt_ms = (time.perf_counter() - stt_start) * 1000
    
    if not transcript or len(transcript.strip()) < 2:
        raise HTTPException(status_code=400, detail="Transcript is empty or unintelligible.")
        
    # 2. Embedding
    embed_start = time.perf_counter()
    prefix = "query: " if "e5" in EMBEDDING_MODEL.lower() else ""
    query_text = f"{prefix}{transcript}"
    
    query_vector = embedder.encode([query_text], normalize_embeddings=True)
    embed_ms = (time.perf_counter() - embed_start) * 1000
    
    # 3. Retrieval
    retrieval_start = time.perf_counter()
    index = indices[strategy]
    meta_store = metadata_stores[strategy]
    
    k = 5
    scores, indices_result = index.search(np.array(query_vector).astype("float32"), k)
    
    sources = []
    top_score = 0.0
    
    if len(indices_result[0]) > 0:
        top_score = float(scores[0][0])
        for i, idx in enumerate(indices_result[0]):
            if idx != -1:
                meta = meta_store[idx]
                sources.append(SourceInfo(
                    text=meta["text"],
                    score=float(scores[0][i]),
                    strategy=strategy
                ))
    retrieval_ms = (time.perf_counter() - retrieval_start) * 1000
    
    # 4. Guardrail & Generation
    gen_start = time.perf_counter()
    answer = ""
    grounded = False
    
    if top_score < GUARDRAIL_THRESHOLD:
        answer = "I don't have enough grounded information to answer that."
    else:
        context = "\n\n".join([s.text for s in sources])
        try:
            answer = generate_answer(transcript, context)
            grounded = answer.strip() != "I don't have enough grounded information to answer that."
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")
            
    gen_ms = (time.perf_counter() - gen_start) * 1000
    total_ms = (time.perf_counter() - total_start) * 1000
    
    metrics = LatencyMetrics(
        stt_ms=stt_ms,
        embedding_ms=embed_ms,
        retrieval_ms=retrieval_ms,
        generation_ms=gen_ms,
        total_ms=total_ms
    )
    
    return RAGResponse(
        transcript=transcript,
        answer=answer,
        grounded=grounded,
        sources=sources,
        latency=metrics
    )
