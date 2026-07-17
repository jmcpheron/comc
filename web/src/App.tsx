import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useApp } from './store'

export default function App() {
  const theme = useApp((s) => s.theme)
  const toggleTheme = useApp((s) => s.toggleTheme)
  const reading = useLocation().pathname.startsWith('/read')
  const cursor = useApp((s) => s.chapterCursor)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  return (
    <>
      <header className="masthead">
        <Link to="/" className="brand">
          Monte <em>Cristo</em>
        </Link>
        <nav>
          <Link to={`/read/${cursor}`} className={`tab${reading ? ' active' : ''}`}>
            Read
          </Link>
          {['Graph', 'Timeline', 'Intrigue'].map((name) => (
            <span key={name} className="tab soon" title="Forthcoming">
              {name} <sup>soon</sup>
            </span>
          ))}
        </nav>
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          title={theme === 'light' ? 'Midnight cell' : 'Daylight'}
        >
          {theme === 'light' ? '☾' : '☀'}
        </button>
      </header>
      <Outlet />
    </>
  )
}
