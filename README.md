# Voice Agent Demo — Gemini Flash Live + Vobiz

A demo application that lets you enter a phone number, call it using Vobiz telephony, and connect the call to a Gemini Flash Live AI voice agent.

## Architecture

```
Frontend (React) → Backend (Fastify) → Vobiz API (telephony)
                                      → Gemini Live API (AI voice)
```

**Flow:**
1. User enters a phone number in the frontend and clicks "Call Now"
2. Backend sends a call request to Vobiz API
3. Vobiz calls the phone number and connects a bidirectional audio WebSocket
4. Backend bridges the WebSocket audio to Gemini Flash Live API
5. Gemini handles the conversation with real-time voice AI
6. Live transcript shown in the frontend

## Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Fill in your credentials in .env
npm run dev
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on http://localhost:5173 and proxies `/api` requests to the backend on port 3001.

## Required Credentials

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google AI API key with Gemini access |
| `VOBIZ_AUTH_ID` | Vobiz account auth ID |
| `VOBIZ_AUTH_TOKEN` | Vobiz account auth token |
| `VOBIZ_FROM_NUMBER` | Your Vobiz caller ID number |
| `PUBLIC_URL` | Public HTTPS URL for WebSocket callbacks |

## API Endpoints

- `POST /api/call` — Initiate a call (`{ phone_number, language }`)
- `GET /api/session/:callId` — Get call session with transcript
- `GET /api/sessions` — List all sessions
- `GET /api/languages` — List supported languages
- `GET /health` — Health check
