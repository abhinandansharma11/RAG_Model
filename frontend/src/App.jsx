import React, { useState, useRef } from 'react'

function App() {
  const [isRecording, setIsRecording] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [loadingStatus, setLoadingStatus] = useState("")
  const [error, setError] = useState(null)
  
  // State for the response
  const [transcript, setTranscript] = useState(null)
  const [answer, setAnswer] = useState(null)
  const [sources, setSources] = useState([])
  const [showSources, setShowSources] = useState(false)
  const [latency, setLatency] = useState(null)

  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])

  const askBackend = async (audioBlob) => {
    setIsProcessing(true)
    setError(null)
    
    const statuses = ["listening", "thinking", "retrieving", "generating"]
    let i = 0
    setLoadingStatus(statuses[i])
    const interval = setInterval(() => {
      i = (i + 1) % statuses.length
      setLoadingStatus(statuses[i])
    }, 800)

    try {
      const formData = new FormData()
      formData.append("audio", audioBlob, "recording.webm")

      const response = await fetch("http://localhost:8000/ask?strategy=semantic", {
        method: "POST",
        body: formData,
      })

      if (!response.ok) {
        let message = `Request failed with status ${response.status}`
        try {
          const errorData = await response.json()
          message = errorData.detail || message
        } catch {
          // Keep the status message when the backend does not return JSON.
        }
        throw new Error(message)
      }

      const data = await response.json()
      
      setTranscript(data.transcript)
      setAnswer(data.answer)
      setSources(data.sources || [])
      setLatency(data.latency)
      setShowSources(false)
    } catch (err) {
      console.error(err)
      setError(err.message || "Backend request failed.")
    } finally {
      clearInterval(interval)
      setIsProcessing(false)
      setLoadingStatus("")
    }
  }

  const handleRecordClick = async () => {
    if (isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        mediaRecorderRef.current = new MediaRecorder(stream)
        audioChunksRef.current = []

        mediaRecorderRef.current.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data)
          }
        }

        mediaRecorderRef.current.onstop = () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' })
          
          setTranscript(null)
          setAnswer(null)
          setSources([])
          setLatency(null)
          
          askBackend(audioBlob)
          
          stream.getTracks().forEach(track => track.stop())
        }

        mediaRecorderRef.current.start()
        setIsRecording(true)
      } catch (err) {
        console.error("Error accessing microphone:", err)
        alert("Microphone access is required to ask a question.")
      }
    }
  }

  return (
    <div className="min-h-screen bg-forest flex flex-col items-center relative pb-32 font-sans selection:bg-coral selection:text-forest">
      {/* Subtle tropical/hacker background elements */}
      <div className="fixed inset-0 opacity-10 pointer-events-none overflow-hidden">
        <div className="absolute top-10 left-10 w-48 h-48 md:w-64 md:h-64 border border-dotted border-cream rounded-full"></div>
        <div className="absolute bottom-20 right-10 md:right-20 w-72 h-72 md:w-96 md:h-96 border border-dashed border-coral rounded-full"></div>
        <div className="absolute inset-0 bg-[linear-gradient(rgba(250,243,224,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(250,243,224,0.05)_1px,transparent_1px)] bg-[size:40px_40px] mix-blend-overlay"></div>
      </div>

      {/* Hero Content */}
      <header className="z-10 flex flex-col items-center text-center px-4 w-full max-w-4xl mx-auto pt-12 md:pt-16 mb-8">
        <p className="font-mono text-coral font-bold tracking-widest text-xs md:text-sm uppercase mb-4 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0s' }}>
          Voice-Enabled RAG
        </p>
        <h1 className="font-serif text-5xl md:text-7xl lg:text-8xl font-black text-cream tracking-tight mb-4 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.1s' }}>
          ASK ANYTHING
        </h1>
        <p className="font-serif text-lg md:text-xl lg:text-2xl text-cream/80 italic opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.2s' }}>
          Speak a question. Get a grounded answer.
        </p>
      </header>

      {/* Core Interaction Flow Card */}
      <main className="z-10 w-full max-w-2xl px-4 flex flex-col items-center opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.3s' }}>
        <div className="bg-cream/5 border border-cream/20 rounded-2xl p-6 md:p-8 shadow-2xl backdrop-blur-sm w-full flex flex-col items-center">
          
          {/* Mic Button Area */}
          <div className="relative flex flex-col items-center justify-center mb-6 h-36 md:h-40">
            <div className="relative flex items-center justify-center w-28 h-28 md:w-32 md:h-32">
              {isRecording && (
                <div className="absolute inset-0 rounded-full border-4 border-coral animate-pulse-ring"></div>
              )}
              {!isRecording && !isProcessing && (
                <div className="absolute inset-0 rounded-full border-2 border-dotted border-cream/30 animate-pulse-ring"></div>
              )}
              
              <button 
                onClick={handleRecordClick}
                disabled={isProcessing}
                className={`w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center transition-all z-10 shadow-xl cursor-pointer ${
                  isRecording 
                    ? 'bg-coral text-forest scale-110 shadow-coral/50' 
                    : isProcessing 
                      ? 'bg-cream/20 text-cream/50 cursor-not-allowed'
                      : 'bg-cream text-forest hover:scale-105 hover:bg-coral hover:text-white'
                }`}
              >
                {isProcessing ? (
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-forest"></div>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-8 h-8 md:w-10 md:h-10">
                    {isRecording ? (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
                    ) : (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                    )}
                  </svg>
                )}
              </button>
            </div>
            
            <div className="h-8 mt-4 flex items-center justify-center w-full">
              {isProcessing && (
                <div className="font-mono text-coral text-xs md:text-sm uppercase tracking-widest animate-pulse">
                  {loadingStatus}...
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="w-full mb-6 bg-red-900/30 border border-red-500/50 text-red-200 text-xs md:text-sm p-4 rounded-lg font-sans text-center opacity-0 animate-fade-slide-up">
              {error}
            </div>
          )}

          {/* Transcript Panel */}
          {transcript && (
            <div className="w-full mb-6 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0s' }}>
              <h3 className="font-mono text-coral font-bold text-[10px] md:text-xs tracking-widest uppercase mb-2">Transcript</h3>
              <div className="bg-black/40 text-cream/90 font-mono text-xs md:text-sm p-4 rounded-lg border border-cream/10 break-words">
                &gt; {transcript}
              </div>
            </div>
          )}

          {/* Answer Panel */}
          {answer && (
            <div className="w-full mb-6 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.1s' }}>
              <h3 className="font-mono text-coral font-bold text-[10px] md:text-xs tracking-widest uppercase mb-2">Grounded Answer</h3>
              <div className="bg-cream text-forest font-serif p-4 md:p-5 rounded-lg border-l-4 border-green-600 shadow-lg text-base md:text-lg leading-relaxed">
                {answer}
              </div>
            </div>
          )}

          {/* Sources Section */}
          {sources.length > 0 && (
            <div className="w-full mt-2 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.2s' }}>
              <button 
                onClick={() => setShowSources(!showSources)}
                className="flex items-center space-x-2 font-mono text-cream/60 hover:text-coral transition-colors text-[10px] md:text-xs uppercase tracking-widest outline-none"
              >
                <span>{showSources ? 'Hide Sources' : 'View Sources'}</span>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={`w-3 h-3 md:w-4 md:h-4 transition-transform ${showSources ? 'rotate-180' : ''}`}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                </svg>
              </button>
              
              {showSources && (
                <div className="mt-4 space-y-3 opacity-0 animate-fade-slide-up">
                  {sources.map((source, idx) => (
                    <div key={idx} className="bg-black/20 p-3 rounded border border-cream/10">
                      <div className="flex items-center space-x-3 mb-2">
                        <span className="bg-coral/20 text-coral font-mono text-[8px] md:text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                          {source.strategy}
                        </span>
                        <span className="text-cream/50 font-mono text-[8px] md:text-[10px]">
                          Score: {source.score.toFixed(3)}
                        </span>
                      </div>
                      <p className="text-cream/80 text-xs md:text-sm font-sans line-clamp-3 md:line-clamp-none">{source.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>
      </main>

      {/* SYSTEM Readout Panel */}
      {latency && (
      <div className="w-full max-w-2xl px-4 mt-6 md:mt-8 z-10 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.3s' }}>
        <div className="bg-black/80 border border-cream/20 rounded-lg p-4 md:p-5 font-mono text-cream shadow-2xl">
          <h3 className="text-coral font-bold text-[10px] tracking-widest uppercase mb-4 border-b border-cream/20 pb-2">
            System Telemetry // Pipeline Latency ({latency.total_ms.toFixed(1)}ms)
          </h3>
          
          <div className="flex flex-row justify-between mb-5 md:mb-6 text-xs md:text-sm">
            <div className="flex flex-col">
              <span className="text-cream/50 text-[8px] md:text-[10px] uppercase tracking-wider">STT</span>
              <span className="text-cream">{latency.stt_ms.toFixed(1)} ms</span>
            </div>
            <div className="flex flex-col">
              <span className="text-cream/50 text-[8px] md:text-[10px] uppercase tracking-wider">Retrieval</span>
              <span className="text-cream">{(latency.embedding_ms + latency.retrieval_ms).toFixed(1)} ms</span>
            </div>
            <div className="flex flex-col text-right">
              <span className="text-cream/50 text-[8px] md:text-[10px] uppercase tracking-wider">Generation</span>
              <span className="text-coral">{latency.generation_ms.toFixed(1)} ms</span>
            </div>
          </div>

          {/* Stage Breakdown Bar */}
          <div className="flex flex-col w-full">
            <div className="flex justify-between text-[8px] md:text-[10px] uppercase tracking-wider text-cream/50 mb-1 px-1">
              <span>STT</span>
              <span>Ret</span>
              <span>Gen</span>
            </div>
            <div className="w-full h-1 md:h-1.5 rounded-sm bg-cream/10 flex overflow-hidden">
              <div className="bg-coral h-full transition-all duration-700" style={{ width: `${(latency.stt_ms / latency.total_ms) * 100}%` }} title="STT"></div>
              <div className="bg-cream h-full transition-all duration-700 delay-100" style={{ width: `${((latency.embedding_ms + latency.retrieval_ms) / latency.total_ms) * 100}%` }} title="Retrieval"></div>
              <div className="bg-green-600 h-full transition-all duration-700 delay-200" style={{ width: `${(latency.generation_ms / latency.total_ms) * 100}%` }} title="Generation"></div>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Footer Strip */}
      <footer className="w-full z-10 flex flex-col items-center justify-center mt-12 mb-8 opacity-0 animate-fade-slide-up" style={{ animationDelay: '0.4s' }}>
        <div className="flex items-center space-x-6">
          <a href="#" className="text-cream/60 hover:text-coral transition-colors flex items-center space-x-2 font-mono text-sm tracking-wider">
             <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
               <path fillRule="evenodd" d="M12.315 2c2.43 0 2.784.013 3.808.06 1.064.049 1.791.218 2.427.465a4.902 4.902 0 011.772 1.153 4.902 4.902 0 011.153 1.772c.247.636.416 1.363.465 2.427.048 1.067.06 1.407.06 4.123v.08c0 2.643-.012 2.987-.06 4.043-.049 1.064-.218 1.791-.465 2.427a4.902 4.902 0 01-1.153 1.772 4.902 4.902 0 01-1.772 1.153c-.636.247-1.363.416-2.427.465-1.067.048-1.407.06-4.123.06h-.08c-2.643 0-2.987-.012-4.043-.06-1.064-.049-1.791-.218-2.427-.465a4.902 4.902 0 01-1.772-1.153 4.902 4.902 0 01-1.153-1.772c-.247-.636-.416-1.363-.465-2.427-.047-1.024-.06-1.379-.06-3.808v-.63c0-2.43.013-2.784.06-3.808.049-1.064.218-1.791.465-2.427a4.902 4.902 0 011.153-1.772A4.902 4.902 0 015.45 2.525c.636-.247 1.363-.416 2.427-.465C8.901 2.013 9.256 2 11.685 2h.63zm-.081 1.802h-.468c-2.456 0-2.784.011-3.807.058-.975.045-1.504.207-1.857.344-.467.182-.8.398-1.15.748-.35.35-.566.683-.748 1.15-.137.353-.3.882-.344 1.857-.047 1.023-.058 1.351-.058 3.807v.468c0 2.456.011 2.784.058 3.807.045.975.207 1.504.344 1.857.182.466.399.8.748 1.15.35.35.683.566 1.15.748.353.137.882.3 1.857.344 1.054.048 1.37.058 4.041.058h.08c2.597 0 2.917-.01 3.96-.058.976-.045 1.505-.207 1.858-.344.466-.182.8-.398 1.15-.748.35-.35.566-.683.748-1.15.137-.353.3-.882.344-1.857.048-1.055.058-1.37.058-4.041v-.08c0-2.597-.01-2.917-.058-3.96-.045-.976-.207-1.505-.344-1.858a3.097 3.097 0 00-.748-1.15 3.098 3.098 0 00-1.15-.748c-.353-.137-.882-.3-1.857-.344-1.023-.047-1.351-.058-3.807-.058zM12 6.865a5.135 5.135 0 110 10.27 5.135 5.135 0 010-10.27zm0 1.802a3.333 3.333 0 100 6.666 3.333 3.333 0 000-6.666zm5.338-3.205a1.2 1.2 0 110 2.4 1.2 1.2 0 010-2.4z" clipRule="evenodd" />
             </svg>
             <span>#RAGInGoa</span>
          </a>
          <a href="#" className="text-cream/60 hover:text-coral transition-colors">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M13.6823 10.6218L20.2391 3H18.6854L12.9921 9.61788L8.44486 3H3.2002L10.0765 13.0074L3.2002 21H4.75404L10.7663 14.0113L15.5685 21H20.8131L13.6819 10.6218H13.6823ZM11.5541 13.0956L10.8574 12.0991L5.31391 4.16971H7.70053L12.1742 10.5689L12.8709 11.5655L18.6861 19.8835H16.2995L11.5541 13.096V13.0956Z" />
            </svg>
          </a>
        </div>
      </footer>

      {/* Marquee Ticker */}
      <div className="fixed bottom-0 left-0 w-full overflow-hidden bg-cream py-1.5 md:py-2 border-t-[3px] border-coral flex whitespace-nowrap z-50">
        <div className="animate-marquee inline-block font-mono text-forest font-semibold uppercase tracking-wider text-[10px] md:text-sm">
          #RAGInGoa &middot; TRANSCRIPTION &rarr; CHUNKING &rarr; RETRIEVAL &rarr; GENERATION &emsp;&emsp;&emsp; #RAGInGoa &middot; TRANSCRIPTION &rarr; CHUNKING &rarr; RETRIEVAL &rarr; GENERATION &emsp;&emsp;&emsp; #RAGInGoa &middot; TRANSCRIPTION &rarr; CHUNKING &rarr; RETRIEVAL &rarr; GENERATION
        </div>
      </div>
    </div>
  )
}

export default App
