export const DEFAULT_LIVE_SCENARIO = 'free_chat'
export const DEFAULT_LIVE_PERSONA = 'friendly_friend'

export const liveScenarios = [
  { value: 'free_chat', label: 'Free chat' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'job_interview', label: 'Job interview' },
  { value: 'airport_travel', label: 'Airport/travel' },
  { value: 'shopping', label: 'Shopping' },
  { value: 'doctor_visit', label: 'Doctor visit' },
]

export const livePersonas = [
  { value: 'friendly_friend', label: 'Friendly friend' },
  { value: 'strict_teacher', label: 'Strict teacher' },
  { value: 'interviewer', label: 'Interviewer' },
]

const scenarioValues = new Set(liveScenarios.map(({ value }) => value))
const personaValues = new Set(livePersonas.map(({ value }) => value))

export function normalizeLiveRoomOptions({ scenario, persona, hindiHelp }) {
  return {
    scenario: scenario ?? DEFAULT_LIVE_SCENARIO,
    persona: persona ?? DEFAULT_LIVE_PERSONA,
    hindiHelp: hindiHelp ?? false,
  }
}

export function validateLiveRoomOptions(options) {
  if (!scenarioValues.has(options.scenario)) {
    throw new Error('Choose a supported Live scenario.')
  }
  if (!personaValues.has(options.persona)) {
    throw new Error('Choose a supported Live persona.')
  }
  if (typeof options.hindiHelp !== 'boolean') {
    throw new Error('Hindi help must be enabled or disabled.')
  }
}
