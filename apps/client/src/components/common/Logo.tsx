import { Link } from 'react-router-dom'
export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="Multigame — Khám phá">
      <svg width="43" height="34" viewBox="0 0 48 36" fill="none" aria-hidden="true">
        <path
          d="M5 27L15 9L25 27L35 9L44 28"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Multigame</span>
    </Link>
  )
}
