import { useState, useEffect, useRef } from 'react';

interface Language {
  code: string;
  name: string;
}

interface TranscriptEntry {
  speaker: 'AI' | 'USER';
  text: string;
  timestamp: string;
}

interface SessionData {
  call_id: string;
  phone_number: string;
  language: string;
  caller_name: string;
  call_status: string;
  duration_seconds: number;
  transcript: TranscriptEntry[];
  created_at: string;
}

type CallState = 'idle' | 'calling' | 'connected' | 'completed' | 'failed';

function App() {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [language, setLanguage] = useState('en');
  const [languages, setLanguages] = useState<Language[]>([]);
  const [callState, setCallState] = useState<CallState>('idle');
  const [callId, setCallId] = useState<string | null>(null);
  const [session, setSession] = useState<SessionData | null>(null);
  const [error, setError] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Fetch available languages
  useEffect(() => {
    fetch('/api/languages')
      .then(r => r.json())
      .then(data => setLanguages(data.languages || []))
      .catch(() => setLanguages([{ code: 'en', name: 'English' }]));
  }, []);

  // Poll session status while call is active
  useEffect(() => {
    if (!callId || callState === 'idle' || callState === 'completed' || callState === 'failed') {
      if (pollRef.current) clearInterval(pollRef.current);
      return;
    }

    pollRef.current = setInterval(async () => {
      try {
        const resp = await fetch(`/api/session/${callId}`);
        if (!resp.ok) return;
        const data: SessionData = await resp.json();
        setSession(data);

        if (data.call_status === 'connected') setCallState('connected');
        else if (data.call_status === 'completed') { setCallState('completed'); clearInterval(pollRef.current!); }
        else if (data.call_status === 'failed') { setCallState('failed'); clearInterval(pollRef.current!); }
      } catch {}
    }, 2000);

    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [callId, callState]);

  async function initiateCall() {
    if (!phoneNumber.trim()) {
      setError('Please enter a phone number');
      return;
    }
    setError('');
    setCallState('calling');
    setSession(null);

    try {
      const resp = await fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: phoneNumber, language }),
      });
      const data = await resp.json();

      if (!resp.ok) {
        setError(data.message || 'Failed to initiate call');
        setCallState('failed');
        return;
      }

      setCallId(data.call_id);
      setCallState('calling');
    } catch (err: any) {
      setError(err.message || 'Network error');
      setCallState('failed');
    }
  }

  function resetCall() {
    setCallState('idle');
    setCallId(null);
    setSession(null);
    setError('');
  }

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>🎙️ Voice Agent Demo</h1>
        <p style={styles.subtitle}>Gemini Flash Live + Vobiz Telephony</p>

        {callState === 'idle' && (
          <div style={styles.form}>
            <label style={styles.label}>Phone Number</label>
            <input
              style={styles.input}
              type="tel"
              placeholder="+91 9876543210"
              value={phoneNumber}
              onChange={e => setPhoneNumber(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && initiateCall()}
            />

            <label style={styles.label}>Language</label>
            <select
              style={styles.select}
              value={language}
              onChange={e => setLanguage(e.target.value)}
            >
              {languages.map(l => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>

            {error && <p style={styles.error}>{error}</p>}

            <button style={styles.button} onClick={initiateCall}>
              📞 Call Now
            </button>
          </div>
        )}

        {callState === 'calling' && (
          <div style={styles.status}>
            <div style={styles.spinner} />
            <p style={styles.statusText}>Calling {phoneNumber}...</p>
            <p style={styles.statusSubtext}>Waiting for connection</p>
          </div>
        )}

        {callState === 'connected' && (
          <div style={styles.status}>
            <div style={styles.pulseGreen} />
            <p style={styles.statusText}>🔊 Call Connected</p>
            {session?.caller_name && <p style={styles.statusSubtext}>Caller: {session.caller_name}</p>}
            <p style={styles.statusSubtext}>Duration: {session?.duration_seconds || 0}s</p>
          </div>
        )}

        {(callState === 'completed' || callState === 'failed') && (
          <div style={styles.status}>
            <p style={styles.statusText}>
              {callState === 'completed' ? '✅ Call Completed' : '❌ Call Failed'}
            </p>
            {session?.caller_name && <p style={styles.statusSubtext}>Caller: {session.caller_name}</p>}
            {session?.duration_seconds ? <p style={styles.statusSubtext}>Duration: {session.duration_seconds}s</p> : null}
            {error && <p style={styles.error}>{error}</p>}
            <button style={styles.button} onClick={resetCall}>
              🔄 New Call
            </button>
          </div>
        )}

        {/* Transcript */}
        {session?.transcript && session.transcript.length > 0 && (
          <div style={styles.transcriptContainer}>
            <h3 style={styles.transcriptTitle}>Live Transcript</h3>
            <div style={styles.transcriptList}>
              {session.transcript.map((entry, i) => (
                <div key={i} style={entry.speaker === 'AI' ? styles.aiMessage : styles.userMessage}>
                  <span style={styles.speaker}>{entry.speaker === 'AI' ? '🤖 AI' : '👤 User'}:</span>
                  <span style={styles.messageText}>{entry.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    padding: '20px',
  },
  card: {
    background: '#fff',
    borderRadius: '16px',
    padding: '40px',
    maxWidth: '480px',
    width: '100%',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
  },
  title: {
    margin: 0,
    fontSize: '28px',
    color: '#1a1a2e',
    textAlign: 'center' as const,
  },
  subtitle: {
    margin: '8px 0 32px',
    fontSize: '14px',
    color: '#666',
    textAlign: 'center' as const,
  },
  form: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '12px',
  },
  label: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#333',
    marginBottom: '-4px',
  },
  input: {
    padding: '12px 16px',
    fontSize: '16px',
    border: '2px solid #e0e0e0',
    borderRadius: '8px',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  select: {
    padding: '12px 16px',
    fontSize: '16px',
    border: '2px solid #e0e0e0',
    borderRadius: '8px',
    outline: 'none',
    background: '#fff',
  },
  button: {
    marginTop: '16px',
    padding: '14px 24px',
    fontSize: '16px',
    fontWeight: 600,
    color: '#fff',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'transform 0.1s',
  },
  error: {
    color: '#e74c3c',
    fontSize: '13px',
    margin: '4px 0',
  },
  status: {
    textAlign: 'center' as const,
    padding: '24px 0',
  },
  statusText: {
    fontSize: '20px',
    fontWeight: 600,
    color: '#333',
    margin: '16px 0 4px',
  },
  statusSubtext: {
    fontSize: '14px',
    color: '#666',
    margin: '4px 0',
  },
  spinner: {
    width: '40px',
    height: '40px',
    border: '4px solid #e0e0e0',
    borderTop: '4px solid #667eea',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
    margin: '0 auto',
  },
  pulseGreen: {
    width: '20px',
    height: '20px',
    background: '#2ecc71',
    borderRadius: '50%',
    margin: '0 auto',
    animation: 'pulse 1.5s ease-in-out infinite',
  },
  transcriptContainer: {
    marginTop: '24px',
    borderTop: '1px solid #e0e0e0',
    paddingTop: '16px',
  },
  transcriptTitle: {
    fontSize: '16px',
    fontWeight: 600,
    color: '#333',
    margin: '0 0 12px',
  },
  transcriptList: {
    maxHeight: '300px',
    overflowY: 'auto' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '8px',
  },
  aiMessage: {
    padding: '8px 12px',
    background: '#f0f4ff',
    borderRadius: '8px',
    fontSize: '13px',
  },
  userMessage: {
    padding: '8px 12px',
    background: '#f5f5f5',
    borderRadius: '8px',
    fontSize: '13px',
  },
  speaker: {
    fontWeight: 600,
    marginRight: '6px',
  },
  messageText: {
    color: '#333',
  },
};

export default App;
