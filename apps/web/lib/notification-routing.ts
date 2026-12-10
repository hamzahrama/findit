interface NotificationRouteInput {
  type: string;
  data: unknown;
}

export function notificationHref(notification: NotificationRouteInput): string {
  const { data } = notification;
  if (
    !data ||
    typeof data !== 'object' ||
    !('claimId' in data) ||
    typeof data.claimId !== 'string'
  ) {
    return '/notifications';
  }

  const claimPath = `/claims/${encodeURIComponent(data.claimId)}`;
  if (notification.type === 'NEW_MESSAGE') {
    return `${claimPath}/messages`;
  }

  if (
    notification.type === 'NEW_CLAIM' ||
    notification.type === 'CLAIM_APPROVED' ||
    notification.type === 'CLAIM_REJECTED' ||
    notification.type === 'HANDOVER_UPDATE'
  ) {
    return claimPath;
  }

  return '/notifications';
}
