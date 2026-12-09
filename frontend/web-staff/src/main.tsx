import React from 'react'
import ReactDOM from 'react-dom/client'
import { LoginApp } from './LoginApp'
import { AdminApp } from './AdminApp'
import './index.css'

// Quản trị là cổng mặc định. Cổng bác sĩ/điều phối có đường dẫn riêng.
const application = window.location.pathname === '/staff' || window.location.pathname.startsWith('/staff/')
  ? <LoginApp />
  : <AdminApp />

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {application}
  </React.StrictMode>,
)
