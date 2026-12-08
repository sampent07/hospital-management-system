import React from 'react'
import ReactDOM from 'react-dom/client'
import { AdminApp } from './AdminApp'
import './index.css'

// Các đường dẫn cổng cũ cùng trở về một trang đăng nhập.
if (window.location.pathname !== '/') window.history.replaceState(null, '', '/');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AdminApp />
  </React.StrictMode>,
)
