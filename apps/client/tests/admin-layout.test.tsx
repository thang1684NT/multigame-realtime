import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import AdminLayout from '../src/app/layouts/AdminLayout'
import { useAppStore } from '../src/stores/app.store'
import { ThemeProvider } from '../src/app/providers/ThemeProvider'
import { DialogProvider } from '../src/components/ui/DialogProvider'

function setup(role = 'ADMIN') {
  useAppStore.setState({
    account: { id: 'qa', username: 'qa', displayName: 'QA Admin', role, isGuest: false },
    sessionReady: true
  })
  return render(
    <ThemeProvider>
      <DialogProvider>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <Routes>
            <Route path="admin" element={<AdminLayout />}>
              <Route path="dashboard" element={<h1>Dashboard data</h1>} />
              <Route path="users" element={<h1>Users data</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DialogProvider>
    </ThemeProvider>
  )
}
afterEach(() => {
  useAppStore.setState({ account: null, sessionReady: false })
  localStorage.removeItem('admin-sidebar-collapsed')
})
it('provides a separate admin workspace, navigates users and persists collapse', () => {
  const { container } = setup()
  expect(screen.getByRole('heading', { name: 'Dashboard data' })).toBeInTheDocument()
  expect(container.querySelector('.site-header')).toBeNull()
  expect(screen.getByRole('link', { name: 'Ví & quà tặng' })).toHaveAttribute(
    'href',
    '/admin/wallets'
  )
  fireEvent.click(screen.getByRole('link', { name: 'Người dùng', exact: true }))
  expect(screen.getByRole('heading', { name: 'Users data' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Thu gọn thanh bên' }))
  expect(container.querySelector('.admin-shell')).toHaveClass('sidebar-collapsed')
  expect(localStorage.getItem('admin-sidebar-collapsed')).toBe('true')
})
it('limits moderator navigation to permitted operations', () => {
  setup('MODERATOR')
  expect(screen.getByRole('link', { name: 'Báo cáo vi phạm' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Ví & quà tặng' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Skin & cửa hàng' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Cấu hình' })).not.toBeInTheDocument()
})
