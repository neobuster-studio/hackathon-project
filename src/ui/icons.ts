// Biểu tượng tự vẽ (SVG, outline 1.5px, dùng currentColor). Chuỗi hằng — không chứa dữ liệu người dùng.
const svg = (body: string, vb = "0 0 24 24") =>
  `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// Logo: hai khung chồng nhau (nhìn lần hai) với đường biên đứt ở giữa
export const LOGO = `<svg viewBox="0 0 28 28" aria-hidden="true">
  <rect x="1" y="1" width="26" height="26" rx="8" fill="#1b1d1f"/>
  <circle cx="11" cy="14" r="5" fill="none" stroke="#dcf1ff" stroke-width="2"/>
  <circle cx="17" cy="14" r="5" fill="none" stroke="#d7f2ee" stroke-width="2"/>
</svg>`;

export const DEVICE = svg(`<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><rect x="9" y="8" width="6" height="5" rx="1"/><path d="M10.5 8V7a1.5 1.5 0 0 1 3 0v1"/>`);
export const CLOUD = svg(`<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11 3.5 3.5 0 0 0 7 18z"/>`);
export const ARROW = svg(`<path d="M5 12h14M13 6l6 6-6 6"/>`);
export const SHIELD = svg(`<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>`);
