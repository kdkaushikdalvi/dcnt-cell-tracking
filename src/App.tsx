import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import RequireLogin from './routes/RequireLogin'
import CellEntryPage from './pages/CellEntryPage'
import CellGroupsPage from './pages/CellGroupsPage'
import LoginPage from './pages/LoginPage'
import RegistrationPage from './pages/RegistrationPage'
import RouteConfigPage from './pages/RouteConfigPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RequireLogin><CellEntryPage /></RequireLogin>} />
        <Route path="/cell-groups" element={<RequireLogin><CellGroupsPage /></RequireLogin>} />
        <Route path="/config-line" element={<RequireLogin><RouteConfigPage /></RequireLogin>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registration" element={<RegistrationPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
