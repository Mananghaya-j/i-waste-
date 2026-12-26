import managementLogo from '../assets/managementLogo.jpg'

const css = `
.th{position:relative;display:flex;align-items:center;min-height:464px;overflow:hidden;
  background:linear-gradient(135deg,#a9d79a 0%,#7cc072 55%,#5fae62 100%);color:#0b3d24;font-family:inherit}
.th-copy{position:relative;z-index:1;width:100%;max-width:1200px;margin:0 auto;padding:3.5em 1.5em;box-sizing:border-box}
.th h1{margin:0 0 24px;max-width:520px;color:#0b3d24;font-size:clamp(2rem,5vw,3.5rem);line-height:1.08;font-weight:800}
.th p{margin:0;max-width:480px;color:#124a2d;font-size:clamp(1rem,2vw,1.25rem);line-height:1.5;font-weight:500}
.th button{display:inline-flex;align-items:center;margin-top:32px;min-height:48px;padding:0 1.75em;border:0;border-radius:999px;background:#111;color:#fff;font:inherit;font-weight:600;cursor:pointer}
.th button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.th-art{position:absolute;inset:0;width:100%;height:100%;opacity:.6}
@media (max-width:820px){.th-art{opacity:.5}.th-copy{padding:2.5em 1em}}
`;

const Pin = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0C-5-12-17-18-17-30a17 17 0 1 1 34 0C17-18 5-12 0 0Z" fill="#2e7d46" />
    <circle cy="-30" r="6" fill="#d9f0d0" />
  </g>
);

const Leaf = ({ x, y, r, s = 1 }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} fill="none" stroke="#3f8f4f" strokeWidth="3" opacity=".55">
    <path d="M0 0C-50-40-40-110 0-150C40-110 50-40 0 0ZM0 0V-125" />
  </g>
);

export default function TrackingHero({ onShowLocation }) {
  return (
    <section className="th" aria-labelledby="tracking-hero-title">
      <style>{css}</style>
      <div className="th-copy">
        <h1 id="tracking-hero-title">Track your garbage truck.</h1>
        <p>Check the route map to see whether the truck has arrived, which street it is on now, and which streets it has already covered.</p>
        <button type="button" onClick={onShowLocation}>Show my location</button>
      </div>
      <svg className="th-art" viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        <g fill="#e9f6df" opacity=".55">
          <path d="M545 70a22 22 0 0 1 28-22 30 30 0 0 1 55 4 20 20 0 0 1 8 38H558a12 12 0 0 1-13-20Z" />
          <path d="M850 45a16 16 0 0 1 22-15 24 24 0 0 1 43 3 15 15 0 0 1 4 29h-60a10 10 0 0 1-9-17Z" />
        </g>
        <Leaf x={545} y={330} r={-22} />
        <Leaf x={770} y={330} r={24} s={0.8} />
        <path d="M520 360C560 250 700 230 800 270s130 80 120 90Z" fill="#6fb667" opacity=".55" />
        <path d="M686 118C760 40 850 110 880 180S990 190 1040 120" fill="none" stroke="#e9f6df" strokeWidth="4" strokeDasharray="4 12" strokeLinecap="round" />
        <Pin x={818} y={118} />
        <g transform="translate(0 8)">
          <rect x="600" y="230" width="120" height="84" fill="#e9f6df" />
          <path d="M584 238L660 180L736 238Z" fill="#1f6b3a" />
          <rect x="646" y="265" width="30" height="49" rx="3" fill="#2e7d46" />
          <rect x="612" y="255" width="24" height="24" rx="3" fill="#f4d35e" />
          <rect x="686" y="255" width="24" height="24" rx="3" fill="#f4d35e" />
          <ellipse cx="740" cy="304" rx="22" ry="14" fill="#3a9a52" />
        </g>
        <g transform="translate(660 176) scale(1.4)"><Pin x={0} y={0} /></g>
        <g transform="translate(800 20)">
          <rect width="360" height="320" fill="#74bb6c" opacity=".6" />
          <g fill="#8fcb82" opacity=".9">
            <rect x="14" y="14" width="90" height="80" rx="10" />
            <rect x="120" y="14" width="90" height="120" rx="10" />
            <rect x="236" y="14" width="110" height="70" rx="10" />
            <rect x="14" y="110" width="90" height="100" rx="10" />
            <rect x="236" y="100" width="110" height="100" rx="10" />
            <rect x="14" y="226" width="120" height="80" rx="10" />
            <rect x="160" y="150" width="50" height="156" rx="10" />
            <rect x="236" y="216" width="110" height="90" rx="10" />
          </g>
          <Pin x={60} y={70} /><Pin x={150} y={120} /><Pin x={290} y={60} /><Pin x={280} y={185} /><Pin x={70} y={250} />
          <circle cx="180" cy="215" r="7" fill="#f2994a" />
        </g>
        <rect y="330" width="1200" height="30" fill="#2f6b42" />
        <path d="M0 345H1200" stroke="#e9f6df" strokeWidth="3" strokeDasharray="18 14" />
        <g transform="translate(900 190) scale(.8)">
          <path d="M0 25Q0 5 20 5H155V110H0Z" fill="#1f6b3a" />
          <rect x="112" y="38" width="34" height="42" rx="4" fill="#e9f6df" />
          <image href={managementLogo} x="114" y="40" width="30" height="38" preserveAspectRatio="xMidYMid meet" style={{ mixBlendMode: 'multiply' }} />
          <path d="M165 40H215L245 75V110H165Z" fill="#f4d35e" />
          <path d="M178 50H209L229 75H178Z" fill="#e9f6df" />
          <g fill="none" stroke="#e9f6df" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M62 45L78 28L94 45M102 58L108 80L86 84M66 84L46 80L54 58" />
          </g>
          <g fill="#10261a" stroke="#e9f6df" strokeWidth="6">
            <circle cx="45" cy="115" r="21" /><circle cx="198" cy="115" r="21" />
          </g>
        </g>
      </svg>
    </section>
  );
}
