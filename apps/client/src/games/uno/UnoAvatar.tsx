import type { PlayerInfo } from '@multigame/contracts'
import { useQuery } from '@tanstack/react-query'
import { Bot, UserRound } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Avatar } from '../../components/common/Avatar'
import { playerAppearanceQuery } from '../../features/cosmetics/hooks/useCosmetics'
import { useAppStore } from '../../stores/app.store'

type AvatarProps = ComponentProps<typeof Avatar>

function ProfileAvatar({ accountId, ...props }: AvatarProps & { accountId: string }) {
  const { data } = useQuery(playerAppearanceQuery(accountId))
  return <Avatar {...props} src={data?.avatarPath ?? props.src} />
}

export function UnoAvatar({ player, ...props }: Pick<AvatarProps, 'name' | 'small' | 'online'> & { player?: PlayerInfo }) {
  const account = useAppStore(state => state.account)
  const socketId = useAppStore(state => state.socket?.id)
  const mine = account && (player?.socketId === socketId || player?.accountId === account.id)
  const src = (mine ? account?.avatarUrl : undefined) ?? player?.avatarPath
  const fallback = player?.isBot ? <Bot size={18} /> : <UserRound size={18} />
  if (account && player?.accountId && !mine && !player.isBot) {
    return <ProfileAvatar {...props} accountId={player.accountId} src={src} fallback={fallback} />
  }
  return <Avatar {...props} src={src} fallback={fallback} />
}
