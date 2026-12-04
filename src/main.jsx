import { createRoot } from 'react-dom/client'
import App from './App'
import Popout from './Popout'
import './styles.css'

const popoutId = new URLSearchParams(location.search).get('popout')

createRoot(document.getElementById('root')).render(popoutId ? <Popout id={popoutId} /> : <App />)
