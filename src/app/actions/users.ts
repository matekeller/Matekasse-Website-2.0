import { jwtDecode } from 'jwt-decode'
import { mutate } from 'swr'
import { z } from 'zod'
import {
  ActionState,
  AddSmartcardFormSchema,
  RegisterFormSchema,
  UpdateBluecardIDFormSchema,
  UpdatePasswordFormSchema,
} from '../lib/definitions'
import {
  addSmartcardToUser,
  createMatekasseSession,
  registerUser,
  updateBluecardID as updateMatekasseBluecardID,
  updateUserPassword,
} from '../db/db'
import { saveSession } from '../lib/session'

export const updateBluecardID = async (
  state: ActionState,
  formData: FormData,
): Promise<ActionState> => {
  const validatedFields = UpdateBluecardIDFormSchema.safeParse({
    oldBluecardID: formData.get('oldBluecardID'),
    newBluecardID: formData.get('newBluecardID'),
    session: formData.get('session'),
  })

  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
    }
  }

  const { oldBluecardID, newBluecardID, session } = validatedFields.data

  const updateBluecardIDResponse = await updateMatekasseBluecardID(
    session,
    oldBluecardID,
    newBluecardID,
  )

  if (updateBluecardIDResponse.data?.updateBluecardId !== 'updated') {
    return {
      message:
        'An error occurred while updating bluecard ID: ' +
        (updateBluecardIDResponse.errors?.join(', ') ?? 'unknown error'),
    }
  }
  return { success: true }
}

export const register = async (
  state: ActionState,
  formData: FormData,
): Promise<ActionState> => {
  const validatedFields = RegisterFormSchema.safeParse({
    fullName: formData.get('fullName'),
    username: formData.get('username'),
    bluecardId: formData.get('bluecardId'),
    password: formData.get('password'),
    session: formData.get('session'),
  })

  if (!validatedFields.success) {
    return { errors: z.flattenError(validatedFields.error).fieldErrors }
  }

  const { fullName, username, bluecardId, password, session } =
    validatedFields.data

  const registerResponse = await registerUser(
    session,
    username,
    fullName,
    bluecardId,
    password,
  )

  if (registerResponse.data == null) {
    return {
      message:
        'An error occurred while creating the account: ' +
        (registerResponse.errors?.join(', ') ?? 'unknown error'),
    }
  }

  return { success: true }
}

export const addSmartcard = async (
  state: ActionState,
  formData: FormData,
): Promise<ActionState> => {
  const validatedFields = AddSmartcardFormSchema.safeParse({
    username: formData.get('username'),
    smartcardId: formData.get('smartcardId'),
    session: formData.get('session'),
  })

  if (!validatedFields.success) {
    return { errors: z.flattenError(validatedFields.error).fieldErrors }
  }

  const { username, smartcardId, session } = validatedFields.data

  const addSmartcardResponse = await addSmartcardToUser(
    session,
    username,
    smartcardId,
  )

  if (addSmartcardResponse.data == null) {
    return {
      message:
        'An error occurred while adding the smartcard: ' +
        (addSmartcardResponse.errors?.join(', ') ?? 'unknown error'),
    }
  }

  return { success: true }
}

export const updatePassword = async (
  state: ActionState,
  formData: FormData,
): Promise<ActionState> => {
  const validatedFields = UpdatePasswordFormSchema.safeParse({
    username: formData.get('username'),
    password: formData.get('password'),
    session: formData.get('session'),
  })

  if (!validatedFields.success) {
    return { errors: z.flattenError(validatedFields.error).fieldErrors }
  }

  const { username, password, session } = validatedFields.data

  const updatePasswordResponse = await updateUserPassword(
    session,
    username,
    password,
  )

  if (updatePasswordResponse.data == null) {
    return {
      message:
        'An error occurred while updating the password: ' +
        (updatePasswordResponse.errors?.join(', ') ?? 'unknown error'),
    }
  }

  // The backend signs the user out everywhere, including here if it is us.
  if (jwtDecode(session).sub === username) {
    const loginResponse = await createMatekasseSession(username, password)

    if (loginResponse?.tokens != null) {
      await saveSession(loginResponse.tokens)
      await mutate('/api/session', loginResponse.tokens.accessToken)
    }
  }

  return { success: true }
}
