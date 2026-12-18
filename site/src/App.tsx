import { useEffect } from 'react'
import { usePath } from './router'
import Header from './components/Header'
import Footer from './components/Footer'
import Home from './pages/Home'
import Docs from './pages/Docs'
import Showcase from './pages/Showcase'
import Library from './pages/Library'
import Pro from './pages/Pro'
import { ChalkDefs } from './components/fx'

export default function App() {
  const path = usePath()
  const page = path.startsWith('/docs') ? 'docs' : path.startsWith('/showcase') ? 'showcase' : path.startsWith('/library') ? 'library' : path.startsWith('/pro') ? 'pro' : 'home'
  useEffect(() => {
    if (page === 'home') document.title = 'log-craft: you direct, your agent makes the film'
    if (page === 'showcase') document.title = 'Showcase · log-craft'
    if (page === 'pro') document.title = 'log-craft Pro · our keys, the full library, pay for what you make'
  }, [page])
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <ChalkDefs />
      <Header solid={page !== 'home' && page !== 'pro'} />
      <main className="flex-1">
        {page === 'home' && <Home />}
        {page === 'docs' && <Docs path={path} />}
        {page === 'showcase' && <Showcase />}
        {page === 'library' && <Library />}
        {page === 'pro' && <Pro />}
      </main>
      <Footer />
    </div>
  )
}
