# pyrefly: ignore [missing-import]
from pydantic import BaseModel
from typing import List

class LatencyMetrics(BaseModel):
    stt_ms: float
    embedding_ms: float
    retrieval_ms: float
    generation_ms: float
    total_ms: float

class SourceInfo(BaseModel):
    text: str
    score: float
    strategy: str

class RAGResponse(BaseModel):
    transcript: str
    answer: str
    grounded: bool
    sources: List[SourceInfo]
    latency: LatencyMetrics
