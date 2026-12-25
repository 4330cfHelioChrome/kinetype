import { createRoot } from 'react-dom/client'
import './fonts'
import './styles.css'
import { App } from './ui/App'

createRoot(document.getElementById('root')!).render(<App />)
