import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ModeIcon from '../components/ModeIcon.jsx'
import ProfileAvatar from '../components/ProfileAvatar.jsx'
import { getRoomInviteCode } from '../services/dataService.js'
import { DEFAULT_PROFILE, listPublicProfiles } from '../services/profileService.js'
import { DEFAULT_LIVE_PERSONA, DEFAULT_LIVE_SCENARIO, livePersonas, liveScenarios, validateLiveRoomOptions } from '../services/roomOptions.js'
import { formatDuration } from '../services/sessionSummary.js'

const languages = ['English', 'Hindi', 'Spanish']
const levels = ['Beginner', 'Intermediate', 'Advanced']
const modes = ['live', 'peer']

function normalizeRoomMode(mode) {
  return String(mode).toLowerCase() === 'peer' ? 'peer' : 'live'
}

function getOptionLabel(options, value) {
  return options.find((option) => option.value === value)?.label
}

function formatSessionDate(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function RoomsPage({ rooms, sessions, roomsRealtimeStatus, currentUserId, currentProfile, onUpdateRoom, onDeleteRoom }) {
  const [languageFilter, setLanguageFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [modeFilter, setModeFilter] = useState('')
  const [editingRoomId, setEditingRoomId] = useState(null)
  const [editDetails, setEditDetails] = useState(null)
  const [savingRoom, setSavingRoom] = useState(false)
  const [deletingRoomId, setDeletingRoomId] = useState(null)
  const [copyingInviteRoomId, setCopyingInviteRoomId] = useState(null)
  const [copiedInviteRoomId, setCopiedInviteRoomId] = useState(null)
  const [roomActionError, setRoomActionError] = useState('')
  const [ownerProfiles, setOwnerProfiles] = useState({})
  const [ownerProfileError, setOwnerProfileError] = useState('')

  useEffect(() => {
    let active = true
    const otherOwnerIds = [...new Set(rooms
      .map((room) => room.ownerId)
      .filter((ownerId) => ownerId && ownerId !== currentUserId))]
    listPublicProfiles(otherOwnerIds)
      .then((loadedProfiles) => {
        if (active) {
          setOwnerProfiles((current) => ({ ...current, ...loadedProfiles }))
          setOwnerProfileError('')
        }
      })
      .catch((error) => {
        if (active) setOwnerProfileError(error.message || 'Could not load room owner profiles.')
      })

    return () => {
      active = false
    }
  }, [rooms, currentUserId])

  const accessibleRooms = rooms.filter((room) => (
    room.ownerId === currentUserId
    || (normalizeRoomMode(room.mode) === 'peer' && room.visibility === 'public')
  ))
  const visibleRooms = accessibleRooms.filter((room) => (
    (!languageFilter || room.language === languageFilter)
    && (!levelFilter || room.level === levelFilter)
    && (!modeFilter || normalizeRoomMode(room.mode) === modeFilter)
  ))

  function startEditing(room) {
    setEditingRoomId(room.id)
    setEditDetails({
      language: room.language,
      level: room.level,
      topic: room.topic,
      mode: normalizeRoomMode(room.mode),
      scenario: room.scenario ?? DEFAULT_LIVE_SCENARIO,
      persona: room.persona ?? DEFAULT_LIVE_PERSONA,
      hindiHelp: room.hindiHelp ?? false,
    })
    setRoomActionError('')
  }

  async function handleEditSubmit(event, roomId) {
    event.preventDefault()
    setRoomActionError('')
    const topic = editDetails.topic.trim()
    if (!topic) {
      setRoomActionError('Topic cannot be empty.')
      return
    }
    if (editDetails.mode === 'live') {
      try {
        validateLiveRoomOptions(editDetails)
      } catch (validationError) {
        setRoomActionError(validationError.message)
        return
      }
    }

    setSavingRoom(true)
    try {
      await onUpdateRoom(roomId, { ...editDetails, topic })
      setEditingRoomId(null)
      setEditDetails(null)
    } catch (error) {
      setRoomActionError(error.message || 'Could not update this room. Please try again.')
    } finally {
      setSavingRoom(false)
    }
  }

  async function handleDelete(room) {
    if (!window.confirm(`Delete "${room.topic}"? This cannot be undone.`)) return

    setRoomActionError('')
    setDeletingRoomId(room.id)
    try {
      await onDeleteRoom(room.id)
    } catch (error) {
      setRoomActionError(error.message || 'Could not delete this room. Please try again.')
    } finally {
      setDeletingRoomId(null)
    }
  }

  async function handleCopyInvite(room) {
    setRoomActionError('')
    setCopyingInviteRoomId(room.id)
    try {
      const inviteCode = await getRoomInviteCode(room.id)
      const inviteUrl = new URL(`/peer/${encodeURIComponent(room.id)}`, window.location.origin)
      inviteUrl.hash = inviteCode
      await navigator.clipboard.writeText(inviteUrl.toString())
      setCopiedInviteRoomId(room.id)
      window.setTimeout(() => {
        setCopiedInviteRoomId((currentRoomId) => (
          currentRoomId === room.id ? null : currentRoomId
        ))
      }, 1800)
    } catch (error) {
      setRoomActionError(error.message || 'Could not copy the invite link. Please try again.')
    } finally {
      setCopyingInviteRoomId(null)
    }
  }

  return (
    <>
      <section className="rooms-page-intro" aria-labelledby="page-title">
        <div>
          <p className="eyebrow">YOUR PRACTICE</p>
          <h1 id="page-title">Practice rooms</h1>
          <p className="intro-copy">Find a room to join, or pick up where you left off.</p>
        </div>
        <Link className="create-button create-button-link" to="/">
          New room <span aria-hidden="true">↗</span>
        </Link>
      </section>

      <section className="rooms-page-panel" aria-labelledby="room-list-title">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow">SPEAKING PRACTICE</p>
            <h2 id="room-list-title">All rooms <span className="room-count">{visibleRooms.length}</span></h2>
          </div>
          <div className="rooms-heading-meta">
            <span className="rooms-caption">Newest first</span>
            <span className={`rooms-realtime-status rooms-realtime-${roomsRealtimeStatus}`} role="status">
              <span aria-hidden="true" />
              {roomsRealtimeStatus === 'connected'
                ? 'Live updates on'
                : roomsRealtimeStatus === 'error'
                  ? 'Live updates offline'
                  : 'Connecting live updates'}
            </span>
          </div>
        </div>

        <div className="room-filters" role="group" aria-label="Filter rooms">
          <label className="room-filter">
            <span>Language</span>
            <select value={languageFilter} onChange={(event) => setLanguageFilter(event.target.value)}>
              <option value="">All languages</option>
              {languages.map((language) => <option key={language} value={language}>{language}</option>)}
            </select>
          </label>
          <label className="room-filter">
            <span>Level</span>
            <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
              <option value="">All levels</option>
              {levels.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label className="room-filter">
            <span>Mode</span>
            <select value={modeFilter} onChange={(event) => setModeFilter(event.target.value)}>
              <option value="">All modes</option>
              {modes.map((mode) => (
                <option key={mode} value={mode}>{mode.charAt(0).toUpperCase() + mode.slice(1)}</option>
              ))}
            </select>
          </label>
        </div>

        {roomActionError && <p className="room-action-error" role="alert">{roomActionError}</p>}
        {ownerProfileError && <p className="profile-error" role="alert">{ownerProfileError}</p>}

        {accessibleRooms.length === 0 ? (
          <div className="empty-state">
            <div className="empty-art" aria-hidden="true">
              <span className="empty-art-line" />
              <span className="empty-art-dot" />
            </div>
            <h3>No rooms yet.</h3>
            <p>Create a room to choose your language, topic, and practice mode.</p>
            <Link className="text-link" to="/">Set up a room <span aria-hidden="true">↗</span></Link>
          </div>
        ) : visibleRooms.length === 0 ? (
          <div className="empty-state room-filter-empty">
            <h3>No matching rooms.</h3>
            <p>Try changing or clearing your filters.</p>
          </div>
        ) : (
          <ul className="room-list">
            {visibleRooms.map((room) => {
              const mode = normalizeRoomMode(room.mode)
              const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1)
              const isOwner = room.ownerId === currentUserId
              return (
                <li className={`room-item${editingRoomId === room.id ? ' room-item-editing' : ''}`} key={room.id}>
                  <span className={`room-mark ${mode === 'peer' ? 'room-mark-peer' : 'room-mark-live'}`} aria-hidden="true">
                    <ModeIcon mode={mode} />
                  </span>
                  {editingRoomId === room.id ? (
                    <form className="room-edit-form" onSubmit={(event) => handleEditSubmit(event, room.id)}>
                      <label className="room-edit-field">
                        <span>Topic</span>
                        <input
                          required
                          maxLength={120}
                          value={editDetails.topic}
                          onChange={(event) => setEditDetails({ ...editDetails, topic: event.target.value })}
                        />
                      </label>
                      <label className="room-edit-field">
                        <span>Language</span>
                        <select
                          value={editDetails.language}
                          onChange={(event) => setEditDetails({ ...editDetails, language: event.target.value })}
                        >
                          {languages.map((language) => <option key={language}>{language}</option>)}
                        </select>
                      </label>
                      <label className="room-edit-field">
                        <span>Level</span>
                        <select
                          value={editDetails.level}
                          onChange={(event) => setEditDetails({ ...editDetails, level: event.target.value })}
                        >
                          {levels.map((level) => <option key={level}>{level}</option>)}
                        </select>
                      </label>
                      <label className="room-edit-field">
                        <span>Mode</span>
                        <select
                          value={editDetails.mode}
                          onChange={(event) => setEditDetails({ ...editDetails, mode: event.target.value })}
                        >
                          {modes.map((modeOption) => (
                            <option key={modeOption} value={modeOption}>
                              {modeOption.charAt(0).toUpperCase() + modeOption.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {editDetails.mode === 'live' && (
                        <>
                          <label className="room-edit-field">
                            <span>Scenario</span>
                            <select
                              value={editDetails.scenario}
                              onChange={(event) => setEditDetails({ ...editDetails, scenario: event.target.value })}
                            >
                              {liveScenarios.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </select>
                          </label>
                          <label className="room-edit-field">
                            <span>Persona</span>
                            <select
                              value={editDetails.persona}
                              onChange={(event) => setEditDetails({ ...editDetails, persona: event.target.value })}
                            >
                              {livePersonas.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </select>
                          </label>
                          <label className="hindi-help-option room-edit-hindi-help">
                            <input
                              type="checkbox"
                              checked={editDetails.hindiHelp}
                              onChange={(event) => setEditDetails({ ...editDetails, hindiHelp: event.target.checked })}
                            />
                            <span className="hindi-help-copy">
                              <strong>Hindi help</strong>
                              <small>One short Hindi explanation when you struggle.</small>
                            </span>
                          </label>
                        </>
                      )}
                      <div className="room-edit-actions">
                        <button className="room-action-button" type="submit" disabled={savingRoom}>
                          {savingRoom ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          className="room-action-button"
                          type="button"
                          disabled={savingRoom}
                          onClick={() => {
                            setEditingRoomId(null)
                            setEditDetails(null)
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="room-details">
                        <h3>{room.topic}</h3>
                        <p>{room.language} <span>·</span> {room.level}</p>
                        <div className="room-owner-profile">
                          <ProfileAvatar profile={room.ownerId === currentUserId ? currentProfile : ownerProfiles[room.ownerId] || DEFAULT_PROFILE} className="room-owner-avatar" />
                          <span>{room.ownerId === currentUserId ? currentProfile.username : ownerProfiles[room.ownerId]?.username || 'Guest'}</span>
                        </div>
                        {mode === 'live' && (
                          <div className="room-option-tags">
                            {getOptionLabel(liveScenarios, room.scenario) && (
                              <span className="mode-tag live-tag">{getOptionLabel(liveScenarios, room.scenario)}</span>
                            )}
                            {getOptionLabel(livePersonas, room.persona) && (
                              <span className="mode-tag live-tag">{getOptionLabel(livePersonas, room.persona)}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <span className={`mode-tag ${mode === 'peer' ? 'peer-tag' : 'live-tag'}`}>{modeLabel}</span>
                      <span className="mode-tag session-language-tag">
                        {room.visibility === 'private' ? 'Private' : 'Public'}
                      </span>
                      {mode === 'peer' && (
                        <Link className="room-open-link" to={`/peer/${room.id}`} aria-label={`Join ${room.topic} peer room`}>
                          Join <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      {mode === 'live' && (
                        <Link className="room-open-link" to={`/live/${room.id}`} aria-label={`Join ${room.topic} live room`}>
                          Join <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      {isOwner && (
                        <div className="room-owner-actions" role="group" aria-label={`Manage ${room.topic}`}>
                          {mode === 'peer' && room.visibility === 'private' && (
                            <button
                              className="room-action-button"
                              type="button"
                              disabled={copyingInviteRoomId === room.id}
                              onClick={() => handleCopyInvite(room)}
                            >
                              {copyingInviteRoomId === room.id
                                ? 'Copying...'
                                : copiedInviteRoomId === room.id
                                  ? 'Copied'
                                  : 'Copy invite link'}
                            </button>
                          )}
                          <button
                            className="room-action-button"
                            type="button"
                            onClick={() => startEditing(room)}
                          >
                            Edit
                          </button>
                          <button
                            className="room-action-button room-delete-button"
                            type="button"
                            disabled={deletingRoomId === room.id}
                            onClick={() => handleDelete(room)}
                          >
                            {deletingRoomId === room.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <div className="rooms-note">
          <span className="note-mark" aria-hidden="true">i</span>
          <p>You can see rooms you own and public Peer rooms. Only room owners can edit or delete rooms; session summaries remain private.</p>
        </div>
      </section>

      <section className="rooms-page-panel session-history-panel" aria-labelledby="session-history-title">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow">YOUR PRACTICE</p>
            <h2 id="session-history-title">Recent sessions <span className="room-count">{sessions.length}</span></h2>
          </div>
          <span className="rooms-caption">Newest first</span>
        </div>
        {sessions.length === 0 ? (
          <p className="session-history-empty">Finish a session to save its private summary here.</p>
        ) : (
          <ul className="room-list">
            {sessions.map((session) => {
              const room = rooms.find((item) => item.id === session.roomId)
              return (
                <li className="room-item session-history-item" key={session.id}>
                  <span className="room-mark room-mark-session" aria-hidden="true">✓</span>
                  <div className="room-details">
                    <h3>{room?.topic || 'Practice session'}</h3>
                    <p>{formatSessionDate(session.createdAt)}</p>
                    <p>
                      {formatDuration(session.speakingSeconds)} speaking
                      <span>·</span>{session.fillerTotal} filler words
                      <span>·</span>{session.feedbackStatus === 'complete' ? session.mistakes.length : '—'} grammar notes
                    </p>
                    <details className="session-history-disclosure">
                      <summary>View saved summary</summary>
                      <div className="session-history-feedback">
                        <strong>Filler words</strong>
                        {session.fillerItems.length ? (
                          <ul>
                            {session.fillerItems.map(({ phrase, count }) => (
                              <li key={phrase}>{phrase}: {count}</li>
                            ))}
                          </ul>
                        ) : session.fillerTotal > 0
                          ? <p>Phrase details were not saved.</p>
                          : <p>No common filler words detected.</p>}
                        <strong>Grammar</strong>
                        {session.feedbackStatus === 'pending' && <p>Grammar notes are not saved in session history.</p>}
                        {session.feedbackStatus === 'empty' && <p>No transcript was available for feedback.</p>}
                        {session.feedbackStatus === 'error' && <p>Grammar feedback could not be generated.</p>}
                        {session.feedbackStatus === 'complete' && session.mistakes.length === 0 && <p>No clear grammar mistakes found.</p>}
                        {session.mistakes.length > 0 && (
                          <ul>
                            {session.mistakes.map((mistake, index) => (
                              <li key={`${mistake.original}-${index}`}>
                                <span>{mistake.original} → {mistake.correction}</span>
                                <small>{mistake.explanation}</small>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </details>
                  </div>
                  <div className="session-history-tags">
                    <span className={`mode-tag ${session.mode === 'peer' ? 'peer-tag' : 'live-tag'}`}>
                      {session.mode === 'peer' ? 'Peer' : 'Live'}
                    </span>
                    <span className="mode-tag session-language-tag">{session.language}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

export default RoomsPage