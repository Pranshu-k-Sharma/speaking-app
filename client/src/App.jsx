import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useParams } from 'react-router-dom'
import AuthPage from './pages/AuthPage.jsx'
import CreateRoomPage from './pages/CreateRoomPage.jsx'
import LivePracticePage from './pages/LivePracticePage.jsx'
import PeerCallPage from './pages/PeerCallPage.jsx'
import RoomsPage from './pages/RoomsPage.jsx'
import SoloPracticePage from './pages/SoloPracticePage.jsx'
import { createRoom as insertRoom, createSession, deleteRoom, listRooms, listSessions, mapRoom, updateRoom, updateSession } from './services/dataService.js'
import { supabase, supabaseConfigError } from './services/supabaseClient.js'
import './App.css'

function SoloRoomRoute({ rooms, onSaveSession, onUpdateSession }) {
  const { roomId } = useParams()
  const room = rooms.find((item) => String(item.id) === roomId && String(item.mode).toLowerCase() === 'solo')

  return room
    ? <SoloPracticePage room={room} onSaveSession={onSaveSession} onUpdateSession={onUpdateSession} />
    : <Navigate to="/rooms" replace />
}

function PeerRoomRoute({ rooms }) {
  const { roomId } = useParams()
  const room = rooms.find((item) => String(item.id) === roomId && String(item.mode).toLowerCase() === 'peer')

  return <PeerCallPage roomId={roomId} room={room} />
}

function LiveRoomRoute({ rooms }) {
  const { roomId } = useParams()
  const room = rooms.find((item) => String(item.id) === roomId && String(item.mode).toLowerCase() === 'live')

  return room
    ? <LivePracticePage room={room} />
    : <Navigate to="/rooms" replace />
}

function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [authError, setAuthError] = useState('')
  const [rooms, setRooms] = useState([])
  const [sessions, setSessions] = useState([])
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')
  const [roomsRealtimeStatus, setRoomsRealtimeStatus] = useState('disconnected')
  const [actionError, setActionError] = useState('')
  const currentUserIdRef = useRef(null)

  useEffect(() => {
    if (!supabase) return undefined

    let active = true
    const applyAuthSession = (session) => {
      const nextUser = session?.user || null
      const nextUserId = nextUser?.id || null
      if (currentUserIdRef.current !== nextUserId) {
        currentUserIdRef.current = nextUserId
        setRooms([])
        setSessions([])
        setDataError('')
        setActionError('')
        setDataLoading(Boolean(nextUserId))
        setRoomsRealtimeStatus(nextUserId ? 'connecting' : 'disconnected')
      }
      setUser(nextUser)
      setAuthError('')
      setAuthLoading(false)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      applyAuthSession(session)
    })

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setAuthError(`Could not restore your sign-in: ${error.message}`)
        } else {
          applyAuthSession(data.session)
        }
        setAuthLoading(false)
      })
      .catch((error) => {
        if (!active) return
        setAuthError(`Could not restore your sign-in: ${error.message}`)
        setAuthLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!user?.id) return undefined

    let active = true
    let roomEventVersion = 0
    let roomsLoaded = false
    let sessionsLoaded = false
    let realtimeReady = false
    let roomRefreshPromise = null

    function finishLoading() {
      if (active && roomsLoaded && sessionsLoaded) {
        setDataLoading(false)
      }
    }

    async function refreshRooms() {
      if (roomRefreshPromise) return roomRefreshPromise

      roomRefreshPromise = (async () => {
        let version
        let loadedRooms
        do {
          version = roomEventVersion
          loadedRooms = await listRooms()
        } while (active && version !== roomEventVersion)

        if (!active) return
        setRooms(loadedRooms)
        roomsLoaded = true
        finishLoading()
      })()

      try {
        await roomRefreshPromise
      } finally {
        roomRefreshPromise = null
      }
    }

    function refreshRoomsSafely() {
      refreshRooms().catch((error) => {
        if (!active) return
        roomsLoaded = true
        setDataError(error.message || 'Could not load rooms.')
        finishLoading()
      })
    }

    const channel = supabase
      .channel(`rooms:${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'rooms',
      }, (payload) => {
        if (!active) return
        roomEventVersion += 1

        if (payload.eventType === 'DELETE') {
          setRooms((currentRooms) => currentRooms.filter((room) => room.id !== payload.old.id))
          return
        }

        const room = mapRoom(payload.new)
        setRooms((currentRooms) => [
          ...currentRooms.filter((item) => item.id !== room.id),
          room,
        ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)))
      })
      .subscribe((status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') {
          realtimeReady = true
          setRoomsRealtimeStatus('connected')
          refreshRoomsSafely()
          return
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          realtimeReady = true
          setRoomsRealtimeStatus('error')
          refreshRoomsSafely()
          finishLoading()
        }
      })

    refreshRoomsSafely()

    const timeoutId = window.setTimeout(() => {
      if (!active || realtimeReady) return
      realtimeReady = true
      setRoomsRealtimeStatus('error')
      refreshRoomsSafely()
      finishLoading()
    }, 10000)

    listSessions(user.id)
      .then((loadedSessions) => {
        if (!active) return
        setSessions(loadedSessions)
      })
      .catch((error) => {
        if (active) setDataError(error.message || 'Could not load your sessions.')
      })
      .finally(() => {
        if (!active) return
        sessionsLoaded = true
        finishLoading()
      })

    return () => {
      active = false
      window.clearTimeout(timeoutId)
      supabase.removeChannel(channel)
    }
  }, [user?.id])

  async function handleCreateRoom(roomDetails) {
    const room = await insertRoom(user.id, roomDetails)
    setRooms((currentRooms) => [
      ...currentRooms.filter((item) => item.id !== room.id),
      room,
    ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)))
    return room
  }

  async function handleUpdateRoom(roomId, roomDetails) {
    const room = await updateRoom(user.id, roomId, roomDetails)
    setRooms((currentRooms) => [
      ...currentRooms.filter((item) => item.id !== room.id),
      room,
    ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)))
    return room
  }

  async function handleDeleteRoom(roomId) {
    await deleteRoom(user.id, roomId)
    setRooms((currentRooms) => currentRooms.filter((room) => room.id !== roomId))
  }

  async function handleSaveSession(roomId, summary) {
    const session = await createSession(user.id, roomId, summary)
    setSessions((currentSessions) => [session, ...currentSessions])
    return session
  }

  async function handleUpdateSession(sessionId, summary) {
    const session = await updateSession(user.id, sessionId, summary)
    setSessions((currentSessions) => currentSessions.map((item) => (
      item.id === session.id ? session : item
    )))
    return session
  }

  async function handleSignOut() {
    setActionError('')
    try {
      const { error } = await supabase.auth.signOut()
      if (error) setActionError(`Could not sign out: ${error.message}`)
    } catch (error) {
      setActionError(`Could not sign out: ${error.message || 'Please try again.'}`)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/" aria-label="Say Hello home">
          <span className="brand-mark" aria-hidden="true">s.</span>
          <span>say hello</span>
        </NavLink>
        {user && (
          <>
            <nav className="topbar-nav" aria-label="Main navigation">
              <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Create room
              </NavLink>
              <NavLink to="/rooms" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Rooms <span className="nav-count">{rooms.length}</span>
              </NavLink>
            </nav>
            <div className="topbar-account">
              <span className="topbar-email">{user.email}</span>
              <button className="sign-out-button" type="button" onClick={handleSignOut}>Sign out</button>
            </div>
          </>
        )}
      </header>

      <main className="workspace">
        {!supabase ? (
          <section className="auth-panel" aria-labelledby="setup-title">
            <p className="eyebrow">SUPABASE SETUP</p>
            <h1 id="setup-title">Connect your project.</h1>
            <p className="auth-copy">{supabaseConfigError}</p>
            <p className="auth-copy">Copy <code>client/.env.example</code> to <code>client/.env.local</code>, add your Supabase project URL and anon key, then restart Vite.</p>
          </section>
        ) : authLoading ? (
          <p className="app-status" role="status">Restoring your account...</p>
        ) : authError ? (
          <div className="app-error" role="alert">{authError}</div>
        ) : !user ? (
          <AuthPage supabase={supabase} />
        ) : dataLoading ? (
          <p className="app-status" role="status">Loading rooms and sessions...</p>
        ) : (
          <>
            {dataError && (
              <div className="app-error" role="alert">
                {dataError}
                <button type="button" onClick={() => window.location.reload()}>Reload</button>
              </div>
            )}
            {actionError && <div className="app-error" role="alert">{actionError}</div>}
            <Routes>
              <Route path="/" element={<CreateRoomPage onCreateRoom={handleCreateRoom} />} />
              <Route
                path="/rooms"
                element={(
                  <RoomsPage
                    rooms={rooms}
                    sessions={sessions}
                    roomsRealtimeStatus={roomsRealtimeStatus}
                    currentUserId={user.id}
                    onUpdateRoom={handleUpdateRoom}
                    onDeleteRoom={handleDeleteRoom}
                  />
                )}
              />
              <Route
                path="/rooms/:roomId"
                element={<SoloRoomRoute rooms={rooms} onSaveSession={handleSaveSession} onUpdateSession={handleUpdateSession} />}
              />
              <Route path="/live/:roomId" element={<LiveRoomRoute rooms={rooms} />} />
              <Route path="/peer/:roomId" element={<PeerRoomRoute rooms={rooms} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </>
        )}
      </main>
      <footer className="site-footer">
        <span>say hello</span>
        <span>One conversation at a time.</span>
      </footer>
    </div>
  )
}

export default App
