# Speaking Practice App

## Goal
Help people build speaking confidence by creating a room, choosing a language, and practicing aloud. Launch with solo AI conversations; add peer practice after the solo experience is validated.

## Structure
```text
client/                 # React + Vite
	src/
		components/
		pages/
		services/            # API and speech/AI integrations
		App.jsx
server/                  # Node + Express
	src/
		routes/
		controllers/
		services/            # AI, room, and speech providers
		app.js
```

## MVP Screens
1. **Home / Room setup** - create a room and choose a language.
2. **Solo practice** - speak with an AI partner; show the conversation and basic turn/status controls.
3. **Session summary** - review the conversation and simple speaking feedback.

**Later:** Peer mode, including room discovery, joining, and live practice with other users.
