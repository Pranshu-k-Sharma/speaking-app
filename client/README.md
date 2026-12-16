# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Supabase setup

1. Apply the migrations in `../supabase/migrations/` to your Supabase project in timestamp order using the SQL Editor or Supabase CLI.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project API settings, then restart Vite.
4. Add your local app URL (for example `http://localhost:5173`) to Supabase Auth's allowed redirect URLs.
5. To enable Google login, enable Google in Supabase Auth providers, add your Google OAuth client ID and secret there, and add Supabase's callback URL from the provider settings to Google Cloud's authorized redirect URIs.
6. Sign up with email/password or continue with Google. If email confirmation is enabled, confirm your address before signing in.

The browser uses only the Supabase anon/publishable key. RLS protects profile, room, and session records; never put a service-role key in the client.
Live session transcripts are sent to the feedback service after a session ends, but are never stored. Live session records save only speaking duration and filler-word count. Existing saved grammar feedback may contain short quoted mistake fragments.
The final migration adds `rooms` to `supabase_realtime`; the rooms page subscribes only to changes owned by the signed-in user and shows a connection status.

## Free WebRTC TURN relay

Peer calls use public STUN servers by default. To enable TURN relay for restrictive networks, create a free Metered Open Relay account (the free tier includes 20 GB of TURN usage per month) and create a TURN credential.

1. Copy `.env.example` to `.env.local`.
2. Uncomment and set `VITE_METERED_DOMAIN` to the domain shown in your Metered dashboard, such as `yourappname.metered.live`.
3. Uncomment and set `VITE_METERED_TURN_API_KEY` to that credential's API key from **Get credential → Show API Key**. Do not use the account-wide secret key.
4. Restart the Vite development server.

The app fetches the credential's ICE server list when someone joins a call. If TURN is not configured, calls still try STUN and the call page warns that restrictive networks may fail. See the [Open Relay setup guide](https://www.metered.ca/tools/openrelay/) for current account and usage details.
