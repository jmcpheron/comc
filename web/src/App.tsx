import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useApp } from './store'
import SpoilerDial from './views/SpoilerDial'

export default function App() {
  const theme = useApp((s) => s.theme)
  const toggleTheme = useApp((s) => s.toggleTheme)
  const { pathname } = useLocation()
  const readingPlace = useApp((s) => s.readingPlace)
  const readHref = `/read/${readingPlace.chapter}?p=${readingPlace.paragraph}`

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
          <Link to={readHref} className={`tab${pathname.startsWith('/read') ? ' active' : ''}`}>
            Read
          </Link>
          <Link to="/graph" className={`tab${pathname.startsWith('/graph') ? ' active' : ''}`}>
            Graph
          </Link>
          <Link to="/timeline" className={`tab${pathname.startsWith('/timeline') ? ' active' : ''}`}>
            Timeline
          </Link>
          <span className="tab soon" title="Forthcoming">
            Intrigue <sup>soon</sup>
          </span>
        </nav>
        <SpoilerDial />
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
