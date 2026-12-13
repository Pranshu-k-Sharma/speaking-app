import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { io } from 'socket.io-client'

const fallbackIceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
]

async function loadIceConfiguration() {
  const domain = import.meta.env.VITE_METERED_DOMAIN?.trim()
  const apiKey = import.meta.env.VITE_METERED_TURN_API_KEY?.trim()

  if (!domain && !apiKey) {
    return { iceServers: fallbackIceServers, hasTurnRelay: false }
  }
  if (!domain || !apiKey) {
    throw new Error('Configure both Metered TURN variables in client/.env.local.')
  }

  let endpoint
  try {
    endpoint = new URL(`https://${domain}`)
  } catch {
    throw new Error('The Metered domain is not a valid hostname.')
  }
  if (endpoint.hostname !== domain || endpoint.pathname !== '/') {
    throw new Error('The Metered domain must be a hostname such as yourapp.metered.live.')
  }
  endpoint.pathname = '/api/v1/turn/credentials'
  endpoint.searchParams.set('apiKey', apiKey)

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 10000)
  let response
  try {
    response = await fetch(endpoint, { signal: controller.signal })
  } catch (fetchError) {
    if (fetchError.name === 'AbortError') {
      throw new Error('Loading TURN relay credentials timed out. Check your connection and try again.', { cause: fetchError })
    }
    throw new Error('Could not load TURN relay credentials. Check the Metered settings in client/.env.local.', { cause: fetchError })
  } finally {
    window.clearTimeout(timeoutId)
  }

  if (!response.ok) {
    throw new Error(`The TURN relay returned HTTP ${response.status}. Check the Metered domain and API key.`)
  }

  let iceServers
  try {
    iceServers = await response.json()
  } catch (jsonError) {
    throw new Error('The TURN relay returned invalid credentials. Check your Metered configuration.', { cause: jsonError })
  }
  if (!Array.isArray(iceServers) || !iceServers.some((server) => {
    const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls]
    return urls.some((url) => typeof url === 'string' && /^turns?:/i.test(url))
      && server.username
      && server.credential
  })) {
    throw new Error('The Metered response did not include a usable TURN server.')
  }

  return {
    iceServers: [...iceServers, fallbackIceServers[0]],
    hasTurnRelay: true,
  }
}

function PeerCallPage({ roomId, room }) {
  const [callStatus, setCallStatus] = useState('Ready to join')
  const [error, setError] = useState('')
  const [isInCall, setIsInCall] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [partnerPresent, setPartnerPresent] = useState(false)
  const [remoteStream, setRemoteStream] = useState(null)
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false)
  const [turnRelayReady, setTurnRelayReady] = useState(false)
  const [callStartedAt, setCallStartedAt] = useState(null)
  const [callDuration, setCallDuration] = useState(0)
  const socketRef = useRef(null)
  const peerConnectionRef = useRef(null)
  const localStreamRef = useRef(null)
  const peerIdRef = useRef(null)
  const pendingCandidatesRef = useRef([])
  const remoteAudioRef = useRef(null)
  const startingRef = useRef(false)
  const mountedRef = useRef(true)
  const callStartedAtRef = useRef(null)

  const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
  const inviteUrl = `${window.location.origin}/peer/${roomId}`

  useEffect(() => {
    const audio = remoteAudioRef.current
    if (!audio) return

    audio.srcObject = remoteStream
    if (remoteStream) {
      audio.play()
        .then(() => {
          if (mountedRef.current) setAudioPlaybackBlocked(false)
        })
        .catch(() => {
          if (mountedRef.current) setAudioPlaybackBlocked(true)
        })
    }
  }, [remoteStream])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const socket = socketRef.current
      socketRef.current = null
      socket?.emit('voice:leave')
      socket?.disconnect()
      peerConnectionRef.current?.close()
      localStreamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  useEffect(() => {
    if (!callStartedAt) return undefined

    const updateDuration = () => {
      setCallDuration(Math.floor((Date.now() - callStartedAt) / 1000))
    }
    updateDuration()
    const intervalId = window.setInterval(updateDuration, 1000)
    return () => window.clearInterval(intervalId)
  }, [callStartedAt])

  function clearCallResources() {
    const socket = socketRef.current
    socketRef.current = null
    socket?.emit('voice:leave')
    socket?.disconnect()
    peerConnectionRef.current?.close()
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    peerConnectionRef.current = null
    localStreamRef.current = null
    peerIdRef.current = null
    pendingCandidatesRef.current = []
    callStartedAtRef.current = null
  }

  function endCall(status = 'Ready to join') {
    clearCallResources()
    setRemoteStream(null)
    setPartnerPresent(false)
    setIsMuted(false)
    setIsInCall(false)
    setIsStarting(false)
    setAudioPlaybackBlocked(false)
    setCallStartedAt(null)
    setCallDuration(0)
    setCallStatus(status)
    startingRef.current = false
  }

  async function addPendingCandidates(peerConnection) {
    const candidates = pendingCandidatesRef.current
    pendingCandidatesRef.current = []
    await Promise.all(candidates.map((candidate) => peerConnection.addIceCandidate(candidate)))
  }

  function markConnected() {
    if (!callStartedAtRef.current) {
      const startedAt = Date.now()
      callStartedAtRef.current = startedAt
      setCallStartedAt(startedAt)
    }
    setCallStatus('Connected')
  }

  async function startCall() {
    if (startingRef.current || socketRef.current) return
    startingRef.current = true
    setIsStarting(true)
    setError('')
    setTurnRelayReady(false)
    setCallStatus('Requesting microphone')

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access requires a secure context. Open this app on localhost or over HTTPS.')
      setCallStatus('Ready to join')
      setIsStarting(false)
      startingRef.current = false
      return
    }

    setCallStatus('Preparing connection')
    let iceConfiguration
    try {
      iceConfiguration = await loadIceConfiguration()
    } catch (configurationError) {
      if (mountedRef.current) {
        setError(configurationError.message)
        setCallStatus('Unable to prepare connection')
        setIsStarting(false)
        startingRef.current = false
      }
      return
    }
    if (!mountedRef.current) return
    setTurnRelayReady(iceConfiguration.hasTurnRelay)
    setCallStatus('Requesting microphone')

    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (!mountedRef.current) {
        localStream.getTracks().forEach((track) => track.stop())
        return
      }

      localStreamRef.current = localStream
      setIsStarting(false)
      setIsInCall(true)
      setCallStatus('Connecting to room')

      const socket = io(apiBaseUrl, {
        autoConnect: false,
        timeout: 10000,
        reconnectionAttempts: 3,
      })
      socketRef.current = socket
      const peerConnection = new RTCPeerConnection({
        iceServers: iceConfiguration.iceServers,
      })
      peerConnectionRef.current = peerConnection
      localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream))

      peerConnection.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track])
        setRemoteStream(stream)
        setPartnerPresent(true)
        markConnected()
      }
      peerConnection.onicecandidate = (event) => {
        if (event.candidate && peerIdRef.current) {
          socket.emit('voice:ice-candidate', {
            roomId,
            to: peerIdRef.current,
            candidate: event.candidate.toJSON(),
          })
        }
      }
      peerConnection.onconnectionstatechange = () => {
        if (peerConnection.connectionState === 'connected') {
          markConnected()
        } else if (peerConnection.connectionState === 'failed') {
          setCallStatus('Connection failed')
          setError('The voice connection failed. Try again, or use a network with TURN relay support.')
        } else if (peerConnection.connectionState === 'disconnected') {
          setCallStatus('Connection interrupted')
        } else if (peerConnection.connectionState === 'connecting') {
          setCallStatus('Connecting to partner')
        }
      }

      socket.on('connect', () => {
        socket.timeout(10000).emit('voice:join', { roomId }, async (timeoutError, result) => {
          if (timeoutError) {
            setError('The room did not respond. Check your connection and try again.')
            endCall('Unable to join')
            return
          }
          if (!result?.ok) {
            setError(result?.error || 'Could not join this room.')
            endCall('Unable to join')
            return
          }

          peerIdRef.current = result.peerId
          setPartnerPresent(Boolean(result.peerId))
          setCallStatus(result.peerId ? 'Calling partner' : 'Waiting for a second person')

          if (result.shouldOffer && result.peerId) {
            try {
              const offer = await peerConnection.createOffer()
              await peerConnection.setLocalDescription(offer)
              socket.emit('voice:offer', {
                roomId,
                to: result.peerId,
                description: peerConnection.localDescription.toJSON(),
              })
            } catch {
              setError('Could not start the voice connection. Please leave and try again.')
              endCall('Connection failed')
            }
          }
        })
      })
      socket.on('connect_error', () => {
        if (socketRef.current !== socket) return
        setError('Could not reach the signaling server. Check that the server is running.')
        endCall('Connection failed')
      })
      socket.on('disconnect', () => {
        if (socketRef.current === socket && mountedRef.current) {
          setCallStatus('Reconnecting to room')
        }
      })
      socket.on('voice:peer-joined', ({ peerId }) => {
        peerIdRef.current = peerId
        setPartnerPresent(true)
        setCallStatus('Partner joined. Connecting...')
      })
      socket.on('voice:offer', async ({ from, description }) => {
        try {
          peerIdRef.current = from
          await peerConnection.setRemoteDescription(description)
          await addPendingCandidates(peerConnection)
          const answer = await peerConnection.createAnswer()
          await peerConnection.setLocalDescription(answer)
          socket.emit('voice:answer', {
            roomId,
            to: from,
            description: peerConnection.localDescription.toJSON(),
          })
        } catch {
          setError('Could not accept the voice connection. Please leave and try again.')
          endCall('Connection failed')
        }
      })
      socket.on('voice:answer', async ({ description }) => {
        try {
          await peerConnection.setRemoteDescription(description)
          await addPendingCandidates(peerConnection)
        } catch {
          setError('Could not complete the voice connection. Please leave and try again.')
          endCall('Connection failed')
        }
      })
      socket.on('voice:ice-candidate', async ({ candidate }) => {
        try {
          if (peerConnection.remoteDescription) {
            await peerConnection.addIceCandidate(candidate)
          } else {
            pendingCandidatesRef.current.push(candidate)
          }
        } catch {
          setError('A network route could not be established for this call.')
        }
      })
      socket.on('voice:peer-left', () => {
        peerIdRef.current = null
        pendingCandidatesRef.current = []
        callStartedAtRef.current = null
        setCallStartedAt(null)
        setCallDuration(0)
        setPartnerPresent(false)
        setRemoteStream(null)
        setCallStatus('Waiting for a second person')
      })
      socket.connect()
    } catch (mediaError) {
      clearCallResources()
      const messages = {
        NotAllowedError: 'Microphone permission was denied. Allow microphone access in your browser settings.',
        NotFoundError: 'No microphone was found. Connect a microphone and try again.',
        NotReadableError: 'The microphone is already in use by another app.',
      }
      if (mountedRef.current) {
        setError(messages[mediaError.name] || 'Could not access the microphone.')
        setCallStatus('Ready to join')
        setIsInCall(false)
        setIsStarting(false)
        startingRef.current = false
      }
      localStreamRef.current?.getTracks().forEach((track) => track.stop())
      localStreamRef.current = null
    }
  }

  function toggleMute() {
    const nextMuted = !isMuted
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted
    })
    setIsMuted(nextMuted)
  }

  async function enableRemoteAudio() {
    try {
      await remoteAudioRef.current?.play()
      setAudioPlaybackBlocked(false)
    } catch {
      setError('Audio playback is blocked. Check your browser sound permissions.')
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setInviteCopied(true)
      window.setTimeout(() => setInviteCopied(false), 1800)
    } catch {
      setError('Could not copy the invite link. Copy the room URL from your browser address bar.')
    }
  }

  const formattedDuration = `${Math.floor(callDuration / 60).toString().padStart(2, '0')}:${(callDuration % 60).toString().padStart(2, '0')}`

  return (
    <>
      <Link className="back-link" to="/rooms"><span aria-hidden="true">←</span> All rooms</Link>
      <section className="practice-intro peer-intro" aria-labelledby="page-title">
        <div>
          <p className="eyebrow">PEER PRACTICE <span className="intro-divider">/</span> ROOM {roomId}</p>
          <h1 id="page-title">{room?.topic || 'Voice room'}</h1>
          <p className="intro-copy">Join with a friend for a live, audio-only conversation.</p>
        </div>
        <div className="practice-meta">
          <span>{room?.language || 'English'}</span>
          <span>{room?.level || 'Open level'}</span>
        </div>
      </section>

      <section className="peer-call-panel" aria-labelledby="call-title">
        <div className="peer-call-heading">
          <div>
            <p className="eyebrow">LIVE ROOM</p>
            <h2 id="call-title">Voice conversation</h2>
          </div>
          <div className="call-heading-status">
            {callStartedAt && <span className="call-duration" aria-label={`Call duration ${formattedDuration}`}>{formattedDuration}</span>}
            <span className={`call-state${isInCall ? ' call-state-active' : ''}`} role="status" aria-live="polite">
              <span className="call-state-dot" aria-hidden="true" />
              {callStatus}
            </span>
          </div>
        </div>

        <div className="participant-stage">
          <div className={`participant${isInCall ? ' participant-local' : ''}`}>
            <span className="participant-avatar" aria-hidden="true">Y</span>
            <strong>You</strong>
            <span className="participant-caption">{isStarting ? 'Requesting microphone' : isInCall ? (isMuted ? 'Microphone muted' : 'Microphone on') : 'Not connected'}</span>
          </div>
          <div className="stage-divider" aria-hidden="true"><span>↔</span></div>
          <div className={`participant${partnerPresent ? ' participant-remote' : ''}`}>
            <span className="participant-avatar partner-avatar" aria-hidden="true">{partnerPresent ? 'P' : '+'}</span>
            <strong>{partnerPresent ? 'Partner' : 'Waiting for partner'}</strong>
            <span className="participant-caption">{partnerPresent ? (callStatus === 'Connected' ? 'Connected' : 'Joining the call') : 'Share the room invite'}</span>
          </div>
        </div>

        <div className="peer-call-controls">
          <div className="room-invite">
            <span className="invite-label">ROOM ID</span>
            <code>{roomId}</code>
            <button className="invite-button" type="button" onClick={copyInvite}>
              {inviteCopied ? 'Copied' : 'Copy invite link'}
            </button>
          </div>
          <div className="call-buttons">
            {!isInCall ? (
              <button className="mic-button" type="button" onClick={startCall} disabled={isStarting}>
                <span className="mic-button-dot" aria-hidden="true" />
                {isStarting ? 'Connecting...' : 'Join voice room'}
              </button>
            ) : (
              <>
                <button className={`mute-button${isMuted ? ' muted' : ''}`} type="button" onClick={toggleMute} aria-pressed={isMuted}>
                  {isMuted ? 'Unmute microphone' : 'Mute microphone'}
                </button>
                <button className="leave-call-button" type="button" onClick={() => endCall('Call ended')}>
                  Leave call
                </button>
              </>
            )}
          </div>
        </div>
        {audioPlaybackBlocked && (
          <button className="enable-audio-button" type="button" onClick={enableRemoteAudio}>
            Enable partner audio
          </button>
        )}
        {error && <p className="speech-error" role="alert">{error}</p>}
        <p className="peer-call-note">Allow microphone access to join. Calls use WebRTC audio; your microphone stream is not recorded by this app.</p>
        {!turnRelayReady && <p className="turn-relay-note">TURN relay is not configured. Calls may fail on restrictive networks; add free Open Relay credentials to client/.env.local.</p>}
        <audio ref={remoteAudioRef} autoPlay playsInline />
      </section>
    </>
  )
}

export default PeerCallPage
