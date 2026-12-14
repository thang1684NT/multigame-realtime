import { PublicError } from '../../../shared/errors/public.error.js'
import { ROOM_MESSAGES } from '../constants/room.constants.js'
export class RoomNotFoundException extends PublicError {
  constructor() {
    super(404, 'ROOM_NOT_FOUND', ROOM_MESSAGES.missing)
  }
}
export class RoomOwnershipException extends PublicError {
  constructor(removing = false) {
    super(
      403,
      'ROOM_FORBIDDEN',
      removing ? ROOM_MESSAGES.forbiddenDelete : ROOM_MESSAGES.forbiddenEdit
    )
  }
}
