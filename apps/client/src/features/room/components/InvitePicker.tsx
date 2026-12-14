import type { ActiveRoom } from '@multigame/contracts'
import { Mail } from 'lucide-react'
import { Avatar } from '../../../components/common/Avatar'
import { EmptyState, Loading } from '../../../components/feedback/Feedback'
import { Button } from '../../../components/ui/Button'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { toast } from '../../../stores/feedback.store'
import type { Friend } from '../../friendship/types'
import { useRoomActions } from '../hooks/useRoomActions'
export function InvitePicker({ room }: { room: ActiveRoom }) {
  const friends = useApiQuery<Friend[]>('friends', '/friends'),
    action = useRoomActions(),
    available =
      friends.data?.filter(
        (friend) =>
          friend.status === 'ACCEPTED' &&
          friend.player &&
          !room.players.some((member) => member.accountId === friend.player?.id)
      ) ?? []
  return friends.isLoading ? (
    <Loading />
  ) : friends.isError ? (
    <div role="alert">Không tải được danh sách bạn. <Button onClick={() => void friends.refetch()}>Thử lại</Button></div>
  ) : available.length ? (
    <div>
      {available.map(
        (item) =>
          item.player && (
            <div className="person-row" key={item.id}>
              <Avatar name={item.player.displayName} src={item.player.avatarUrl} />
              <strong className="person-name">{item.player.displayName}</strong>
              <Button
                variant="secondary"
                busy={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await action.command('room:invite', {
                      code: room.code,
                      targetId: item.player!.id
                    })
                    toast('Đã gửi lời mời.')
                  })
                }
              >
                <Mail size={16} />
                Mời
              </Button>
            </div>
          )
      )}
    </div>
  ) : (
    <EmptyState title="Chưa có bạn để mời" description="Kết bạn ở mục Bạn bè để rủ cùng chơi." />
  )
}
