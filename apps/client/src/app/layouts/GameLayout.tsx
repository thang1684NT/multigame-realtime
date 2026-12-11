import { Outlet } from 'react-router-dom'
export default function GameLayout() {
  return (
    <div className="game-layout">
      <Outlet />
    </div>
  )
}
