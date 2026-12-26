import { Link } from 'react-router-dom'

const css = `
.hh{position:relative;z-index:1;display:flex;align-items:center;min-height:340px;overflow:hidden;background:linear-gradient(135deg,#a9d79a 0%,#7cc072 55%,#5fae62 100%);font-family:inherit}
.hh-inner{position:relative;z-index:1;width:100%;max-width:1200px;margin:0 auto;padding:3.5em 1.5em;box-sizing:border-box}
.hh-copy{max-width:500px}
.hh h1{margin:0 0 8px;color:#0b3d24;font-size:clamp(1.7rem,3vw,2.4rem);line-height:1.15;font-weight:800}
.hh p{margin:0 0 18px;max-width:460px;color:#124a2d;line-height:1.45;font-weight:500}
.hh-actions{display:flex;flex-wrap:wrap;gap:10px}
.hh a{display:inline-flex;align-items:center;min-height:44px;padding:0 1.5em;border:2px solid #111;border-radius:999px;color:#111;font-weight:600;text-decoration:none}
.hh a.hh-main{background:#111;color:#fff}
.hh a:focus-visible{outline:3px solid #fff;outline-offset:2px}
.hh-art{position:absolute;z-index:0;inset:0;width:100%;height:100%;opacity:.6;pointer-events:none}
@media (max-width:820px){.hh-art{opacity:.5}.hh-inner{padding:2.5em 1em}}
`;

const House = ({ x, roof }) => (
  <g transform={`translate(${x} 0)`}>
    <rect x="10" y="140" width="90" height="70" fill="#e9f6df" />
    <path d="M0 146L55 100L110 146Z" fill={roof} />
    <rect x="44" y="172" width="22" height="38" fill="#2e7d46" />
    <rect x="18" y="160" width="18" height="18" fill="#f4d35e" />
    <rect x="74" y="160" width="18" height="18" fill="#f4d35e" />
  </g>
);

const Tree = ({ x, r }) => (
  <g>
    <rect x={x - 4} y="170" width="8" height="40" fill="#1f6b3a" />
    <circle cx={x} cy={170 - r / 2} r={r} fill="#2e7d46" />
  </g>
);

export default function HomeHero() {
  return (
    <section className="hh" aria-labelledby="home-hero-title">
      <style>{css}</style>
      <div className="hh-inner">
        <div className="hh-copy">
          <h1 id="home-hero-title">A cleaner Bagong Silangan starts here.</h1>
          <p>Track garbage trucks, request services, report missed collections, and sell recyclables.</p>
          <div className="hh-actions">
            <Link className="hh-main" to="/services">Request a service</Link>
            <Link to="/tracking">Track the truck</Link>
          </div>
        </div>
      </div>
      <svg className="hh-art" viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        <g transform="translate(610 50) scale(1.12 1.05)">
          <circle cx="470" cy="55" r="28" fill="#f4d35e" />
          <path d="M-100 230Q60 110 250 185T560 160V230Z" fill="#5aa85d" />
          <g fill="#e9f6df" opacity=".7">
            <path d="M-60 70a20 20 0 0 1 26-20 28 28 0 0 1 50 4 18 18 0 0 1 8 34h-72a11 11 0 0 1-12-18Z" />
            <path d="M190 42a16 16 0 0 1 21-16 23 23 0 0 1 41 3 15 15 0 0 1 6 28h-59a9 9 0 0 1-9-15Z" />
          </g>
          <path d="M-10 165C40 60 150 140 200 80S330 40 370 85" fill="none" stroke="#e9f6df" strokeWidth="4" strokeDasharray="3 11" strokeLinecap="round" />
          {[[135, 118], [315, 88], [445, 118]].map(([x, y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path d="M0 0C-4-10-14-15-14-25a14 14 0 1 1 28 0C14-15 4-10 0 0Z" fill="#2e7d46" />
              <circle cy="-25" r="5" fill="#d9f0d0" />
            </g>
          ))}
          <Tree x={-65} r={24} />
          <Tree x={40} r={30} />
          <House x={80} roof="#1f6b3a" />
          <Tree x={225} r={22} />
          <House x={260} roof="#2e7d46" />
          <House x={390} roof="#1f6b3a" />
          <Tree x={525} r={34} />
          <rect x="-100" y="208" width="660" height="22" fill="#2f6b42" />
          <path d="M-100 219H560" stroke="#e9f6df" strokeWidth="3" strokeDasharray="18 14" />
          <g transform="translate(-40 160)">
            <rect width="62" height="44" rx="6" fill="#1f6b3a" />
            <path d="M66 14H86L98 28V44H66Z" fill="#f4d35e" />
            <g fill="#10261a" stroke="#e9f6df" strokeWidth="3">
              <circle cx="18" cy="47" r="9" />
              <circle cx="80" cy="47" r="9" />
            </g>
          </g>
        </g>
      </svg>
    </section>
  );
}
