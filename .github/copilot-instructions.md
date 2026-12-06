# Speaking Practice App Instructions

## Goal
Help users build speaking confidence by creating a room, choosing a language, and practicing aloud. Prioritize solo AI practice before peer sessions.

## Tech Stack
- Client: React with Vite.
- Server: Node.js with Express.

## Folder Structure
```text
client/
	src/
		components/
		pages/
		services/       # API and speech integrations
		App.jsx
server/
	index.js          # Current Express entry point
	src/              # Add routes, controllers, and services here as the server grows
```

## Coding Rules
- Use React functional components.
- Use async/await for asynchronous operations and handle errors.
- Load configuration and secrets from environment variables; never hardcode API keys.
- Keep frontend API calls and backend route/business logic in their respective service modules.

## Build Order
1. Room UI: create a room and choose a language.
2. Solo AI mode: enable speaking practice with an AI partner.
3. Peer mode: add live user-to-user practice with WebRTC.
4. Feedback: summarize sessions and provide simple speaking feedback.
