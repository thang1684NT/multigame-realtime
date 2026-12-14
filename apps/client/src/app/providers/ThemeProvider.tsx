import { createContext, useContext, useLayoutEffect, useState, type PropsWithChildren } from 'react'
type Theme = 'dark' | 'light'
const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({
  theme: 'dark',
  toggle: () => {}
})
function initialTheme(): Theme {
  try {
    return localStorage.getItem('multigame-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}
export function ThemeProvider({ children }: PropsWithChildren) {
  const [theme, setTheme] = useState(initialTheme)
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    try {
      localStorage.setItem('multigame-theme', theme)
    } catch {
      /* Optional storage. */
    }
  }, [theme])
  return (
    <ThemeContext.Provider
      value={{ theme, toggle: () => setTheme((value) => (value === 'dark' ? 'light' : 'dark')) }}
    >
      {children}
    </ThemeContext.Provider>
  )
}
export const useTheme = () => useContext(ThemeContext)
