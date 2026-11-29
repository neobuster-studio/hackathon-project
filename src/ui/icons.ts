// Hand-drawn icons (SVG, 1.5px outline, currentColor). Constant strings — no user data.
const svg = (body: string, vb = "0 0 24 24") =>
  `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// Logo: two interlocking rings tilted like a second glance; where they overlap is the green lens (same as public/favicon.svg)
export const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 512 512">
<defs>
  <linearGradient id="sl-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#020617"/></linearGradient>
  <linearGradient id="sl-rim" x1="0" y1="140" x2="0" y2="372" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6e0ee"/></linearGradient>
  <linearGradient id="sl-blue" x1="0" y1="140" x2="0" y2="372" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#1e40af"/></linearGradient>
  <radialGradient id="sl-glow" cx="256" cy="230" r="110" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a7f3d0"/><stop offset=".55" stop-color="#34d399"/><stop offset="1" stop-color="#059669"/></radialGradient>
  <filter id="sl-sh" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.5"/></filter>
  <clipPath id="sl-topc"><rect x="196" y="98" width="120" height="120"/></clipPath>
  <clipPath id="sl-botc"><rect x="196" y="294" width="120" height="120"/></clipPath>
  <mask id="sl-mR" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g clip-path="url(#sl-topc)"><circle cx="206" cy="256" r="110" fill="none" stroke="#000" stroke-width="68"/></g></mask>
  <mask id="sl-mL" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g clip-path="url(#sl-botc)"><circle cx="306" cy="256" r="110" fill="none" stroke="#000" stroke-width="68"/></g></mask>
</defs>
<rect width="512" height="512" rx="114" fill="url(#sl-bg)"/>
<g transform="rotate(-35 256 256)">
  <path d="M256 158.02 A110 110 0 0 1 256 353.98 A110 110 0 0 1 256 158.02 Z" fill="#4ade80"/>
  <ellipse cx="236" cy="214" rx="12" ry="30" transform="rotate(18 236 214)" fill="#fff" opacity=".45"/>
  <g filter="url(#sl-sh)">
    <circle cx="306" cy="256" r="110" fill="none" stroke="url(#sl-rim)" stroke-width="40" mask="url(#sl-mR)"/>
    <circle cx="206" cy="256" r="110" fill="none" stroke="url(#sl-rim)" stroke-width="40" mask="url(#sl-mL)"/>
    <g clip-path="url(#sl-botc)"><circle cx="306" cy="256" r="110" fill="none" stroke="url(#sl-rim)" stroke-width="40"/></g>
  </g>
</g>
</svg>`;

export const SHIELD = svg(`<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>`);
