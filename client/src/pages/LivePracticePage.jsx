import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import SessionSummary from '../components/SessionSummary.jsx'
import { authenticatedApiFetch, createLiveToken, releaseLiveSession } from '../services/chatService.js'
import { summarizeFillers } from '../services/sessionSummary.js'
import livePcmCaptureWorkletUrl from '../worklets/livePcmCapture.js?url&no-inline'

const INPUT_SAMPLE_RATE = 16000
const OUTPUT_SAMPLE_RATE = 24000
const SESSION_LIMIT_MS = 5 * 60 * 1000
const INACTIVITY_LIMIT_MS = 90 * 1000
const AUDIO_NOTICE_KEY = 'speaking-app-live-audio-notice-accepted'
const LIVE_SOCKET_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained'

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

function pcmBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return window.btoa(binary)
}

function decodePcm16Base64(data) {
  const binary = window.atob(data)
  const sampleCount = Math.floor(binary.length / 2)
  const samples = new Float32Array(sampleCount)

  for (let index = 0; index < sampleCount; index += 1) {
    const sample = binary.charCodeAt(index * 2) | (binary.charCodeAt(index * 2 + 1) << 8)
    const signedSample = sample >= 0x8000 ? sample - 0x10000 : sample
    samples[index] = signedSample / 0x8000
  }

  return samples
}

function getStartErrorMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
    return 'Microphone access was denied. Allow microphone access in Chrome, then try again.'
  }
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return 'No microphone was found. Connect a microphone and try again.'
  }
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') {
    return 'The microphone is busy or unavailable. Close other apps using it and try again.'
  }
  return error?.message || 'Could not start Live mode. Check your connection and try again.'
}

function getAudioNoticePreference() {
  try {
    return {
      accepted: window.localStorage.getItem(AUDIO_NOTICE_KEY) === 'true',
      warning: '',
    }
  } catch {
    return {
      accepted: false,
      warning: 'Your browser could not load this preference, so please review the audio notice below.',
    }
  }
}

function LivePracticePage({ room, onSaveSession }) {
  const [status, setStatus] = useState('ready')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [sessionSummary, setSessionSummary] = useState(null)
  const [summarySaveStatus, setSummarySaveStatus] = useState('idle')
  const [summarySaveError, setSummarySaveError] = useState('')
  const [audioNoticePreference, setAudioNoticePreference] = useState(getAudioNoticePreference)
  const [remainingSeconds, setRemainingSeconds] = useState(SESSION_LIMIT_MS / 1000)
  const [conversation, setConversation] = useState([])
  const conversationRef = useRef(null)
  const conversationMessagesRef = useRef([])
  const captureStreamRef = useRef(null)
  const captureContextRef = useRef(null)
  const playbackContextRef = useRef(null)
  const captureSourceRef = useRef(null)
  const captureWorkletRef = useRef(null)
  const silentGainRef = useRef(null)
  const socketRef = useRef(null)
  const leaseIdRef = useRef(null)
  const playbackSourcesRef = useRef(new Set())
  const playbackTimeRef = useRef(0)
  const sessionLimitTimerRef = useRef(null)
  const countdownIntervalRef = useRef(null)
  const inactivityTimerRef = useRef(null)
  const connectionTimerRef = useRef(null)
  const sessionEndTimeRef = useRef(0)
  const sessionStartedAtRef = useRef(null)
  const speakingDurationMsRef = useRef(0)
  const summaryRequestIdRef = useRef(0)
  const sessionIdRef = useRef(0)
  const mountedRef = useRef(true)
  const setupCompleteRef = useRef(false)
  const turnCompleteRef = useRef(false)
  const messageSequenceRef = useRef(0)
  const userMessageIdRef = useRef(null)
  const assistantMessageIdRef = useRef(null)
  const stopSessionRef = useRef(null)
  const { accepted: hasAcceptedAudioNotice, warning: storageWarning } = audioNoticePreference

  function setIfMounted(callback) {
    if (mountedRef.current) callback()
  }

  function clearSessionTimers() {
    window.clearTimeout(sessionLimitTimerRef.current)
    window.clearInterval(countdownIntervalRef.current)
    window.clearTimeout(inactivityTimerRef.current)
    window.clearTimeout(connectionTimerRef.current)
    sessionLimitTimerRef.current = null
    countdownIntervalRef.current = null
    inactivityTimerRef.current = null
    connectionTimerRef.current = null
  }

  function stopPlayback() {
    for (const source of playbackSourcesRef.current) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    playbackSourcesRef.current.clear()
    playbackTimeRef.current = playbackContextRef.current?.currentTime || 0
  }

  function closeAudioContext(context) {
    if (context && context.state !== 'closed') {
      context.close().catch((closeError) => {
        console.error('Could not close Live audio context:', closeError.name || 'unknown error')
      })
    }
  }

  function releaseLease(leaseId) {
    if (!leaseId) return
    void releaseLiveSession(leaseId, { keepalive: true }).catch((releaseError) => {
      console.error('Could not release Live session quota lease:', releaseError.message || 'unknown error')
      if (mountedRef.current) {
        setNotice('The session ended locally, but its server quota lease could not be released. It will expire no later than 5 minutes 30 seconds after the token was issued.')
      }
    })
  }

  async function saveSessionSummary(summaryRequestId, summary) {
    try {
      await onSaveSession(room.id, summary)
      if (!mountedRef.current || summaryRequestIdRef.current !== summaryRequestId) return
      setSummarySaveStatus('saved')
    } catch (saveError) {
      if (!mountedRef.current || summaryRequestIdRef.current !== summaryRequestId) return
      setSummarySaveStatus('error')
      setSummarySaveError(saveError.message || 'Could not save this session summary.')
    }
  }

  async function requestGrammarFeedback(summaryRequestId, transcript) {
    try {
      const response = await authenticatedApiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, language: room.language }),
      })
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }

      if (!response.ok) {
        throw new Error(
          data?.error
          || (response.status === 429
            ? 'Grammar feedback is temporarily rate-limited.'
            : 'Grammar feedback could not be generated.'),
        )
      }
      if (!Array.isArray(data?.mistakes)) {
        throw new Error('The feedback service returned an unexpected response.')
      }

      if (!mountedRef.current || summaryRequestIdRef.current !== summaryRequestId) return
      setSessionSummary((current) => current && ({
        ...current,
        mistakes: data.mistakes,
        feedbackStatus: 'complete',
      }))
    } catch (feedbackError) {
      if (!mountedRef.current || summaryRequestIdRef.current !== summaryRequestId) return
      setSessionSummary((current) => current && ({
        ...current,
        feedbackStatus: 'error',
        feedbackError: `${feedbackError.message || 'Grammar feedback could not be generated.'} Your session summary is still available.`,
      }))
    }
  }

  function finishSessionSummary(messages) {
    const transcript = messages
      .filter((message) => message.role === 'you')
      .map((message) => message.text.trim())
      .filter(Boolean)
      .join(' ')
    const fillerItems = summarizeFillers(transcript, room.language)
    const summary = {
      speakingSeconds: Math.ceil(speakingDurationMsRef.current / 1000),
      speakingTimeEstimated: false,
      fillerItems,
      fillerTotal: fillerItems.reduce((total, item) => total + item.count, 0),
      mistakes: [],
      feedbackStatus: transcript ? 'loading' : 'empty',
      feedbackError: '',
    }
    const summaryRequestId = summaryRequestIdRef.current + 1
    summaryRequestIdRef.current = summaryRequestId

    setSessionSummary(summary)
    setSummarySaveStatus('saving')
    setSummarySaveError('')

    void saveSessionSummary(summaryRequestId, summary)
    if (transcript) {
      void requestGrammarFeedback(summaryRequestId, transcript)
    }
  }

  function stopSession({ errorMessage = '', noticeMessage = '', updateState = true } = {}) {
    const sessionStartedAt = sessionStartedAtRef.current
    const endedMessages = conversationMessagesRef.current
    sessionIdRef.current += 1
    setupCompleteRef.current = false
    turnCompleteRef.current = false
    clearSessionTimers()
    sessionStartedAtRef.current = null

    const leaseId = leaseIdRef.current
    leaseIdRef.current = null
    releaseLease(leaseId)

    const captureWorklet = captureWorkletRef.current
    if (captureWorklet) {
      captureWorklet.port.onmessage = null
      captureWorklet.port.close()
      captureWorklet.disconnect()
      captureWorkletRef.current = null
    }

    for (const nodeRef of [captureSourceRef, silentGainRef]) {
      if (nodeRef.current) {
        nodeRef.current.disconnect()
        nodeRef.current = null
      }
    }

    const stream = captureStreamRef.current
    if (stream) {
      stream.getTracks().forEach((track) => track.stop())
      captureStreamRef.current = null
    }

    stopPlayback()
    const captureContext = captureContextRef.current
    const playbackContext = playbackContextRef.current
    captureContextRef.current = null
    playbackContextRef.current = null
    closeAudioContext(captureContext)
    closeAudioContext(playbackContext)

    const socket = socketRef.current
    socketRef.current = null
    if (socket) {
      socket.onopen = null
      socket.onmessage = null
      socket.onerror = null
      socket.onclose = null
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1000, 'Session ended')
      } else if (socket.readyState === WebSocket.CONNECTING) {
        socket.close()
      }
    }

    userMessageIdRef.current = null
    assistantMessageIdRef.current = null
    if (updateState && mountedRef.current) {
      setStatus('ended')
      setRemainingSeconds(0)
      setError(errorMessage)
      setNotice(noticeMessage)
      if (sessionStartedAt !== null) {
        finishSessionSummary(endedMessages)
      }
    }
  }

  useEffect(() => {
    stopSessionRef.current = stopSession
  })

  function resetInactivityTimer(sessionId) {
    window.clearTimeout(inactivityTimerRef.current)
    inactivityTimerRef.current = window.setTimeout(() => {
      if (sessionIdRef.current === sessionId) {
        stopSession({ noticeMessage: 'Session ended after 90 seconds without speaking.' })
      }
    }, INACTIVITY_LIMIT_MS)
  }

  function startSessionTimers(sessionId) {
    sessionEndTimeRef.current = Date.now() + SESSION_LIMIT_MS
    sessionStartedAtRef.current = Date.now()
    setRemainingSeconds(SESSION_LIMIT_MS / 1000)
    sessionLimitTimerRef.current = window.setTimeout(() => {
      if (sessionIdRef.current === sessionId) {
        stopSession({ noticeMessage: 'The 5-minute Live session limit has ended.' })
      }
    }, SESSION_LIMIT_MS)
    countdownIntervalRef.current = window.setInterval(() => {
      if (sessionIdRef.current !== sessionId) return
      setRemainingSeconds(Math.max(0, Math.ceil((sessionEndTimeRef.current - Date.now()) / 1000)))
    }, 1000)
    resetInactivityTimer(sessionId)
  }

  function updateConversationMessage(role, text, { append = false, messageIdRef } = {}) {
    if (!text) return
    if (!messageIdRef.current) {
      messageSequenceRef.current += 1
      messageIdRef.current = `${role}-${messageSequenceRef.current}`
    }
    const id = messageIdRef.current
    const current = conversationMessagesRef.current
    const existing = current.find((message) => message.id === id)
    const next = !existing
      ? [...current, { id, role, text }]
      : current.map((message) => (
        message.id === id
          ? { ...message, text: append ? message.text + text : text }
          : message
      ))
    conversationMessagesRef.current = next
    setConversation(next)
  }

  function flushPlayback() {
    stopPlayback()
    turnCompleteRef.current = true
    assistantMessageIdRef.current = null
    if (setupCompleteRef.current) setIfMounted(() => setStatus('listening'))
  }

  function enqueueAudio(base64Audio, sessionId) {
    const context = playbackContextRef.current
    if (!context || sessionIdRef.current !== sessionId) return

    const samples = decodePcm16Base64(base64Audio)
    if (!samples.length) return

    const audioBuffer = context.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE)
    audioBuffer.copyToChannel(samples, 0)
    const source = context.createBufferSource()
    source.buffer = audioBuffer
    source.connect(context.destination)

    const startAt = Math.max(context.currentTime, playbackTimeRef.current)
    playbackTimeRef.current = startAt + audioBuffer.duration
    playbackSourcesRef.current.add(source)
    turnCompleteRef.current = false
    setIfMounted(() => setStatus('speaking'))
    source.onended = () => {
      playbackSourcesRef.current.delete(source)
      source.disconnect()
      if (playbackSourcesRef.current.size === 0 && turnCompleteRef.current) {
        setIfMounted(() => setStatus('listening'))
      }
    }
    source.start(startAt)
  }

  function handleLiveMessage(message, sessionId) {
    if (message.error) {
      stopSession({ errorMessage: 'Gemini Live returned an error. Check the server configuration and try again.' })
      return
    }

    if (message.setupComplete) {
      setupCompleteRef.current = true
      window.clearTimeout(connectionTimerRef.current)
      connectionTimerRef.current = null
      setIfMounted(() => {
        setStatus('listening')
        setError('')
        setNotice('')
      })
      startSessionTimers(sessionId)
    }

    if (message.goAway) {
      stopSession({ noticeMessage: 'The Live connection is closing. Start a new session to continue.' })
      return
    }

    const content = message.serverContent
    if (!content) return

    if (content.interimInputTranscription?.text) {
      updateConversationMessage('you', content.interimInputTranscription.text, {
        messageIdRef: userMessageIdRef,
      })
    }
    if (content.inputTranscription?.text) {
      updateConversationMessage('you', content.inputTranscription.text, {
        messageIdRef: userMessageIdRef,
      })
      if (content.inputTranscription.finished) userMessageIdRef.current = null
    }
    if (content.outputTranscription?.text) {
      turnCompleteRef.current = false
      updateConversationMessage('partner', content.outputTranscription.text, {
        append: true,
        messageIdRef: assistantMessageIdRef,
      })
      setIfMounted(() => setStatus('speaking'))
    }

    if (content.interrupted) {
      flushPlayback()
      return
    }

    for (const part of content.modelTurn?.parts || []) {
      const audioData = part.inlineData?.data
      if (audioData) enqueueAudio(audioData, sessionId)
    }

    if (content.turnComplete) {
      turnCompleteRef.current = true
      assistantMessageIdRef.current = null
      userMessageIdRef.current = null
      if (playbackSourcesRef.current.size === 0) {
        setIfMounted(() => setStatus('listening'))
      }
    }
  }

  async function startSession() {
    if (!hasAcceptedAudioNotice || status === 'connecting' || status === 'listening' || status === 'speaking') {
      return
    }

    const sessionId = sessionIdRef.current + 1
    sessionIdRef.current = sessionId
    setupCompleteRef.current = false
    turnCompleteRef.current = false
    messageSequenceRef.current = 0
    userMessageIdRef.current = null
    assistantMessageIdRef.current = null
    conversationMessagesRef.current = []
    setConversation([])
    summaryRequestIdRef.current += 1
    setSessionSummary(null)
    setSummarySaveStatus('idle')
    setSummarySaveError('')
    sessionStartedAtRef.current = null
    speakingDurationMsRef.current = 0
    setError('')
    setNotice('')
    setRemainingSeconds(SESSION_LIMIT_MS / 1000)
    setStatus('connecting')

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode || !window.WebSocket) {
        throw new Error('Live voice requires a current Chrome browser with microphone and AudioWorklet support.')
      }

      const captureContext = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE })
      captureContextRef.current = captureContext
      const playbackContext = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE })
      playbackContextRef.current = playbackContext
      const contextResume = Promise.all([captureContext.resume(), playbackContext.resume()])

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (sessionIdRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      captureStreamRef.current = stream

      if (captureContext.sampleRate !== INPUT_SAMPLE_RATE) {
        throw new Error('This browser could not provide 16 kHz audio input. Try the latest Chrome version.')
      }

      await captureContext.audioWorklet.addModule(livePcmCaptureWorkletUrl)
      if (sessionIdRef.current !== sessionId) return

      const source = captureContext.createMediaStreamSource(stream)
      captureSourceRef.current = source
      const worklet = new AudioWorkletNode(captureContext, 'live-pcm-capture', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      })
      captureWorkletRef.current = worklet
      const silentGain = captureContext.createGain()
      silentGain.gain.value = 0
      silentGainRef.current = silentGain
      source.connect(worklet)
      worklet.connect(silentGain)
      silentGain.connect(captureContext.destination)
      await contextResume

      worklet.port.onmessage = (event) => {
        if (sessionIdRef.current !== sessionId || !setupCompleteRef.current) return
        const currentSocket = socketRef.current
        if (!currentSocket || currentSocket.readyState !== WebSocket.OPEN) return

        if (event.data.rms > 0.008) {
          speakingDurationMsRef.current += (event.data.pcmBuffer.byteLength / 2 / INPUT_SAMPLE_RATE) * 1000
          resetInactivityTimer(sessionId)
        }
        try {
          if (currentSocket.bufferedAmount > 1024 * 1024) {
            stopSession({ errorMessage: 'The connection cannot keep up with the audio stream. Check your network and try again.' })
            return
          }
          currentSocket.send(JSON.stringify({
            realtimeInput: {
              audio: {
                data: pcmBufferToBase64(event.data.pcmBuffer),
                mimeType: 'audio/pcm;rate=16000',
              },
            },
          }))
        } catch {
          stopSession({ errorMessage: 'Audio could not be sent to Gemini Live. Check your connection and try again.' })
        }
      }

      const { token, model, leaseId } = await createLiveToken({
        roomId: room.id,
      })
      if (sessionIdRef.current !== sessionId) {
        releaseLease(leaseId)
        return
      }
      leaseIdRef.current = leaseId

      const socket = new WebSocket(`${LIVE_SOCKET_URL}?access_token=${encodeURIComponent(token)}`)
      socketRef.current = socket
      connectionTimerRef.current = window.setTimeout(() => {
        if (sessionIdRef.current === sessionId && !setupCompleteRef.current) {
          stopSession({ errorMessage: 'Gemini Live did not finish connecting. Check your network and try again.' })
        }
      }, 20000)

      socket.onopen = () => {
        if (sessionIdRef.current !== sessionId) return
        const modelName = model.startsWith('models/') ? model : `models/${model}`
        try {
          socket.send(JSON.stringify({
            setup: {
              model: modelName,
              generationConfig: { responseModalities: ['AUDIO'] },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          }))
        } catch {
          stopSession({ errorMessage: 'Could not configure the Live connection. Please try again.' })
        }
      }
      socket.onmessage = async (event) => {
        if (sessionIdRef.current !== sessionId) return
        try {
          const rawMessage = typeof event.data === 'string' ? event.data : await event.data.text()
          if (sessionIdRef.current !== sessionId) return
          handleLiveMessage(JSON.parse(rawMessage), sessionId)
        } catch {
          if (sessionIdRef.current === sessionId) {
            stopSession({ errorMessage: 'Gemini Live sent an unreadable response. End the session and try again.' })
          }
        }
      }
      socket.onerror = () => {
        if (sessionIdRef.current === sessionId) {
          stopSession({ errorMessage: 'The Live connection failed. Check your network and try again.' })
        }
      }
      socket.onclose = (event) => {
        if (sessionIdRef.current !== sessionId) return
        stopSession({
          errorMessage: event.code === 1000
            ? ''
            : 'The Live connection closed unexpectedly. Check your network and try again.',
        })
      }
    } catch (startError) {
      if (sessionIdRef.current === sessionId) {
        stopSession({ errorMessage: getStartErrorMessage(startError) })
      }
    }
  }

  function acceptAudioNotice() {
    let warning = ''
    try {
      window.localStorage.setItem(AUDIO_NOTICE_KEY, 'true')
    } catch {
      warning = 'Your browser could not save this preference, so the audio notice may appear again next time.'
    }
    setAudioNoticePreference({ accepted: true, warning })
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopSessionRef.current?.({ updateState: false })
    }
  }, [])

  useEffect(() => {
    if (conversationRef.current) {
      conversationRef.current.scrollTop = conversationRef.current.scrollHeight
    }
  }, [conversation])

  const isActive = status === 'connecting' || status === 'listening' || status === 'speaking'
  const statusText = {
    ready: 'Ready to start',
    connecting: 'Connecting',
    listening: 'Listening',
    speaking: 'AI speaking',
    ended: 'Ended',
  }[status]

  return (
    <>
      <Link className="back-link" to="/rooms"><span aria-hidden="true">←</span> All rooms</Link>
      <section className="practice-intro" aria-labelledby="live-page-title">
        <div>
          <p className="eyebrow">LIVE PRACTICE <span className="intro-divider">/</span> {room.language.toUpperCase()}</p>
          <h1 id="live-page-title">{room.topic}</h1>
          <p className="intro-copy">Speak naturally with your AI partner in real time.</p>
        </div>
        <div className="practice-meta">
          <span>{room.level}</span>
          <span>Gemini Live</span>
        </div>
      </section>

      <section className="transcript-panel live-practice-panel" aria-labelledby="live-conversation-title">
        <div className="transcript-heading">
          <div>
            <p className="eyebrow">VOICE SESSION</p>
            <h2 id="live-conversation-title">Live conversation</h2>
          </div>
          <div className={`live-session-status live-status-${status}`} role="status" aria-live="polite">
            <span aria-hidden="true" />
            {statusText}
          </div>
        </div>

        <div className="live-session-meta">
          <p>Time remaining <strong>{formatTime(remainingSeconds)}</strong></p>
          <p>For best results, use headphones.</p>
        </div>

        {!hasAcceptedAudioNotice && (
          <div className="live-audio-notice" role="note">
            <strong>Before your first Live session</strong>
            <p>Your microphone audio is sent to Google for real-time processing. At session end, your spoken transcript is sent to our feedback service for grammar notes. The transcript is not saved by this app.</p>
            {storageWarning && <p className="live-storage-warning">{storageWarning}</p>}
            <button className="create-button" type="button" onClick={acceptAudioNotice}>
              I understand
            </button>
          </div>
        )}

        {hasAcceptedAudioNotice && storageWarning && (
          <p className="live-storage-warning" role="status">{storageWarning}</p>
        )}
        {error && <p className="speech-error" role="alert">{error}</p>}
        {notice && <p className="live-session-notice" role="status">{notice}</p>}

        <div className="live-conversation" ref={conversationRef} aria-live="polite" aria-relevant="additions text">
          {conversation.length ? (
            <ol className="live-message-list">
              {conversation.map((message) => (
                <li className={`live-message live-message-${message.role}`} key={message.id}>
                  <span>{message.role === 'you' ? 'YOU' : 'AI PARTNER'}</span>
                  <p>{message.text}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="transcript-placeholder">
              {status === 'ready'
                ? 'Your conversation will appear here as you speak.'
                : 'No transcript yet. Start speaking when the status shows Listening.'}
            </p>
          )}
        </div>

        <div className="live-controls">
          {!isActive && hasAcceptedAudioNotice && (
            <button className="create-button" type="button" onClick={() => { void startSession() }}>
              {status === 'ended' ? 'Start another session' : 'Start Live session'}
            </button>
          )}
          {isActive && (
            <button className="finish-session-button" type="button" onClick={() => stopSession({ noticeMessage: 'Session ended.' })}>
              End session
            </button>
          )}
        </div>
        <p className="transcript-footnote">Live audio is processed by Google. At session end, your spoken transcript is sent to our feedback service for grammar notes, but it is never saved by this app and is cleared when you leave.</p>
      </section>
      {sessionSummary && (
        <SessionSummary
          language={room.language}
          summary={sessionSummary}
          saveStatus={summarySaveStatus}
          saveError={summarySaveError}
        />
      )}
    </>
  )
}

export default LivePracticePage
