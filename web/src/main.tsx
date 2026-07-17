import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import App from './App'
import TitlePage from './views/TitlePage'
import Reader from './views/Reader'
import GraphView from './views/GraphView'
import Timeline from './views/Timeline'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route element={<App />}>
          <Route index element={<TitlePage />} />
          <Route path="read/:n" element={<Reader />} />
          <Route path="graph" element={<GraphView />} />
          <Route path="timeline" element={<Timeline />} />
        </Route>
      </Routes>
    </HashRouter>
  </StrictMode>,
)
