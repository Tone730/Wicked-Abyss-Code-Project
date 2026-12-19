/** Keep reviewer approvals scoped to the individual reviewer tool call. */
export function shouldPersistChatGrant(decision: string, reviewerApproval: boolean): boolean {
  return decision === 'allow-chat' && !reviewerApproval
}
