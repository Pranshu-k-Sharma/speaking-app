import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileAvatar from '../components/ProfileAvatar.jsx'
import { DEFAULT_PROFILE, normalizeProfile } from '../services/profileService.js'
import { getApiBaseUrl } from '../services/apiUrl.js'
import { io } from 'socket.io-client'
import { getRoomInviteCode } from '../services/dataService.js'
import { supabase } from '../services/supabaseClient.js'

const fallbackIceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
]

const peerCallAudioConstraints = {
  echoCancellation: true,
  noiseSuppression: false,
  autoGainControl: false,
}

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

function PeerCallPage({ roomId, room, profile, onSaveSession }) {
  const [callStatus, setCallStatus] = useState('Ready to join')
  const [error, setError] = useState('')
  const [isInCall, setIsInCall] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [partnerMuted, setPartnerMuted] = useState(false)
  const [socketStatus, setSocketStatus] = useState('disconnected')
  const [peerConnectionState, setPeerConnectionState] = useState('not created')
  const [iceConnectionState, setIceConnectionState] = useState('not created')
  const [hasRemoteAudioTrack, setHasRemoteAudioTrack] = useState(false)
  const [remoteAudioStats, setRemoteAudioStats] = useState(null)
  const [audioStatsUnavailable, setAudioStatsUnavailable] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [partnerPresent, setPartnerPresent] = useState(false)
  const [partnerProfile, setPartnerProfile] = useState({ ...DEFAULT_PROFILE })
  const [remoteStream, setRemoteStream] = useState(null)
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false)
  const [turnRelayReady, setTurnRelayReady] = useState(false)
  const [callStartedAt, setCallStartedAt] = useState(null)
  const [callDuration, setCallDuration] = useState(0)
  const [callLanguage, setCallLanguage] = useState(room?.language || '')
  const socketRef = useRef(null)
  const peerConnectionRef = useRef(null)
  const localStreamRef = useRef(null)
  const peerIdRef = useRef(null)
  const pendingCandidatesRef = useRef([])
  const remoteAudioRef = useRef(null)
  const startingRef = useRef(false)
  const mountedRef = useRef(true)
  const callStartedAtRef = useRef(null)
  const mutedRef = useRef(false)
  const inviteCodeRef = useRef(null)
  const roomIdRef = useRef(roomId)
  const sessionLanguageRef = useRef(room?.language || '')
  const onSaveSessionRef = useRef(onSaveSession)
  roomIdRef.current = roomId
  onSaveSessionRef.current = onSaveSession

  useLayoutEffect(() => {
    const inviteCode = window.location.hash.slice(1)
    if (!inviteCode) return

    if (/^[a-f0-9]{32}$/i.test(inviteCode)) {
      inviteCodeRef.current = inviteCode
    }
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}`,
    )
  }, [])

  useEffect(() => {
    if (!room?.language) return
    sessionLanguageRef.current = room.language
  }, [room?.language])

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
      savePeerSession()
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

  useEffect(() => {
    const peerConnection = peerConnectionRef.current
    if (
      !isInCall
      || !partnerPresent
      || !peerConnection
      || ['disconnected', 'failed', 'closed'].includes(peerConnectionState)
    ) return undefined

    let active = true
    const updateAudioStats = async () => {
      try {
        const reports = await peerConnection.getStats()
        let inboundAudio
        reports.forEach((report) => {
          if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.mediaType === 'audio')) {
            inboundAudio = report
          }
        })
        if (!active || peerConnectionRef.current !== peerConnection) return

        setAudioStatsUnavailable(false)
        setRemoteAudioStats(inboundAudio
          ? { packetsLost: inboundAudio.packetsLost, jitter: inboundAudio.jitter }
          : null)
      } catch {
        if (active && peerConnectionRef.current === peerConnection) {
          setRemoteAudioStats(null)
          setAudioStatsUnavailable(true)
        }
      }
    }

    updateAudioStats()
    const intervalId = window.setInterval(updateAudioStats, 1000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [isInCall, partnerPresent, peerConnectionState])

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
    setPartnerProfile({ ...DEFAULT_PROFILE })
    pendingCandidatesRef.current = []
    callStartedAtRef.current = null
    setSocketStatus('disconnected')
    setPeerConnectionState('not created')
    setIceConnectionState('not created')
    setRemoteAudioStats(null)
    setAudioStatsUnavailable(false)
  }

  function savePeerSession() {
    const startedAt = callStartedAtRef.current
    if (!startedAt) return
    callStartedAtRef.current = null

    const language = sessionLanguageRef.current
    if (!language || !onSaveSessionRef.current) return

    const speakingSeconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
    try {
      Promise.resolve(onSaveSessionRef.current(roomIdRef.current, {
        speakingSeconds,
        fillerTotal: 0,
        mode: 'peer',
        language,
      })).catch((saveError) => {
        if (mountedRef.current) {
          setError(saveError.message || 'Could not save this session.')
        }
      })
    } catch (saveError) {
      if (mountedRef.current) {
        setError(saveError.message || 'Could not save this session.')
      }
    }
  }

  function endCall(status = 'Ready to join') {
    savePeerSession()
    clearCallResources()
    setRemoteStream(null)
    setHasRemoteAudioTrack(false)
    setPartnerPresent(false)
    setIsMuted(false)
    mutedRef.current = false
    setPartnerMuted(false)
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
    let apiBaseUrl
    try {
      apiBaseUrl = getApiBaseUrl()
    } catch (configurationError) {
      setError(configurationError.message)
      setCallStatus('Unable to prepare connection')
      return
    }

    startingRef.current = true
    setIsStarting(true)
    setError('')
    setTurnRelayReady(false)
    setCallStatus('Requesting microphone')

    if (!inviteCodeRef.current && room?.visibility === 'private') {
      try {
        inviteCodeRef.current = await getRoomInviteCode(roomId)
      } catch (inviteError) {
        if (mountedRef.current) {
          setError(inviteError.message || 'Could not load the private room invite.')
          setCallStatus('Unable to load invite')
          setIsStarting(false)
          startingRef.current = false
        }
        return
      }
    }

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
      const localStream = await navigator.mediaDevices.getUserMedia({
        audio: peerCallAudioConstraints,
        video: false,
      })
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
        auth: (callback) => {
          if (!supabase) {
            callback({ accessToken: '' })
            return
          }

          supabase.auth.getSession()
            .then(({ data, error }) => {
              const accessToken = error ? '' : data?.session?.access_token || ''
              if (!accessToken && mountedRef.current) {
                setError('Your sign-in session has expired. Please sign in again.')
              }
              callback({ accessToken })
            })
            .catch(() => {
              if (mountedRef.current) {
                setError('Could not verify your sign-in session. Please sign in again.')
              }
              callback({ accessToken: '' })
            })
        },
      })
      socketRef.current = socket
      setSocketStatus('connecting')
      const peerConnection = new RTCPeerConnection({
        iceServers: iceConfiguration.iceServers,
      })
      peerConnectionRef.current = peerConnection
      setPeerConnectionState(peerConnection.connectionState)
      setIceConnectionState(peerConnection.iceConnectionState)
      localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream))

      peerConnection.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track])
        setRemoteStream(stream)
        if (event.track.kind === 'audio') setHasRemoteAudioTrack(true)
        setPartnerPresent(true)
        markConnected()
      }
      peerConnection.onicecandidate = (event) => {
        if (event.candidate && peerIdRef.current) {
          socket.emit('voice:ice-candidate', {
            roomId,
            candidate: event.candidate.toJSON(),
          })
        }
      }
      peerConnection.onconnectionstatechange = () => {
        setPeerConnectionState(peerConnection.connectionState)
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
      peerConnection.oniceconnectionstatechange = () => {
        setIceConnectionState(peerConnection.iceConnectionState)
      }

      socket.on('connect', () => {
        setSocketStatus('connected')
        const joinPayload = { roomId }
        if (inviteCodeRef.current) joinPayload.inviteCode = inviteCodeRef.current
        socket.timeout(10000).emit('voice:join', joinPayload, async (timeoutError, result) => {
          if (timeoutError) {
            setError('The room did not respond. Check your connection and try again.')
            endCall('Unable to join')
            return
          }
          if (!result?.ok) {
            setError(result?.error || 'Could not join this room.')
            endCall(result?.code === 'AUTH_REQUIRED' ? 'Sign-in required' : 'Unable to join')
            return
          }

          peerIdRef.current = result.peerId
          setPartnerProfile(normalizeProfile(result))
          sessionLanguageRef.current = result.language || sessionLanguageRef.current
          if (sessionLanguageRef.current) setCallLanguage(sessionLanguageRef.current)
          setPartnerPresent(Boolean(result.peerId))
          setPartnerMuted(false)
          socket.emit('voice:mute', { roomId, muted: mutedRef.current })
          setCallStatus(result.peerId ? 'Calling partner' : 'Waiting for a second person')

          if (result.shouldOffer && result.peerId) {
            try {
              const offer = await peerConnection.createOffer()
              await peerConnection.setLocalDescription(offer)
              socket.emit('voice:offer', {
                roomId,
                description: peerConnection.localDescription.toJSON(),
              })
            } catch {
              setError('Could not start the voice connection. Please leave and try again.')
              endCall('Connection failed')
            }
          }
        })
      })
      socket.on('connect_error', (connectionError) => {
        if (socketRef.current !== socket) return
        setSocketStatus('error')
        const code = connectionError.data?.code
        if (code === 'AUTH_REQUIRED') {
          setError('Your sign-in session has expired. Please sign in again.')
          endCall('Sign-in required')
        } else if (code === 'AUTH_UNAVAILABLE') {
          setError('Sign-in verification is temporarily unavailable. Please try again.')
          endCall('Unable to verify sign-in')
        } else {
          setError('Could not reach the signaling server. Check that the server is running.')
          endCall('Connection failed')
        }
      })
      socket.on('disconnect', () => {
        if (socketRef.current === socket && mountedRef.current) {
          setSocketStatus('disconnected')
          setCallStatus('Reconnecting to room')
        }
      })
      socket.on('voice:peer-joined', ({ peerId, username, avatar_key }) => {
        peerIdRef.current = peerId
        setPartnerProfile(normalizeProfile({ username, avatar_key }))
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
      socket.on('voice:mute', ({ muted }) => {
        if (typeof muted === 'boolean') setPartnerMuted(muted)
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
        savePeerSession()
        peerIdRef.current = null
        pendingCandidatesRef.current = []
        callStartedAtRef.current = null
        setCallStartedAt(null)
        setCallDuration(0)
        setPartnerPresent(false)
        setPartnerMuted(false)
        setPartnerProfile({ ...DEFAULT_PROFILE })
        setRemoteStream(null)
        setHasRemoteAudioTrack(false)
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
    mutedRef.current = nextMuted
    socketRef.current?.emit('voice:mute', { roomId, muted: nextMuted })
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
      const inviteUrl = new URL(`/peer/${encodeURIComponent(roomId)}`, window.location.origin)
      let inviteCode = inviteCodeRef.current
      if (!inviteCode && room?.visibility === 'private') {
        inviteCode = await getRoomInviteCode(roomId)
      }
      if (inviteCode) inviteUrl.hash = inviteCode
      await navigator.clipboard.writeText(inviteUrl.toString())
      setInviteCopied(true)
      window.setTimeout(() => setInviteCopied(false), 1800)
    } catch {
      setError('Could not copy the invite link. Please try again.')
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
          <span>{room?.language || callLanguage || 'English'}</span>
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
            <ProfileAvatar profile={profile} className="participant-avatar" />
            <strong>{profile?.username || 'Guest'}</strong>
            <span className="participant-caption">{isStarting ? 'Requesting microphone' : isInCall ? (isMuted ? 'Microphone muted' : 'Microphone on') : 'Not connected'}</span>
          </div>
          <div className="stage-divider" aria-hidden="true"><span>↔</span></div>
          <div className={`participant${partnerPresent ? ' participant-remote' : ''}`}>
            <ProfileAvatar profile={partnerProfile} className="participant-avatar partner-avatar" />
            <strong>{partnerPresent ? partnerProfile.username : 'Waiting for partner'}</strong>
            <span className="participant-caption">{partnerPresent ? (partnerMuted ? 'Microphone muted' : callStatus === 'Connected' ? 'Connected' : 'Joining the call') : 'Share the room invite'}</span>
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
            Tap to enable audio
          </button>
        )}
        {error && <p className="speech-error" role="alert">{error}</p>}
        <div className="connection-diagnostics" role="group" aria-label="Connection diagnostics">
          <strong>Connection diagnostics</strong>
          <dl>
            <div><dt>Socket</dt><dd>{socketStatus}</dd></div>
            <div><dt>Peer connection</dt><dd>{peerConnectionState}</dd></div>
            <div><dt>ICE connection</dt><dd>{iceConnectionState}</dd></div>
            <div><dt>Remote audio track</dt><dd>{hasRemoteAudioTrack ? 'Received' : 'Not received'}</dd></div>
            <div><dt>Local mic muted</dt><dd>{isMuted ? 'Yes' : 'No'}</dd></div>
          </dl>
          <p className="audio-stats-line">
            {audioStatsUnavailable
              ? 'Inbound audio stats unavailable'
              : `Packets lost: ${remoteAudioStats?.packetsLost ?? '—'} · Jitter: ${remoteAudioStats?.jitter == null ? '—' : `${(remoteAudioStats.jitter * 1000).toFixed(1)} ms`}`}
          </p>
        </div>
        <p className="peer-call-note">Allow microphone access to join. Calls are peer-to-peer and not recorded by this app.</p>
        {import.meta.env.DEV && !turnRelayReady && <p className="turn-relay-note">TURN relay is not configured. Calls may fail on restrictive networks; add free Open Relay credentials to client/.env.local.</p>}
        <audio ref={remoteAudioRef} autoPlay playsInline />
      </section>
    </>
  )
}

export default PeerCallPage
