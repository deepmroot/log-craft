import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Lenis from 'lenis'
import './index.css'
import App from './App'

// Smooth scroll for the whole site; anchors scroll smoothly too. Off for people who ask for less motion.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const lenis = new Lenis({ lerp: 0.09, anchors: { offset: -80 } })
  ;(window as unknown as { lenis: Lenis }).lenis = lenis
  const raf = (t: number) => { lenis.raf(t); requestAnimationFrame(raf) }
  requestAnimationFrame(raf)
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
