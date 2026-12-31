const TYPES = [
  { id: 'ILLEGAL_DUMPING', title: 'Illegal dumping', text: 'Waste left where it should not be.', icon: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5' },
  { id: 'MISSED_COLLECTION', title: 'Missed collection', text: 'The truck skipped your street.', icon: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4z' },
  { id: 'OTHER', title: 'Other complaint', text: 'Water, drainage, septic, wastewater, or another concern.', icon: 'M12 3a9 9 0 100 18 9 9 0 000-18ZM12 8v5m0 3h.01' },
]

const STEPS = ['Choose a report type', 'Add the details', 'Save your reference number and track']

const css = `
.rp-steps{display:flex;flex-wrap:wrap;gap:10px 28px;margin:0 0 18px;padding:0;list-style:none;font-size:.875rem;color:#4f6157}
.rp-steps li{display:flex;align-items:center;gap:8px}
.rp-steps b{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#e0f1e6;color:#0f5a3c}
.rp-steps li.is-on{color:#10281c;font-weight:600}
.rp-steps li.is-on b{background:#0f5a3c;color:#fff}
.rp{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin:0 0 20px}
.rp button{display:flex;gap:16px;align-items:center;padding:22px;border:2px solid #dce8e0;border-radius:18px;background:#fff;color:#10281c;font:inherit;text-align:left;cursor:pointer;transition:border-color .2s,transform .2s,box-shadow .2s}
.rp button:hover{transform:translateY(-3px);border-color:#0f5a3c;box-shadow:0 10px 24px rgba(15,90,60,.14)}
.rp button:focus-visible{outline:3px solid #1f9d63;outline-offset:2px}
.rp button[aria-pressed='true']{background:#0f5a3c;border-color:#0f5a3c;color:#fff}
.rp svg{flex:none;width:52px;height:52px;padding:12px;box-sizing:border-box;border-radius:14px;background:#e0f1e6;color:#0f5a3c}
.rp button[aria-pressed='true'] svg{background:rgba(255,255,255,.16);color:#fff}
.rp strong{display:block;font-size:1.1rem}
.rp small{display:block;margin-top:4px;font-size:.875rem;opacity:.8}
@media (prefers-reduced-motion:reduce){.rp button{transition:none}.rp button:hover{transform:none}}
`

export default function ReportTypePicker({ value, onChange }) {
  const step = value ? 1 : 0

  function choose(id) {
    onChange(id)
    requestAnimationFrame(() => document.getElementById('report-form')?.scrollIntoView({ behavior: 'smooth' }))
  }

  return (
    <div className="report-type-picker">
      <style>{css}</style>
      <ol className="rp-steps">
        {STEPS.map((label, index) => (
          <li key={label} className={index === step ? 'is-on' : ''} aria-current={index === step ? 'step' : undefined}>
            <b>{index + 1}</b>{label}
          </li>
        ))}
      </ol>
      <div className="rp" role="group" aria-label="Choose a report type">
        {TYPES.map((type) => (
          <button key={type.id} type="button" aria-pressed={value === type.id} onClick={() => choose(type.id)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={type.icon} />
            </svg>
            <span><strong>{type.title}</strong><small>{type.text}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}
