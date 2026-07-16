export const AuthActionEnum = {
  ApprovalRead: 'approval:read',
  ApprovalCreate: 'approval:create',
  ApprovalDecide: 'approval:decide',
  ApprovalCancel: 'approval:cancel'
} as const

export type TAuthActionEnum = typeof AuthActionEnum[keyof typeof AuthActionEnum]

export interface IAuthContext {
  workspaceId: string
  userId: string
  actions: TAuthActionEnum[]
}

export interface IAppVariables {
  auth: IAuthContext
}
