import os
import time
import pickle
import numpy as np
# pyrefly: ignore [missing-import]
import faiss
# pyrefly: ignore [missing-import]
from datasets import load_dataset
# pyrefly: ignore [missing-import]
from sentence_transformers import SentenceTransformer
# pyrefly: ignore [missing-import]
from langchain_text_splitters import RecursiveCharacterTextSplitter
# pyrefly: ignore [missing-import]
from dotenv import load_dotenv

load_dotenv()

DATA_DIR = os.getenv("DATA_DIR", "data")
os.makedirs(DATA_DIR, exist_ok=True)
SUBSET_SIZE = int(os.getenv("INDEX_SUBSET_SIZE", 5000))
MODEL_NAME = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-large")

def extract_passages(dataset):
    print(f"Extracting passages from the first {SUBSET_SIZE} examples...")
    corpus = []
    metadata_list = []
    count = 0
    
    for i, example in enumerate(dataset):
        if count >= SUBSET_SIZE:
            break
        
        query_id = example.get("query_id", str(i))
        passages = example.get("passages", [])
        
        # Sometimes passages are nested lists of dicts
        # Let's extract texts robustly
        for p in passages:
            if isinstance(p, dict):
                # msmarco format: {"is_selected": 0, "passage_text": "...", ...}
                text = p.get("passage_text", p.get("text", ""))
            else:
                text = str(p)
                
            if text and text.strip():
                corpus.append(text.strip())
                metadata_list.append({"query_id": query_id, "source_idx": i})
        count += 1
        
    return corpus, metadata_list

def build_indices():
    start_total = time.perf_counter()
    print("Loading dataset 'ai4bharat/MSMARCO-XI' (streaming)...")
    dataset = load_dataset("ai4bharat/MSMARCO-XI", "default", split="train", streaming=True)
    
    corpus, raw_metadata = extract_passages(dataset)
    print(f"Extracted {len(corpus)} total raw passages.")
    
    print(f"Loading embedding model: {MODEL_NAME}")
    model = SentenceTransformer(MODEL_NAME)
    
    # 1. Fixed-size chunking
    print("Applying Fixed-size Chunking (256 chars/tokens roughly, 50 overlap)...")
    fixed_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1024, # characters (~256 tokens roughly)
        chunk_overlap=200,
        separators=[""] # force fixed splitting
    )
    
    # 2. Semantic chunking
    print("Applying Semantic Chunking...")
    semantic_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1024,
        chunk_overlap=200,
        separators=["\n\n", "\n", ".", " ", ""]
    )
    
    strategies = {
        "fixed": fixed_splitter,
        "semantic": semantic_splitter,
        "metadata": semantic_splitter # Same chunking, but we'll inject richer metadata
    }
    
    for strategy_name, splitter in strategies.items():
        print(f"\n--- Processing Strategy: {strategy_name} ---")
        strat_start = time.perf_counter()
        
        chunks = []
        chunk_metadata = []
        
        for idx, text in enumerate(corpus):
            splits = splitter.split_text(text)
            for split in splits:
                chunks.append(split)
                # Base metadata
                meta = {"strategy": strategy_name, "text": split}
                if strategy_name == "metadata":
                    meta.update(raw_metadata[idx])
                    meta["language"] = "hi"
                chunk_metadata.append(meta)
                
        print(f"Total chunks for {strategy_name}: {len(chunks)}")
        
        # e5 models typically require "passage: " prefix for indexing
        if "e5" in MODEL_NAME.lower():
            texts_to_embed = [f"passage: {c}" for c in chunks]
        else:
            texts_to_embed = chunks
            
        print("Embedding chunks...")
        embed_start = time.perf_counter()
        embeddings = model.encode(texts_to_embed, batch_size=32, show_progress_bar=True, normalize_embeddings=True)
        print(f"Embedding took {time.perf_counter() - embed_start:.2f}s")
        
        print("Building FAISS index...")
        dim = embeddings.shape[1]
        index = faiss.IndexFlatIP(dim) # Cosine similarity (Inner Product with normalized vectors)
        index.add(np.array(embeddings).astype("float32"))
        
        faiss.write_index(index, os.path.join(DATA_DIR, f"index_{strategy_name}.faiss"))
        with open(os.path.join(DATA_DIR, f"meta_{strategy_name}.pkl"), "wb") as f:
            pickle.dump(chunk_metadata, f)
            
        print(f"Strategy {strategy_name} finished in {time.perf_counter() - strat_start:.2f}s")
        
    print(f"\nAll indexing complete in {time.perf_counter() - start_total:.2f}s")

if __name__ == "__main__":
    build_indices()
