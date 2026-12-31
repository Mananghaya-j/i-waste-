const css = `
.rh{position:relative;display:flex;align-items:center;min-height:464px;overflow:hidden;background:linear-gradient(135deg,#a9d79a 0%,#7cc072 55%,#5fae62 100%);font-family:inherit}
.rh-inner{position:relative;z-index:1;width:100%;max-width:1200px;margin:0 auto;padding:3.5em 1.5em;box-sizing:border-box}
.rh-copy{max-width:520px}
.rh h1{margin:0 0 24px;color:#0b3d24;font-size:clamp(2rem,5vw,3.5rem);line-height:1.08;font-weight:800}
.rh p{margin:0;max-width:480px;color:#124a2d;font-size:clamp(1rem,2vw,1.25rem);line-height:1.5;font-weight:500}
.rh-art{position:absolute;z-index:0;inset:0;width:100%;height:100%;opacity:.6;pointer-events:none}
@media (max-width:820px){.rh-art{opacity:.5}.rh-inner{padding:2.5em 1em}}
`

export default function ReportsHero() {
  return (
    <section className="rh" aria-labelledby="reports-hero-title">
      <style>{css}</style>
      <div className="rh-inner">
        <div className="rh-copy">
          <h1 id="reports-hero-title">See a problem? Submit a complaint.</h1>
          <p>Report water pollution, drainage, septic tank, wastewater, illegal dumping, or missed collection. Sign in to submit and track your complaint.</p>
        </div>
      </div>
      <svg className="rh-art" viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        <g transform="translate(520 75) scale(1.1)">
          <path d="M0 230Q120 130 290 185T620 150V230Z" fill="#5aa85d" />
          <g fill="#e9f6df" opacity=".7">
            <path d="M40 66a20 20 0 0 1 26-20 28 28 0 0 1 50 4 18 18 0 0 1 8 34H52a11 11 0 0 1-12-18Z" />
            <path d="M510 52a16 16 0 0 1 21-16 23 23 0 0 1 41 3 15 15 0 0 1 6 28h-59a9 9 0 0 1-9-15Z" />
          </g>
          <g fill="#1f6b3a">
            <path d="M80 210c-18-34 4-58 26-62l-8-16 16 6 14-8-6 18c24 6 42 34 22 62Z" />
            <path d="M150 210c-10-24 4-40 18-43l-5-11 11 4 9-5-4 12c18 4 28 24 14 43Z" fill="#2e7d46" />
          </g>
          <path d="M145 118C135 100 112 88 112 62a33 33 0 1 1 66 0c0 26-23 38-33 56Z" fill="#f4d35e" />
          <path d="M145 46v20M145 78v1" stroke="#10261a" strokeWidth="7" strokeLinecap="round" />
          <path d="M195 80C240 40 280 130 325 100" fill="none" stroke="#e9f6df" strokeWidth="4" strokeDasharray="3 11" strokeLinecap="round" />
          <rect x="335" y="30" width="110" height="180" rx="18" fill="#10261a" />
          <rect x="343" y="42" width="94" height="156" rx="10" fill="#e9f6df" />
          <rect x="355" y="54" width="70" height="52" rx="8" fill="#a9d79a" />
          <circle cx="390" cy="80" r="13" fill="none" stroke="#0f5a3c" strokeWidth="5" />
          <path d="M357 122h66M357 136h66M357 150h42" stroke="#7cc072" strokeWidth="6" strokeLinecap="round" />
          <rect x="357" y="166" width="66" height="20" rx="10" fill="#0f5a3c" />
          <circle cx="500" cy="120" r="34" fill="#2e7d46" />
          <path d="M484 120l11 11 22-23" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <g fill="#2e7d46"><rect x="567" y="170" width="8" height="40" /><circle cx="571" cy="150" r="30" /></g>
          <rect y="208" width="620" height="22" fill="#2f6b42" />
          <path d="M0 219H620" stroke="#e9f6df" strokeWidth="3" strokeDasharray="18 14" />
        </g>
      </svg>
    </section>
  )
}
