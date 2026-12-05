'use client'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PasswordInput } from './PasswordInput'
import { ACTION_DIALOG_CLASS, ActionDialogProps, FormErrors } from './shared'
import { UserPicker } from './UserPicker'
import { updatePassword } from '@/app/actions/users'
import { ActionState } from '@/app/lib/definitions'
import { useUsers } from '@/hooks/data'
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

export const UpdatePasswordDialog = (props: ActionDialogProps) => {
  const { open, onOpenChange } = props

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={ACTION_DIALOG_CLASS}>
        <UpdatePasswordForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

const UpdatePasswordForm = (props: ActionDialogProps) => {
  const { initialUsername, onOpenChange } = props
  const { session } = useSession()
  const { users, errors: userErrors } = useUsers()

  const [username, setUsername] = useState(initialUsername ?? null)
  const [password, setPassword] = useState('')
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    updatePassword,
    {},
  )

  const user = users?.find((candidate) => candidate.username === username)

  useEffect(() => {
    if (!state.success) return

    toast.success(`Password of @${username ?? ''} has been updated`)
    onOpenChange(false)
  }, [state])

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="session" value={session ?? ''} />
      <input type="hidden" name="username" value={username ?? ''} />

      <DialogHeader>
        <DialogTitle>Update password</DialogTitle>
        <DialogDescription>
          Set a new password for a user. They will be signed out on other
          devices.
        </DialogDescription>
      </DialogHeader>

      <UserPicker
        users={users}
        errors={userErrors}
        value={username}
        onChange={setUsername}
        disabled={pending}
      />

      <PasswordInput
        id="update-password"
        name="password"
        label="New password"
        value={password}
        onChange={setPassword}
        disabled={pending}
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
            pending || !user || password.trim() === '' || session === undefined
          }
        >
          {pending ? 'Updating…' : 'Update password'}
        </Button>
      </DialogFooter>
    </form>
  )
}
