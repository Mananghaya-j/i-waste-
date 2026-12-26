import SiteNavbar from '../components/SiteNavbar.jsx'
import seal from '../assets/barangayLogo.png'
import swmLogo from '../assets/managementLogo.jpg'
import art from '../assets/about-art.svg'

const BESWMC = [
  ['Chair', 'Punong Barangay Hon. Wilfredo L. Cara'],
  ['Co-Chair', 'Kgd. Gerry Toledo'],
  ['SWM Head', 'Mr. Ferdinand Garcia'],
]

const COUNCIL = ['Fed Marcelo', 'Edith Ocampo', 'Franz Quijano', 'Winsell B. Cordora', 'Jun Quizon', 'Pat Suarez', 'Gerry Toledo']

const STAFF = [
  ['SK Chairperson', 'Pia Odo'],
  ['Secretary', 'Beberly C. Galang'],
  ['Treasurer', 'Richard Orines'],
  ['Executive Officer (Ex-O)', 'Eduardo Cuaresma'],
  ['Admin', 'Lheng Nalangan'],
]

const HOTLINES = [
  ['BPSO Office (Barangay)', [['0908-490-1819', '+639084901819']]],
  ['CCTV Office (Barangay)', [['0936-749-2602', '+639367492602']]],
  ['Bureau of Fire Protection', [['0994-545-0417', '+639945450417']]],
  ['BHERT (Emergency)', [['0951-515-7591', '+639515157591'], ['8-856-5647', '+63288565647']]],
]

const css = `
.ab{position:relative;isolation:isolate;overflow:hidden;background:#eff5f1;color:#10281c;padding-bottom:3em}
.ab::before{position:fixed;z-index:0;inset:104px 0 0;background:url('${swmLogo}') center 52%/min(620px,68vw) auto no-repeat;content:'';opacity:.05;pointer-events:none}
.ab-hero,.ab-wrap{position:relative;z-index:1}
.ab-wrap{max-width:1100px;margin:0 auto;padding:0 1.25em;display:grid;gap:40px}
.ab-hero{background:linear-gradient(135deg,#a9d79a,#5fae62);padding:2.5em 1.25em;margin-bottom:36px;text-align:center}
.ab-hero img{width:96px;height:96px;margin:0 8px;border-radius:50%;background:#fff;object-fit:contain}
.ab-hero img.ab-art{display:block;width:100%;max-width:900px;height:auto;margin:20px auto -2.5em;border-radius:0;background:none}
.ab h1{margin:14px 0 6px;font-size:clamp(1.8rem,4vw,2.6rem);color:#0b3d24}
.ab h2{margin:0 0 14px;font-size:1.4rem}
.ab p{margin:0;line-height:1.6}
.ab-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.ab-card{background:#fff;border:1px solid #dce8e0;border-radius:16px;padding:18px}
.ab-card small{display:block;color:#4f6157;margin-bottom:4px}
.ab-card h3{margin:0 0 6px;font-size:1.05rem}
.ab-captain{background:#0f5a3c;color:#fff;text-align:center;margin-bottom:14px}
.ab-captain small{color:#cfe8d9}
.ab-sos{display:flex;align-items:center;gap:16px;border-radius:16px;padding:18px;color:#fff;text-decoration:none;background:#b3201f}
.ab-sos.qc{background:#12398f}
.ab-sos b{font-size:2.6rem;line-height:1}
.ab a.ab-num{display:block;font-size:1.25rem;font-weight:700;color:#0f5a3c;padding:4px 0}
.ab-wrap section{position:relative}
.ab-wrap{position:relative;z-index:0}
.ab-wrap section::before,.ab-wrap section::after{content:'';position:absolute;z-index:-1;width:170px;height:298px;background:url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%20120%20210%27%20fill%3D%27none%27%20stroke%3D%27%234f9a55%27%20stroke-width%3D%272.5%27%20stroke-linecap%3D%27round%27%3E%3Cpath%20d%3D%27M60%20208C-5%20160%205%2065%2070%204C120%2075%20118%20160%2060%20208ZM60%20208L68%2040%27/%3E%3C/svg%3E") center/contain no-repeat;opacity:.45;pointer-events:none}
.ab-wrap section::after{top:-20px;right:max(-160px,calc((1100px - 100vw) / 2));transform:rotate(22deg)}
.ab-wrap section::before{bottom:-60px;left:max(-140px,calc((1100px - 100vw) / 2));width:120px;height:210px;transform:rotate(-28deg)}
.ab-about{width:100%;max-width:none;margin:0 auto;text-align:center;font-size:1.15rem}
.ab-hero img.ab-art{display:block;width:calc(100% + 2.5em);max-width:none;height:240px;object-fit:cover;object-position:bottom;margin:20px -1.25em -2.5em;border-radius:0;background:none}
`

export default function AboutPage() {
  return (
    <div className="ab">
      <style>{css}</style>
      <SiteNavbar />
      <header className="ab-hero">
        <img src={seal} alt="Barangay Bagong Silangan seal" />
        <img src={swmLogo} alt="Barangay Solid Waste Management logo" />
        <h1>About i-WASTE</h1>
        <p>Barangay Bagong Silangan, District II, Quezon City</p>
        <img className="ab-art" src={art} alt="" />
      </header>

      <main className="ab-wrap">
        <section>
          <h2>About the app</h2>
          <p className="ab-about">i-WASTE is an application that helps residents of Barangay Bagong Silangan track garbage trucks, request services, report concerns, and sell recyclables, while helping barangay administrators manage waste collection and reduce landfill waste.</p>
        </section>

        <section>
          <h2>Ecological &amp; Solid Waste Management Committee (BESWMC)</h2>
          <div className="ab-grid">
            {BESWMC.map(([role, name]) => (
              <div key={role} className="ab-card"><small>{role}</small><strong>{name}</strong></div>
            ))}
          </div>
        </section>

        <section>
          <h2>Barangay officials</h2>
          <div className="ab-card ab-captain"><small>Punong Barangay</small><strong>Wilfredo L. Cara</strong></div>
          <div className="ab-grid">
            {COUNCIL.map((name) => (
              <div key={name} className="ab-card"><small>Kagawad</small><strong>{name}</strong></div>
            ))}
            {STAFF.map(([role, name]) => (
              <div key={role} className="ab-card"><small>{role}</small><strong>{name}</strong></div>
            ))}
          </div>
        </section>

        <section>
          <h2>Emergency hotlines</h2>
          <div className="ab-grid" style={{ marginBottom: 14 }}>
            <a className="ab-sos" href="tel:911"><b>911</b><span>National Emergency Hotline</span></a>
            <a className="ab-sos qc" href="tel:122"><b>122</b><span>Quezon City Emergency Hotline</span></a>
          </div>
          <div className="ab-grid">
            {HOTLINES.map(([office, numbers]) => (
              <div key={office} className="ab-card">
                <small>{office}</small>
                {numbers.map(([label, dial]) => <a key={dial} className="ab-num" href={`tel:${dial}`}>{label}</a>)}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
