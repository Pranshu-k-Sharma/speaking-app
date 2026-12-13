import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { authenticatedApiFetch } from '../services/chatService.js'

const recognitionLanguages = {
  English: 'en-US',
  Hindi: 'hi-IN',
  Spanish: 'es-ES',
}

const fillerPatterns = {
  English: [
    { phrase: 'um', pattern: /\bum\b/gi },
    { phrase: 'uh', pattern: /\buh\b/gi },
    { phrase: 'erm', pattern: /\berm\b/gi },
    { phrase: 'you know', pattern: /\byou know\b/gi },
    { phrase: 'I mean', pattern: /\bi mean\b/gi },
  ],
  Hindi: [
    { phrase: 'मतलब', pattern: /मतलब/gu },
    { phrase: 'उम्', pattern: /उम्/gu },
    { phrase: 'हम्म', pattern: /हम्म/gu },
  ],
  Spanish: [
    { phrase: 'eh', pattern: /\beh\b/gi },
    { phrase: 'este', pattern: /\beste\b/gi },
    { phrase: 'pues', pattern: /\bpues\b/gi },
    { phrase: 'o sea', pattern: /\bo sea\b/gi },
  ],
}

function summarizeFillers(text, language) {
  return (fillerPatterns[language] || fillerPatterns.English)
    .map(({ phrase, pattern }) => ({ phrase, count: text.match(pattern)?.length || 0 }))
    .filter(({ count }) => count > 0)
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

function currentTimeMs() {
  return Date.now()
}

function createReplyUtterance(text, language) {
  const utterance = new SpeechSynthesisUtterance(text)
  const locale = recognitionLanguages[language] || 'en-US'
  const voices = window.speechSynthesis.getVoices()

  utterance.lang = locale
  utterance.voice = voices.find((voice) => voice.lang.toLowerCase() === locale.toLowerCase())
    || voices.find((voice) => voice.lang.toLowerCase().startsWith(locale.split('-')[0].toLowerCase()))
    || null

  return utterance
}

function SoloPracticePage({ room, onSaveSession, onUpdateSession }) {
  const [transcript, setTranscript] = useState('')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState('')
  const [replyError, setReplyError] = useState('')
  const [isReplying, setIsReplying] = useState(false)
  const [speechError, setSpeechError] = useState('')
  const [turns, setTurns] = useState([])
  const [isPlaybackActive, setIsPlaybackActive] = useState(false)
  const [isPlayingAll, setIsPlayingAll] = useState(false)
  const [sessionSummary, setSessionSummary] = useState(null)
  const [sessionSaveStatus, setSessionSaveStatus] = useState('idle')
  const [sessionSaveError, setSessionSaveError] = useState('')
  const recognitionRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const recordingChunksRef = useRef([])
  const recordingSegmentsRef = useRef([])
  const recordingStopPromiseRef = useRef(null)
  const recordingStopResolveRef = useRef(null)
  const audioUrlsRef = useRef(new Set())
  const audioPlayerRef = useRef(null)
  const playbackQueueRef = useRef([])
  const playbackIndexRef = useRef(0)
  const playbackTokenRef = useRef(0)
  const isPlayingAllRef = useRef(false)
  const sendStartedRef = useRef(false)
  const startListeningRef = useRef(false)
  const mountedRef = useRef(false)
  const turnSequenceRef = useRef(0)
  const speechStartedAtRef = useRef(null)
  const measuredSpeechMsRef = useRef(0)
  const finishStartedRef = useRef(false)
  const isSupported = typeof window !== 'undefined'
    && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  const canRecordAudio = typeof window !== 'undefined'
    && 'MediaRecorder' in window
    && typeof navigator !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
  const canSpeakReply = typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && 'SpeechSynthesisUtterance' in window

  useEffect(() => {
    mountedRef.current = true
    const audioUrls = audioUrlsRef.current
    return () => {
      mountedRef.current = false
      const recognition = recognitionRef.current
      if (recognition) {
        recognition.onresult = null
        recognition.onerror = null
        recognition.onend = null
        recognition.abort()
      }
      playbackTokenRef.current += 1
      playbackQueueRef.current = []
      const audio = audioPlayerRef.current
      if (audio) {
        audio.onended = null
        audio.onerror = null
        audio.pause()
        audioPlayerRef.current = null
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.ondataavailable = null
        mediaRecorderRef.current.onstop = null
        mediaRecorderRef.current.onerror = null
        mediaRecorderRef.current.stop()
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
      mediaRecorderRef.current = null
      recordingChunksRef.current = []
      recordingSegmentsRef.current = []
      recordingStopResolveRef.current?.()
      recordingStopResolveRef.current = null
      recordingStopPromiseRef.current = null
      mediaStreamRef.current = null
      for (const url of audioUrls) {
        URL.revokeObjectURL(url)
      }
      audioUrls.clear()
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  function releaseMicrophoneTracks() {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
  }

  function discardAudioCapture() {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null
      recorder.onstop = null
      recorder.onerror = null
      recorder.stop()
    }
    mediaRecorderRef.current = null
    recordingChunksRef.current = []
    recordingSegmentsRef.current = []
    recordingStopResolveRef.current?.()
    recordingStopResolveRef.current = null
    recordingStopPromiseRef.current = null
    releaseMicrophoneTracks()
  }

  function stopPlaybackResources() {
    playbackTokenRef.current += 1
    isPlayingAllRef.current = false
    playbackQueueRef.current = []
    const audio = audioPlayerRef.current
    if (audio) {
      audio.onended = null
      audio.onerror = null
      audio.pause()
      audioPlayerRef.current = null
    }
    if (canSpeakReply) {
      window.speechSynthesis.cancel()
    }
  }

  function stopPlayback() {
    stopPlaybackResources()
    setIsPlaybackActive(false)
    setIsPlayingAll(false)
  }

  function stopRecordingSegment() {
    if (recordingStopPromiseRef.current) return recordingStopPromiseRef.current

    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state === 'inactive') return Promise.resolve()

    recordingStopPromiseRef.current = new Promise((resolve) => {
      recordingStopResolveRef.current = resolve
      recorder.stop()
    })
    return recordingStopPromiseRef.current
  }

  async function createTurnAudioUrls() {
    await stopRecordingSegment()
    const segments = recordingSegmentsRef.current.splice(0)
    return segments
      .filter((segment) => segment.size)
      .map((segment) => {
        const url = URL.createObjectURL(segment)
        audioUrlsRef.current.add(url)
        return url
      })
  }

  function finishPlaybackItem(token, continueQueue) {
    if (token !== playbackTokenRef.current) return

    const audio = audioPlayerRef.current
    if (audio) {
      audio.onended = null
      audio.onerror = null
      audioPlayerRef.current = null
    }

    if (continueQueue && isPlayingAllRef.current) {
      playNextPlaybackItem(token, true)
      return
    }

    playbackQueueRef.current = []
    playbackIndexRef.current = 0
    isPlayingAllRef.current = false
    setIsPlaybackActive(false)
    setIsPlayingAll(false)
  }

  function playNextPlaybackItem(token, continueQueue) {
    if (token !== playbackTokenRef.current) return

    const item = playbackQueueRef.current[playbackIndexRef.current]
    playbackIndexRef.current += 1
    if (!item) {
      finishPlaybackItem(token, false)
      return
    }

    setIsPlaybackActive(true)
    if (item.type === 'audio') {
      let itemFinished = false
      const finishItem = () => {
        if (itemFinished) return
        itemFinished = true
        finishPlaybackItem(token, continueQueue)
      }
      const audio = new Audio(item.url)
      audioPlayerRef.current = audio
      audio.onended = finishItem
      audio.onerror = () => {
        if (token !== playbackTokenRef.current) return
        setSpeechError('A user recording could not be played.')
        finishItem()
      }
      audio.play().catch(() => {
        if (token !== playbackTokenRef.current) return
        setSpeechError('A user recording could not be played.')
        finishItem()
      })
      return
    }

    if (!canSpeakReply) {
      setSpeechError('Speech playback is not supported in this browser.')
      finishPlaybackItem(token, continueQueue)
      return
    }

    const utterance = createReplyUtterance(item.text, room.language)
    let itemFinished = false
    const finishItem = () => {
      if (itemFinished) return
      itemFinished = true
      finishPlaybackItem(token, continueQueue)
    }
    utterance.onstart = () => {
      if (token === playbackTokenRef.current) setSpeechError('')
    }
    utterance.onend = finishItem
    utterance.onerror = () => {
      if (token !== playbackTokenRef.current) return
      setSpeechError('The reply could not be spoken. Check that this browser has a voice for the selected language.')
      finishItem()
    }
    window.speechSynthesis.speak(utterance)
  }

  function startPlayback(queue, playAll = false) {
    stopPlaybackResources()
    const token = playbackTokenRef.current
    playbackQueueRef.current = queue
    playbackIndexRef.current = 0
    isPlayingAllRef.current = playAll
    setIsPlayingAll(playAll)
    playNextPlaybackItem(token, playAll)
  }

  function playAllTurns() {
    const queue = turns.flatMap((turn) => [
      ...(turn.audioUrls || []).map((url) => ({ type: 'audio', url })),
      ...(turn.assistantText ? [{ type: 'speech', text: turn.assistantText }] : []),
    ])
    if (queue.length) startPlayback(queue, true)
  }

  function playUserRecording(audioUrls) {
    if (audioUrls?.length) {
      startPlayback(audioUrls.map((url) => ({ type: 'audio', url })))
    }
  }

  function replayAssistantReply(text) {
    if (text) startPlayback([{ type: 'speech', text }])
  }

  function stopRecordingAndReleaseTracks() {
    void stopRecordingSegment().then(releaseMicrophoneTracks)
  }

  async function startListening() {
    if (startListeningRef.current || finishStartedRef.current) return

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError('Live speech recognition is not available in this browser.')
      return
    }
    if (!canRecordAudio) {
      setError('Audio recording is not available in this browser. Continue by typing your transcript.')
      return
    }

    startListeningRef.current = true
    try {
      await stopRecordingSegment()
      releaseMicrophoneTracks()
      if (!mountedRef.current || finishStartedRef.current) return
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mountedRef.current || finishStartedRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      mediaStreamRef.current = stream

      const recorder = new window.MediaRecorder(stream)
      recordingChunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        if (finishStartedRef.current || !mountedRef.current) return
        setError('Voice recording failed. The transcript is still available, but this turn cannot be replayed.')
        stopRecordingAndReleaseTracks()
      }
      recorder.onstop = () => {
        const chunks = recordingChunksRef.current
        if (chunks.length) {
          const type = recorder.mimeType || chunks[0].type || 'audio/webm'
          recordingSegmentsRef.current.push(new Blob(chunks, { type }))
        }
        recordingChunksRef.current = []
        if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null
        const resolve = recordingStopResolveRef.current
        recordingStopResolveRef.current = null
        recordingStopPromiseRef.current = null
        resolve?.()
      }
      recorder.start()
      mediaRecorderRef.current = recorder

      const recognition = new SpeechRecognition()
      recognition.lang = recognitionLanguages[room.language] || 'en-US'
      recognition.continuous = true
      recognition.interimResults = true
      recognition.onresult = (event) => {
        if (finishStartedRef.current) return

        let finalText = ''
        let interimText = ''
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index]
          if (result.isFinal) {
            finalText += result[0].transcript
          } else {
            interimText += result[0].transcript
          }
        }

        if (finalText.trim()) {
          setTranscript((current) => [current.trim(), finalText.trim()].filter(Boolean).join(' '))
        }
        setInterimTranscript(interimText.trim())
      }
      recognition.onspeechstart = () => {
        speechStartedAtRef.current = currentTimeMs()
      }
      recognition.onspeechend = () => {
        if (speechStartedAtRef.current !== null) {
          measuredSpeechMsRef.current += currentTimeMs() - speechStartedAtRef.current
          speechStartedAtRef.current = null
        }
      }
      recognition.onerror = (event) => {
        if (event.error === 'aborted' || finishStartedRef.current) return

        const messages = {
          'not-allowed': 'Microphone access was blocked. Allow microphone access in your browser settings to continue.',
          'service-not-allowed': 'Speech recognition is blocked by this browser or device.',
          'no-speech': 'No speech was detected. Try again when you are ready.',
          network: 'Your browser could not reach its speech recognition service. Check your internet connection, then retry, or type your transcript below.',
        }
        setError(messages[event.error] || 'Speech recognition stopped unexpectedly. Please try again.')
        setIsListening(false)
        setInterimTranscript('')
        stopRecordingAndReleaseTracks()
      }
      recognition.onend = () => {
        if (speechStartedAtRef.current !== null) {
          measuredSpeechMsRef.current += currentTimeMs() - speechStartedAtRef.current
          speechStartedAtRef.current = null
        }
        setIsListening(false)
        setInterimTranscript('')
        stopRecordingAndReleaseTracks()
      }

      recognitionRef.current = recognition
      setError('')
      recognition.start()
      setIsListening(true)
    } catch (startError) {
      recognitionRef.current?.abort()
      recognitionRef.current = null
      discardAudioCapture()
      if (mountedRef.current && !finishStartedRef.current) {
        setIsListening(false)
        setError(startError.message || 'Could not start speech recognition or audio recording.')
      }
    } finally {
      startListeningRef.current = false
    }
  }

  async function stopListening() {
    recognitionRef.current?.stop()
    await stopRecordingSegment()
    releaseMicrophoneTracks()
  }

  async function clearDraftTranscript() {
    await stopRecordingSegment()
    if (!mountedRef.current || finishStartedRef.current) return

    setTranscript('')
    setInterimTranscript('')
    setError('')
    setReplyError('')
    setSpeechError('')
    recordingSegmentsRef.current = []
    speechStartedAtRef.current = null
  }

  async function finishSession() {
    if (finishStartedRef.current) return
    finishStartedRef.current = true
    setSessionSaveStatus('saving')
    setSessionSaveError('')

    if (speechStartedAtRef.current !== null) {
      measuredSpeechMsRef.current += currentTimeMs() - speechStartedAtRef.current
      speechStartedAtRef.current = null
    }
    const recognition = recognitionRef.current
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
      recognitionRef.current = null
    }
    discardAudioCapture()
    stopPlayback()
    for (const url of audioUrlsRef.current) {
      URL.revokeObjectURL(url)
    }
    audioUrlsRef.current.clear()
    setTurns((current) => current.map((turn) => ({ ...turn, audioUrls: [] })))
    setIsListening(false)

    const finalTranscript = [
      ...turns.map((turn) => turn.userText),
      transcript.trim(),
    ].filter(Boolean).join(' ').trim()
    const wordCount = finalTranscript.split(/\s+/).filter(Boolean).length
    const detectedSpeechSeconds = Math.ceil(measuredSpeechMsRef.current / 1000)
    const fillerItems = summarizeFillers(finalTranscript, room.language)
    const summary = {
      speakingSeconds: detectedSpeechSeconds || Math.ceil((wordCount / 130) * 60),
      speakingTimeEstimated: detectedSpeechSeconds === 0,
      fillerItems,
      fillerTotal: fillerItems.reduce((total, item) => total + item.count, 0),
      mistakes: [],
      feedbackStatus: finalTranscript ? 'loading' : 'empty',
      feedbackError: '',
    }

    setSessionSummary(summary)
    let savedSession = null
    try {
      savedSession = await onSaveSession(room.id, summary)
      setSessionSaveStatus('saved')
    } catch (saveError) {
      setSessionSaveStatus('error')
      setSessionSaveError(saveError.message || 'Could not save this session summary.')
    }

    if (!finalTranscript) return

    let finalSummary
    try {
      const response = await authenticatedApiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: finalTranscript, language: room.language }),
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Grammar feedback could not be generated.')
      }

      finalSummary = {
        ...summary,
        mistakes: Array.isArray(data.mistakes) ? data.mistakes : [],
        feedbackStatus: 'complete',
      }
    } catch (feedbackRequestError) {
      finalSummary = {
        ...summary,
        feedbackStatus: 'error',
        feedbackError: feedbackRequestError.message || 'Grammar feedback is unavailable right now.',
      }
    }

    setSessionSummary(finalSummary)
    if (savedSession) {
      try {
        await onUpdateSession(savedSession.id, finalSummary)
        setSessionSaveStatus('saved')
      } catch (saveError) {
        setSessionSaveStatus('error')
        setSessionSaveError(saveError.message || 'Could not update the saved session summary.')
      }
    }
  }

  async function sendTranscript() {
    const userText = transcript.trim()
    if (!userText || sendStartedRef.current) return

    sendStartedRef.current = true
    setIsReplying(true)
    setReplyError('')
    let audioUrls = []
    let turnId = null

    try {
      audioUrls = await createTurnAudioUrls()
      if (!mountedRef.current || finishStartedRef.current) {
        for (const audioUrl of audioUrls) {
          URL.revokeObjectURL(audioUrl)
          audioUrlsRef.current.delete(audioUrl)
        }
        return
      }
      const history = turns
        .filter((turn) => turn.assistantText)
        .slice(-10)
        .map((turn) => ({ user: turn.userText, assistant: turn.assistantText }))
      turnSequenceRef.current += 1
      turnId = `${room.id}-${turnSequenceRef.current}`
      setTurns((current) => [...current, {
        id: turnId,
        userText,
        assistantText: '',
        audioUrls,
      }])
      setTranscript('')
      setInterimTranscript('')

      const response = await authenticatedApiFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: userText,
          history,
          language: room.language,
          level: room.level,
        }),
      })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'The AI partner could not respond. Please try again.')
      }
      if (!mountedRef.current) return

      setTurns((current) => current.map((turn) => (
        turn.id === turnId ? { ...turn, assistantText: data.reply } : turn
      )))
      if (canSpeakReply) {
        startPlayback([{ type: 'speech', text: data.reply }])
      }
    } catch (requestError) {
      if (turnId) setTurns((current) => current.filter((turn) => turn.id !== turnId))
      for (const audioUrl of audioUrls) {
        URL.revokeObjectURL(audioUrl)
        audioUrlsRef.current.delete(audioUrl)
      }
      if (mountedRef.current) {
        setTranscript(userText)
        setReplyError(requestError.message || 'Could not reach the AI partner. Check that the server is running.')
      }
    } finally {
      sendStartedRef.current = false
      if (mountedRef.current) setIsReplying(false)
    }
  }

  return (
    <>
      <Link className="back-link" to="/rooms"><span aria-hidden="true">←</span> All rooms</Link>
      <section className="practice-intro" aria-labelledby="page-title">
        <div>
          <p className="eyebrow">SOLO PRACTICE <span className="intro-divider">/</span> {room.language.toUpperCase()}</p>
          <h1 id="page-title">{room.topic}</h1>
          <p className="intro-copy">Take your time. Speak naturally and your words will appear here.</p>
        </div>
        <div className="practice-meta">
          <span>{room.level}</span>
          <span>AI partner</span>
        </div>
      </section>

      <section className="transcript-panel" aria-labelledby="transcript-title">
        <div className="transcript-heading">
          <div>
            <p className="eyebrow">YOUR VOICE</p>
            <h2 id="transcript-title">Live transcript</h2>
          </div>
          <div className={`listening-state${isListening ? ' is-listening' : ''}`} role="status">
            <span className="listening-dot" aria-hidden="true" />
            {isListening ? 'Listening' : 'Microphone off'}
          </div>
        </div>

        <div className="transcript-body" aria-live="polite" aria-relevant="additions text">
          {transcript || interimTranscript ? (
            <p className="transcript-text">
              {transcript}{transcript && interimTranscript ? ' ' : ''}
              <span className="transcript-interim">{interimTranscript}</span>
            </p>
          ) : (
            <p className="transcript-placeholder">Your next turn will appear here as you speak.</p>
          )}
        </div>

        {error && <p className="speech-error" role="alert">{error}</p>}

        {!isSupported && (
          <p className="speech-support-note">Live speech recognition is not supported in this browser. Try a current version of Chrome or Edge.</p>
        )}
        {isSupported && !canRecordAudio && (
          <p className="speech-support-note">Voice recording is not supported in this browser. Continue by typing your transcript.</p>
        )}

        {(error || !isSupported || !canRecordAudio) && (
          <label className="manual-transcript-field">
            <span className="field-label">Continue by typing</span>
            <textarea
              value={transcript}
              onChange={(event) => setTranscript(event.target.value)}
              placeholder="Type what you said to continue your practice..."
              rows={4}
              disabled={isReplying || Boolean(sessionSummary)}
            />
          </label>
        )}

        <div className="transcript-controls">
          <p>Language recognition: <strong>{room.language}</strong></p>
          <div className="transcript-actions">
            <button
              className="clear-button"
              type="button"
              onClick={() => { void clearDraftTranscript() }}
              disabled={(!transcript && !interimTranscript) || isListening || isReplying || Boolean(sessionSummary)}
            >
              Clear transcript
            </button>
            <button
              className="reply-button"
              type="button"
              onClick={sendTranscript}
              disabled={!transcript.trim() || isListening || isReplying || Boolean(sessionSummary)}
            >
              {isReplying ? 'Waiting for reply...' : 'Ask AI partner'}
            </button>
            <button
              className={`mic-button${isListening ? ' listening' : ''}`}
              type="button"
              onClick={isListening ? () => { void stopListening() } : startListening}
              disabled={!isSupported || !canRecordAudio || Boolean(sessionSummary) || isReplying}
            >
              <span className="mic-button-dot" aria-hidden="true" />
              {isListening ? 'Stop listening' : 'Start speaking'}
            </button>
            <button
              className="finish-session-button"
              type="button"
              onClick={finishSession}
              disabled={(!transcript.trim() && !turns.length && !isListening) || Boolean(sessionSummary) || isReplying}
            >
              Finish session
            </button>
          </div>
        </div>
        {replyError && <p className="speech-error" role="alert">{replyError}</p>}
        {isReplying && <p className="reply-pending" role="status">Your AI partner is thinking...</p>}
        {turns.length > 0 && (
          <section className="conversation-history" aria-labelledby="conversation-title" aria-live="polite">
            <div className="conversation-heading">
              <h2 id="conversation-title">Conversation</h2>
              <div className="conversation-controls">
                <button
                  className="reply-audio-button"
                  type="button"
                  onClick={playAllTurns}
                  disabled={Boolean(sessionSummary) || !turns.some((turn) => turn.audioUrls?.length || turn.assistantText)}
                >
                  {isPlayingAll ? 'Playing all' : 'Play all'}
                </button>
                {isPlaybackActive && (
                  <button className="reply-audio-button" type="button" onClick={stopPlayback}>
                    Stop
                  </button>
                )}
              </div>
            </div>
            <ol className="conversation-turn-list">
              {turns.map((turn, index) => (
                <li className="conversation-turn" key={turn.id}>
                  <div className="conversation-message conversation-user-message">
                    <div className="conversation-message-copy">
                      <p className="eyebrow">YOU</p>
                      <p>{turn.userText}</p>
                    </div>
                    <button
                      className="reply-audio-button"
                      type="button"
                      onClick={() => playUserRecording(turn.audioUrls)}
                      disabled={!turn.audioUrls?.length || Boolean(sessionSummary)}
                      aria-label={`Play your recording for turn ${index + 1}`}
                    >
                      Play
                    </button>
                  </div>
                  <div className="conversation-message conversation-ai-message">
                    <div className="conversation-message-copy">
                      <p className="eyebrow">AI PARTNER</p>
                      <p>{turn.assistantText || (isReplying && index === turns.length - 1 ? 'Thinking...' : 'No reply yet.')}</p>
                    </div>
                    <button
                      className="reply-audio-button"
                      type="button"
                      onClick={() => replayAssistantReply(turn.assistantText)}
                      disabled={!turn.assistantText || !canSpeakReply || Boolean(sessionSummary)}
                      aria-label={`Replay AI reply for turn ${index + 1}`}
                    >
                      Replay
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            {speechError && <p className="reply-speech-error" role="alert">{speechError}</p>}
          </section>
        )}
        {sessionSummary && (
          <section className="session-summary" aria-labelledby="summary-title" aria-live="polite">
            <div className="summary-heading">
              <div>
                <p className="eyebrow">NICE WORK</p>
                <h2 id="summary-title">Session summary</h2>
              </div>
              <span className="summary-language">{room.language}</span>
            </div>
            {sessionSaveStatus === 'saving' && <p className="summary-save-status" role="status">Saving your private summary...</p>}
            {sessionSaveStatus === 'saved' && <p className="summary-save-status" role="status">Summary saved to your account. The transcript is not saved.</p>}
            {sessionSaveError && <p className="summary-save-error" role="alert">{sessionSaveError}</p>}

            <div className="summary-metrics">
              <div className="summary-metric">
                <span className="summary-value">{formatDuration(sessionSummary.speakingSeconds)}</span>
                <span className="summary-label">Speaking time</span>
                <span className="summary-caption">
                  {sessionSummary.speakingTimeEstimated ? 'Estimated from transcript' : 'Estimated from detected speech'}
                </span>
              </div>
              <div className="summary-metric">
                <span className="summary-value">{sessionSummary.fillerTotal}</span>
                <span className="summary-label">Filler words</span>
                <span className="summary-caption">Detected in transcript</span>
              </div>
              <div className="summary-metric">
                <span className="summary-value">
                  {sessionSummary.feedbackStatus === 'complete' ? sessionSummary.mistakes.length : '—'}
                </span>
                <span className="summary-label">Grammar notes</span>
                <span className="summary-caption">
                  {sessionSummary.feedbackStatus === 'loading' ? 'Reviewing transcript' : 'AI review'}
                </span>
              </div>
            </div>

            <div className="summary-details">
              <div className="summary-detail">
                <h3>Filler words</h3>
                {sessionSummary.fillerItems.length ? (
                  <ul className="filler-list">
                    {sessionSummary.fillerItems.map(({ phrase, count }) => (
                      <li key={phrase}><span>{phrase}</span><strong>{count}</strong></li>
                    ))}
                  </ul>
                ) : (
                  <p className="summary-empty">No common filler words detected.</p>
                )}
              </div>
              <div className="summary-detail">
                <h3>Grammar</h3>
                {sessionSummary.feedbackStatus === 'loading' && (
                  <p className="summary-empty" role="status">Reviewing your transcript...</p>
                )}
                {sessionSummary.feedbackStatus === 'empty' && (
                  <p className="summary-empty">Add spoken words to get grammar feedback.</p>
                )}
                {sessionSummary.feedbackStatus === 'error' && (
                  <p className="summary-feedback-error" role="alert">{sessionSummary.feedbackError}</p>
                )}
                {sessionSummary.feedbackStatus === 'complete' && sessionSummary.mistakes.length === 0 && (
                  <p className="summary-empty">No clear grammar mistakes found.</p>
                )}
                {sessionSummary.feedbackStatus === 'complete' && sessionSummary.mistakes.length > 0 && (
                  <ul className="grammar-list">
                    {sessionSummary.mistakes.map((mistake, index) => (
                      <li key={`${mistake.original}-${index}`}>
                        <p><span className="grammar-original">{mistake.original}</span><span className="grammar-arrow" aria-hidden="true">→</span><strong>{mistake.correction}</strong></p>
                        <small>{mistake.explanation}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <p className="summary-disclaimer">Filler counts are transcript-based, and speaking time is an estimate. Speech recognition can mishear words.</p>
          </section>
        )}
        <p className="transcript-footnote">Voice recordings stay in memory on this device and are never uploaded. They are cleared when you end the session or leave.</p>
      </section>
    </>
  )
}

export default SoloPracticePage