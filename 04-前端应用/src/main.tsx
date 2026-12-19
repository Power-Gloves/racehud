import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { PageTransition } from './components/PageTransition'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PageTransition><App /></PageTransition>
  </React.StrictMode>,
)
