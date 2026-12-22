import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Cpu, Wifi } from 'lucide-react'
import RequireLogin from './routes/RequireLogin'
import CellEntryPage from './pages/CellEntryPage'
import CellGroupsPage from './pages/CellGroupsPage'
import LoginPage from './pages/LoginPage'
import ModulesPage from './pages/ModulesPage'
import PacksPage from './pages/PacksPage'
import PlaceholderPage from './pages/PlaceholderPage'
import RegistrationPage from './pages/RegistrationPage'
import RouteConfigPage from './pages/RouteConfigPage'
import WirelessScannerPage from './pages/WirelessScannerPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RequireLogin><CellEntryPage /></RequireLogin>} />
        <Route path="/cell-groups" element={<RequireLogin><CellGroupsPage /></RequireLogin>} />
        <Route path="/modules" element={<RequireLogin><ModulesPage /></RequireLogin>} />
        <Route path="/packs" element={<RequireLogin><PacksPage /></RequireLogin>} />
        <Route path="/bms" element={<RequireLogin><PlaceholderPage title="BMS" icon={<Cpu size={24} />} tone="green" message="Battery management system details will appear here." /></RequireLogin>} />
        <Route path="/iot" element={<RequireLogin><PlaceholderPage title="IOT" icon={<Wifi size={24} />} tone="purple" message="Connected device data will appear here." /></RequireLogin>} />
        <Route path="/config-line" element={<RequireLogin><RouteConfigPage /></RequireLogin>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registration" element={<RegistrationPage />} />
        <Route path="/wireless-scanner" element={<WirelessScannerPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
