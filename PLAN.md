# Speaking Practice App

## Goal
Help people build speaking confidence by creating a room, choosing a language, and practicing aloud. Start with real-time AI conversations, then expand peer practice.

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
2. **Live practice** - speak with an AI partner in real time; show the conversation and session controls.
3. **Session summary** - review simple speaking feedback.

**Later:** Peer mode, including room discovery, joining, and live practice with other users.
