export function Logo({ light = false }) {
  return (
    <a className="fw-logo" href="/" aria-label="Foodly">
      <span className="fw-logo-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 13.9V20h12v-6.1" />
          <path d="M6 14a4 4 0 1 1 1.5-7.7A4.5 4.5 0 0 1 16.5 6.3 4 4 0 1 1 18 14" />
        </svg>
      </span>
      <span style={{ color: light ? '#fff' : 'var(--fw-navy)' }}>Foodly</span>
    </a>
  )
}

export function Stars({ rating = 4.5 }) {
  return (
    <span className="fw-stars" role="img" aria-label={`Note ${rating} sur 5`}>
      <span className="fw-stars-bg">★★★★★</span>
      <span className="fw-stars-fg" style={{ width: `${(rating / 5) * 100}%` }}>★★★★★</span>
    </span>
  )
}

export function Check() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function Arrow() {
  return (
    <svg className="fw-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

export function Sparkle() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l2.1 6.1a2 2 0 0 0 1.3 1.3l6.1 2.1-6.1 2.1a2 2 0 0 0-1.3 1.3L12 21.5l-2.1-6.1a2 2 0 0 0-1.3-1.3L2.5 12l6.1-2.1a2 2 0 0 0 1.3-1.3z" />
    </svg>
  )
}
