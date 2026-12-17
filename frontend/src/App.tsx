import { useState } from 'react'
import { LandingPage } from './features/landing/LandingPage'

export default function App() {
  const [notice, setNotice] = useState('')

  return (
    <LandingPage
      notice={notice}
      onPlanTrip={() => setNotice('Route planning is not connected yet.')}
    />
  )
}
