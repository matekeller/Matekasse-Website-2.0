'use client'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ScanInput } from './ScanInput'
import { ACTION_DIALOG_CLASS, ActionDialogProps, FormErrors } from './shared'
import { UserPicker } from './UserPicker'
import { addSmartcard } from '@/app/actions/users'
import { ActionState } from '@/app/lib/definitions'
import { notifyDataChanged, useUsers } from '@/hooks/data'
import { useSession } from '@/hooks/session'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export const AddSmartcardDialog = (props: ActionDialogProps) => {
  const { open, onOpenChange } = props

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={ACTION_DIALOG_CLASS}>
        <AddSmartcardForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

const AddSmartcardForm = (props: ActionDialogProps) => {
  const { initialUsername, onOpenChange } = props
  const { session } = useSession()
  const { users, errors: userErrors } = useUsers()

  const [username, setUsername] = useState(initialUsername ?? null)
  const [smartcardId, setSmartcardId] = useState('')
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    addSmartcard,
    {},
  )

  const user = users?.find((candidate) => candidate.username === username)
  const trimmedId = smartcardId.trim()
  const smartcardOwner = users?.find(
    (candidate) =>
      trimmedId !== '' &&
      candidate.smartcards.some((card) => card.smartcardId === trimmedId),
  )

  useEffect(() => {
    if (!state.success) return

    toast.success(`Smartcard has been added to @${username ?? ''}`, {
      description: 'Put the card on the kiosk again to use it.',
    })
    notifyDataChanged()
    onOpenChange(false)
  }, [state])

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="session" value={session ?? ''} />
      <input type="hidden" name="username" value={username ?? ''} />

      <DialogHeader>
        <DialogTitle>Add smartcard</DialogTitle>
        <DialogDescription>
          Scan the QR code the kiosk shows for a new smartcard.
        </DialogDescription>
      </DialogHeader>

      <UserPicker
        users={users}
        errors={userErrors}
        value={username}
        onChange={setUsername}
        disabled={pending}
      />

      {user && (
        <div className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Current smartcards</span>
          {user.smartcards.length === 0 ?
            <span>none</span>
          : user.smartcards.map((card) => (
              <span key={card.smartcardId} className="font-mono break-all">
                {card.smartcardId}
              </span>
            ))
          }
        </div>
      )}

      <ScanInput
        id="add-smartcard"
        name="smartcardId"
        label="Smartcard ID"
        scanLabel="Scan smartcard QR code with camera"
        value={smartcardId}
        onChange={setSmartcardId}
        qrCodeOnly
        disabled={pending}
        warning={
          smartcardOwner ?
            `Already assigned to @${smartcardOwner.username}`
          : undefined
        }
      />

      <FormErrors state={state} />

      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          onClick={() => onOpenChange(false)}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            pending ||
            !user ||
            trimmedId === '' ||
            smartcardOwner !== undefined ||
            session === undefined
          }
        >
          {pending ? 'Adding…' : 'Add smartcard'}
        </Button>
      </DialogFooter>
    </form>
  )
}
