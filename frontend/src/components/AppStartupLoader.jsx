import '../styles/startupLoader.css'

export default function AppStartupLoader({ message = 'Loading your data…' }) {
  return (
    <main className="app-startup-screen" role="status" aria-live="polite">
      <div className="app-startup-card">
        <span className="app-startup-brand">i-WASTE</span>
        <div className="app-startup-road" aria-hidden="true">
          <span className="app-startup-road-line" />
          <svg className="app-startup-truck" viewBox="0 0 64 40">
            <path d="M5 7h35v21H5z" fill="#a7ed72" />
            <path d="M40 14h11l8 8v6H40z" fill="#f5fff5" />
            <path d="M44 17h6l5 5H44z" fill="#398b63" />
            <circle cx="18" cy="30" r="5" fill="#10281c" />
            <circle cx="49" cy="30" r="5" fill="#10281c" />
            <circle cx="18" cy="30" r="2" fill="#d3ead5" />
            <circle cx="49" cy="30" r="2" fill="#d3ead5" />
          </svg>
        </div>
        <h1>Preparing your experience</h1>
        <p>{message}</p>
      </div>
    </main>
  )
}
