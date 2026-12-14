import type { PropsWithChildren } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { Toasts } from '../../components/feedback/Feedback'
import { DialogProvider } from '../../components/ui/DialogProvider'
import { QueryProvider } from './QueryProvider'
import { SocketProvider } from './SocketProvider'
import { ThemeProvider } from './ThemeProvider'
export function AppProvider({ children }: PropsWithChildren) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <BrowserRouter>
          <SocketProvider>
            <DialogProvider>
              {children}
              <Toasts />
            </DialogProvider>
          </SocketProvider>
        </BrowserRouter>
      </QueryProvider>
    </ThemeProvider>
  )
}
