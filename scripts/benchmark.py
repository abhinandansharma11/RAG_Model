import os
import time
import json
# pyrefly: ignore [missing-import]
import faiss
import pickle
import numpy as np
# pyrefly: ignore [missing-import]
import pandas as pd
# pyrefly: ignore [missing-import]
from datasets import load_dataset
# pyrefly: ignore [missing-import]
from sentence_transformers import SentenceTransformer
# pyrefly: ignore [missing-import]
from groq import Groq
# pyrefly: ignore [missing-import]
from dotenv import load_dotenv

load_dotenv()

DATA_DIR = os.getenv("DATA_DIR", "data")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-large")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

def load_resources(strategy="semantic"):
    print(f"Loading embedding model: {EMBEDDING_MODEL}...")
    embedder = SentenceTransformer(EMBEDDING_MODEL)
    
    print(f"Loading FAISS index for {strategy}...")
    index = faiss.read_index(os.path.join(DATA_DIR, f"index_{strategy}.faiss"))
    with open(os.path.join(DATA_DIR, f"meta_{strategy}.pkl"), "rb") as f:
        meta_store = pickle.load(f)
        
    groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None
    
    return embedder, index, meta_store, groq_client

def get_test_queries(num_queries=50):
    print(f"Fetching {num_queries} sample queries from ai4bharat/MSMARCO-XI...")
    dataset = load_dataset("ai4bharat/MSMARCO-XI", "default", split="train")
    queries = []
    for example in dataset:
        q = example.get("query", "")
        if q and q.strip():
            queries.append(q.strip())
        if len(queries) >= num_queries:
            break
    return queries

def run_benchmark():
    embedder, index, meta_store, groq_client = load_resources()
    queries = get_test_queries(50)
    
    if not groq_client:
        print("WARNING: GROQ_API_KEY not set. Will skip LLM generation step.")
    
    print(f"\nRunning benchmark on {len(queries)} queries...")
    results = []
    
    prefix = "query: " if "e5" in EMBEDDING_MODEL.lower() else ""
    
    for i, query in enumerate(queries):
        metrics = {}
        
        # 1. Embed
        t0 = time.perf_counter()
        query_text = f"{prefix}{query}"
        query_vector = embedder.encode([query_text], normalize_embeddings=True)
        metrics["embed_ms"] = (time.perf_counter() - t0) * 1000
        
        # 2. Retrieve
        t1 = time.perf_counter()
        k = 5
        scores, indices = index.search(np.array(query_vector).astype("float32"), k)
        context_chunks = []
        if len(indices[0]) > 0:
            for idx in indices[0]:
                if idx != -1:
                    context_chunks.append(meta_store[idx]["text"])
        metrics["retrieve_ms"] = (time.perf_counter() - t1) * 1000
        
        # 3. Generate
        metrics["generate_ms"] = 0.0
        if groq_client and context_chunks:
            t2 = time.perf_counter()
            context = "\n\n".join(context_chunks)
            try:
                groq_client.chat.completions.create(
                    model=os.getenv("GENERATION_MODEL", "llama-3.1-8b-instant"),
                    messages=[
                        {"role": "system", "content": "Answer based ONLY on context. If not enough info, say 'I don't have enough grounded information to answer that'."},
                        {"role": "user", "content": f"Context:\n{context}\n\nQuery:\n{query}"}
                    ],
                    temperature=0.1,
                    max_tokens=512,
                )
            except Exception as e:
                pass
            metrics["generate_ms"] = (time.perf_counter() - t2) * 1000
            
        metrics["total_ms"] = metrics["embed_ms"] + metrics["retrieve_ms"] + metrics["generate_ms"]
        results.append(metrics)
        
        if (i+1) % 10 == 0:
            print(f"Processed {i+1}/{len(queries)} queries")
            
    df = pd.DataFrame(results)
    
    summary = {
        "Stage": ["Embedding", "Retrieval", "Generation", "Total Pipeline"],
        "P50 (ms)": [df["embed_ms"].median(), df["retrieve_ms"].median(), df["generate_ms"].median(), df["total_ms"].median()],
        "P70 (ms)": [df["embed_ms"].quantile(0.7), df["retrieve_ms"].quantile(0.7), df["generate_ms"].quantile(0.7), df["total_ms"].quantile(0.7)],
        "Max (ms)": [df["embed_ms"].max(), df["retrieve_ms"].max(), df["generate_ms"].max(), df["total_ms"].max()],
    }
    
    summary_df = pd.DataFrame(summary)
    
    print("\n=== Benchmark Summary ===")
    print(summary_df.to_markdown(index=False, float_format="%.2f"))
    
    summary_df.to_csv("benchmark_results.csv", index=False)
    with open("benchmark_results.json", "w") as f:
        json.dump(summary_df.to_dict(orient="records"), f, indent=2)
        
    print("\nResults saved to benchmark_results.csv and benchmark_results.json")

if __name__ == "__main__":
    run_benchmark()
