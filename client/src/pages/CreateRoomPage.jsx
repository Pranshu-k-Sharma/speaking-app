import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ModeIcon from '../components/ModeIcon.jsx'
import { DEFAULT_LIVE_PERSONA, DEFAULT_LIVE_SCENARIO, livePersonas, liveScenarios } from '../services/roomOptions.js'

function CreateRoomPage({ onCreateRoom }) {
  const [language, setLanguage] = useState('English')
  const [level, setLevel] = useState('Intermediate')
  const [topic, setTopic] = useState('Everyday conversation')
  const [mode, setMode] = useState('live')
  const [visibility, setVisibility] = useState('public')
  const [scenario, setScenario] = useState(DEFAULT_LIVE_SCENARIO)
  const [persona, setPersona] = useState(DEFAULT_LIVE_PERSONA)
  const [hindiHelp, setHindiHelp] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setIsSaving(true)
    try {
      const roomDetails = {
        language,
        level,
        topic,
        mode,
        visibility: mode === 'live' ? 'private' : visibility,
      }
      if (mode === 'live') {
        Object.assign(roomDetails, { scenario, persona, hindiHelp })
      }
      await onCreateRoom(roomDetails)
      navigate('/rooms')
    } catch (createError) {
      setError(createError.message || 'Could not create your room. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <section className="page-intro" aria-labelledby="page-title">
        <p className="eyebrow">A LITTLE PRACTICE GOES A LONG WAY</p>
        <h1 id="page-title">Make room for<br />a good conversation.</h1>
        <p className="intro-copy">Choose your setting and start speaking at your own pace.</p>
      </section>

      <section className="setup-panel" aria-labelledby="setup-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">GET STARTED</p>
            <h2 id="setup-title">Set up your room</h2>
          </div>
          <span className="step-number">01</span>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field-grid">
            <label className="field">
              <span className="field-label">Practice language</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option>English</option>
                <option>Hindi</option>
                <option>Spanish</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Your level</span>
              <select value={level} onChange={(event) => setLevel(event.target.value)}>
                <option>Beginner</option>
                <option>Intermediate</option>
                <option>Advanced</option>
              </select>
            </label>
          </div>

          <label className="field topic-field">
            <span className="field-label">Conversation topic</span>
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option>Everyday conversation</option>
              <option>Travel and places</option>
              <option>Work and career</option>
              <option>Food and culture</option>
              <option>Hobbies and interests</option>
            </select>
          </label>

          <fieldset className="mode-field">
            <legend className="field-label">Practice mode</legend>
            <div className="mode-options">
              <label className={`mode-option${mode === 'peer' ? ' selected' : ''}`}>
                <input
                  type="radio"
                  name="mode"
                  value="peer"
                  checked={mode === 'peer'}
                  onChange={(event) => setMode(event.target.value)}
                />
                <span className="mode-icon peer-icon" aria-hidden="true"><ModeIcon mode="peer" /></span>
                <span className="mode-copy">
                  <strong>Peer</strong>
                  <small>Practice with other people</small>
                </span>
                <span className="radio-indicator" aria-hidden="true" />
              </label>
              <label className={`mode-option${mode === 'live' ? ' selected' : ''}`}>
                <input
                  type="radio"
                  name="mode"
                  value="live"
                  checked={mode === 'live'}
                  onChange={(event) => setMode(event.target.value)}
                />
                <span className="mode-icon live-icon" aria-hidden="true"><ModeIcon mode="live" /></span>
                <span className="mode-copy">
                  <strong>Live</strong>
                  <small>Speak with Gemini in real time</small>
                </span>
                <span className="radio-indicator" aria-hidden="true" />
              </label>
            </div>
          </fieldset>

          {mode === 'peer' && (
            <label className="field peer-visibility-field">
              <span className="field-label">Room visibility</span>
              <select value={visibility} onChange={(event) => setVisibility(event.target.value)}>
                <option value="public">Public — anyone can join</option>
                <option value="private">Private — invite link required</option>
              </select>
            </label>
          )}

          {mode === 'live' && (
            <>
              <div className="field-grid live-room-options">
                <label className="field">
                  <span className="field-label">Scenario</span>
                  <select value={scenario} onChange={(event) => setScenario(event.target.value)}>
                    {liveScenarios.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Persona</span>
                  <select value={persona} onChange={(event) => setPersona(event.target.value)}>
                    {livePersonas.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              </div>
              <label className="hindi-help-option">
                <input
                  type="checkbox"
                  checked={hindiHelp}
                  onChange={(event) => setHindiHelp(event.target.checked)}
                />
                <span className="hindi-help-copy">
                  <strong>Hindi help</strong>
                  <small>If you struggle, get one short Hindi explanation before continuing in your practice language.</small>
                </span>
              </label>
            </>
          )}

          {error && <p className="speech-error" role="alert">{error}</p>}
          <div className="form-footer">
            <p>Topic and practice details can be changed any time.</p>
            <button className="create-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving room...' : 'Create room'} {!isSaving && <span aria-hidden="true">↗</span>}
            </button>
          </div>
        </form>
      </section>
    </>
  )
}

export default CreateRoomPage