const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
export const API_SOCKET_URL = new URL(API_BASE_URL).origin;
export const AUTH_REQUEST_TIMEOUT_MS = 10_000;

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  createdAt: string;
}

export interface LocationSearchResult {
  address: string;
  latitude: number;
  longitude: number;
}

export type ReverseLocationResult = LocationSearchResult;

export async function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<LocationSearchResult[]> {
  const searchParams = new URLSearchParams({ query });
  return apiRequest<LocationSearchResult[]>(
    `/locations/search?${searchParams.toString()}`,
    { signal },
  );
}

export async function reverseGeocodeLocation(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<ReverseLocationResult> {
  const searchParams = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
  return apiRequest<ReverseLocationResult>(
    `/locations/reverse?${searchParams.toString()}`,
    { signal },
  );
}

export class ApiError extends Error {
  status: number;

  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS),
    });

    if (response.status === 401 || response.status === 403) {
      accessToken = null;
      return false;
    }

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const message =
        data?.message ?? data?.error ?? 'Sesi gagal diperiksa. Coba lagi.';
      throw new ApiError(
        Array.isArray(message) ? message.join(', ') : message,
        response.status,
      );
    }

    const data = await response.json();

    if (typeof data?.accessToken !== 'string' || !data.accessToken) {
      accessToken = null;
      return false;
    }

    accessToken = data.accessToken;
    return true;
  })();

  try {
    return await refreshPromise;
  } catch (error) {
    accessToken = null;
    throw error;
  } finally {
    refreshPromise = null;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set('Accept', 'application/json');

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && retry) {
    const refreshed = await refreshAccessToken();

    if (refreshed) {
      return apiRequest<T>(path, options, false);
    }

    accessToken = null;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data?.message ?? data?.error ?? 'Terjadi kesalahan. Silakan coba lagi.';

    throw new ApiError(
      Array.isArray(message) ? message.join(', ') : message,
      response.status,
    );
  }

  return data as T;
}

export type ReportType = 'LOST' | 'FOUND';
export type ReportStatus = 'ACTIVE' | 'RESOLVED' | 'CLOSED';
export type ReportModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ReportImage {
  id: string;
  imageUrl: string;
  storagePath: string | null;
  sortOrder: number;
}

export interface ReportItem {
  id: string;
  type: ReportType;
  title: string;
  description: string;
  category: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  eventDate: string;
  status: ReportStatus;
  moderationStatus?: ReportModerationStatus;
  moderationReason?: string | null;
  moderatedAt?: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
  };
  images: ReportImage[];
}

export interface ReportsListResponse {
  items: ReportItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface ReportMatchItem {
  id: string;
  type: ReportType;
  title: string;
  description: string;
  category: string;
  location: string;
  eventDate: string;
  createdAt: string;
  score: number;
  user: { id: string; name: string };
  images: Array<{ id: string; imageUrl: string; sortOrder: number }>;
}

export interface ReportMatchesResponse {
  items: ReportMatchItem[];
}

export type ClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface ClaimListItem {
  id: string;
  status: ClaimStatus;
  createdAt: string;
  claimant: { name: string };
}

export interface ClaimsForReportResponse {
  report: {
    id: string;
    title: string;
    type: ReportType;
    status: ReportStatus;
  };
  items: ClaimListItem[];
}

export interface ClaimDetail {
  id: string;
  status: ClaimStatus;
  description: string;
  rejectionReason: string | null;
  verificationQuestion: string;
  createdAt: string;
  updatedAt: string;
  claimant: { name: string };
  report: {
    id: string;
    title: string;
    type: ReportType;
    status: ReportStatus;
    owner: { name: string };
  };
}

export type HandoverStatus =
  | 'PENDING'
  | 'OWNER_CONFIRMED'
  | 'CLAIMANT_CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface ClaimHandover {
  id: string;
  claimId: string;
  status: HandoverStatus;
  ownerConfirmedAt: string | null;
  claimantConfirmedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClaimDecisionResponse {
  id: string;
  status: 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
}

export interface CreatedClaimResponse {
  id: string;
}

export interface ClaimMessage {
  id: string;
  content: string;
  createdAt: string;
  sender: { id: string; name: string };
}

export type NotificationType =
  | 'NEW_CLAIM'
  | 'CLAIM_APPROVED'
  | 'CLAIM_REJECTED'
  | 'NEW_MESSAGE'
  | 'HANDOVER_UPDATE';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: unknown;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPage {
  items: NotificationItem[];
  nextCursor: string | null;
  unreadCount: number;
}

export interface UserDashboard {
  stats: {
    totalReports: number;
    activeReports: number;
    claimsSubmitted: number;
    returnedItems: number;
  };
  recentActivity: Array<{
    id: string;
    type: 'REPORT' | 'CLAIM' | 'HANDOVER' | 'NOTIFICATION';
    title: string;
    description: string;
    href: string;
    createdAt: string;
  }>;
}

export async function fetchUserDashboard(
  signal?: AbortSignal,
): Promise<UserDashboard> {
  return apiRequest<UserDashboard>('/dashboard/me', { signal });
}

export async function fetchNotifications(
  options: { cursor?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<NotificationsPage> {
  const searchParams = new URLSearchParams();
  if (options.cursor) searchParams.set('cursor', options.cursor);
  if (options.limit) searchParams.set('limit', String(options.limit));
  const query = searchParams.toString();
  return apiRequest<NotificationsPage>(
    `/notifications${query ? `?${query}` : ''}`,
    { signal },
  );
}

export async function fetchUnreadNotificationCount(): Promise<{
  count: number;
}> {
  return apiRequest<{ count: number }>('/notifications/unread-count');
}

export async function markNotificationAsRead(
  notificationId: string,
): Promise<NotificationItem> {
  return apiRequest<NotificationItem>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PATCH' },
  );
}

export async function markAllNotificationsAsRead(): Promise<{
  updatedCount: number;
  unreadCount: number;
}> {
  return apiRequest('/notifications/read-all', { method: 'PATCH' });
}

export async function fetchClaimMessages(
  claimId: string,
  signal?: AbortSignal,
): Promise<ClaimMessage[]> {
  return apiRequest<ClaimMessage[]>(
    `/claims/${encodeURIComponent(claimId)}/messages`,
    { signal },
  );
}

export async function sendClaimMessage(
  claimId: string,
  content: string,
): Promise<ClaimMessage> {
  return apiRequest<ClaimMessage>(
    `/claims/${encodeURIComponent(claimId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ content }),
    },
  );
}

export async function createClaim(
  reportId: string,
  description: string,
): Promise<CreatedClaimResponse> {
  return apiRequest<CreatedClaimResponse>(
    `/claims/${encodeURIComponent(reportId)}`,
    {
      method: 'POST',
      body: JSON.stringify({ description }),
    },
  );
}

export async function fetchClaimsForReport(
  reportId: string,
  signal?: AbortSignal,
): Promise<ClaimsForReportResponse> {
  return apiRequest<ClaimsForReportResponse>(
    `/claims/report/${encodeURIComponent(reportId)}`,
    { signal },
  );
}

export async function fetchClaimById(
  claimId: string,
  signal?: AbortSignal,
): Promise<ClaimDetail> {
  return apiRequest<ClaimDetail>(`/claims/${encodeURIComponent(claimId)}`, {
    signal,
  });
}

export async function fetchClaimHandover(
  claimId: string,
  signal?: AbortSignal,
): Promise<ClaimHandover> {
  return apiRequest<ClaimHandover>(
    `/claims/${encodeURIComponent(claimId)}/handover`,
    { signal },
  );
}

export async function confirmHandoverAsOwner(
  claimId: string,
): Promise<ClaimHandover> {
  return apiRequest<ClaimHandover>(
    `/claims/${encodeURIComponent(claimId)}/handover/owner-confirmation`,
    { method: 'PATCH' },
  );
}

export async function confirmHandoverAsClaimant(
  claimId: string,
): Promise<ClaimHandover> {
  return apiRequest<ClaimHandover>(
    `/claims/${encodeURIComponent(claimId)}/handover/claimant-confirmation`,
    { method: 'PATCH' },
  );
}

export async function approveClaim(
  claimId: string,
): Promise<ClaimDecisionResponse> {
  return apiRequest<ClaimDecisionResponse>(
    `/claims/${encodeURIComponent(claimId)}/approve`,
    { method: 'PATCH' },
  );
}

export async function rejectClaim(
  claimId: string,
  reason: string,
): Promise<ClaimDecisionResponse> {
  return apiRequest<ClaimDecisionResponse>(
    `/claims/${encodeURIComponent(claimId)}/reject`,
    {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    },
  );
}

export interface ListReportsParams {
  q?: string;
  type?: ReportType | '';
  category?: string;
  location?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: ReportStatus | '';
  page?: number;
  limit?: number;
}

function buildReportsQuery(params: ListReportsParams): string {
  const searchParams = new URLSearchParams();

  if (params.q?.trim()) {
    searchParams.set('q', params.q.trim());
  }
  if (params.type) {
    searchParams.set('type', params.type);
  }
  if (params.category?.trim()) {
    searchParams.set('category', params.category.trim());
  }
  if (params.location?.trim()) {
    searchParams.set('location', params.location.trim());
  }
  if (params.dateFrom) {
    searchParams.set('dateFrom', params.dateFrom);
  }
  if (params.dateTo) {
    searchParams.set('dateTo', params.dateTo);
  }
  if (params.status) {
    searchParams.set('status', params.status);
  }
  if (params.page && params.page > 1) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit) {
    searchParams.set('limit', String(params.limit));
  }

  return searchParams.toString();
}

export async function fetchReports(
  params: ListReportsParams = {},
  signal?: AbortSignal,
): Promise<ReportsListResponse> {
  const query = buildReportsQuery(params);
  const path = query ? `/reports?${query}` : '/reports';

  return apiRequest<ReportsListResponse>(path, { signal }, false);
}

export async function fetchReportById(
  id: string,
  signal?: AbortSignal,
): Promise<ReportItem> {
  return apiRequest<ReportItem>(
    `/reports/${encodeURIComponent(id)}`,
    { signal },
    false,
  );
}

export async function fetchReportMatches(
  reportId: string,
  signal?: AbortSignal,
): Promise<ReportMatchesResponse> {
  return apiRequest<ReportMatchesResponse>(
    `/matches/${encodeURIComponent(reportId)}`,
    { signal },
    false,
  );
}

export interface CreateReportImageInput {
  imageUrl: string;
  storagePath: string;
}

export interface CreateReportInput {
  type: ReportType;
  title: string;
  description: string;
  category: string;
  location: string;
  latitude?: number;
  longitude?: number;
  eventDate: string;
  images: CreateReportImageInput[];
}

interface SignedReportUploadUrl {
  signedUrl: string;
  token: string;
  storagePath: string;
  publicUrl: string;
}

export async function uploadReportImage(
  file: File,
): Promise<CreateReportImageInput> {
  const upload = await apiRequest<SignedReportUploadUrl>(
    '/reports/upload-url',
    {
      method: 'POST',
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        fileSize: file.size,
      }),
    },
  );

  const response = await fetch(upload.signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
      'x-upsert': 'false',
    },
    body: file,
  });

  if (!response.ok) {
    throw new ApiError(
      `Gagal mengunggah gambar (HTTP ${response.status}).`,
      response.status,
    );
  }

  return {
    imageUrl: upload.publicUrl,
    storagePath: upload.storagePath,
  };
}

export async function createReport(
  input: CreateReportInput,
): Promise<ReportItem> {
  return apiRequest<ReportItem>('/reports', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export interface UpdateReportInput {
  type?: ReportType;
  title?: string;
  description?: string;
  category?: string;
  location?: string;
  eventDate?: string;
}

export async function fetchMyReports(
  params: ListReportsParams = {},
  signal?: AbortSignal,
): Promise<ReportsListResponse> {
  const query = buildReportsQuery(params);
  const path = query ? `/reports/my?${query}` : '/reports/my';

  return apiRequest<ReportsListResponse>(path, { signal });
}

export async function fetchMyReportById(
  id: string,
  signal?: AbortSignal,
): Promise<ReportItem> {
  return apiRequest<ReportItem>(`/reports/my/${encodeURIComponent(id)}`, {
    signal,
  });
}

export interface ModerationReportsParams {
  status?: ReportModerationStatus;
  page?: number;
  limit?: number;
}

export async function fetchModerationReports(
  params: ModerationReportsParams = {},
  signal?: AbortSignal,
): Promise<ReportsListResponse> {
  const searchParams = new URLSearchParams();
  if (params.status) searchParams.set('status', params.status);
  if (params.page && params.page > 1) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit) searchParams.set('limit', String(params.limit));
  const query = searchParams.toString();
  return apiRequest<ReportsListResponse>(
    `/admin/reports${query ? `?${query}` : ''}`,
    { signal },
  );
}

export async function fetchModerationReport(
  id: string,
  signal?: AbortSignal,
): Promise<ReportItem> {
  return apiRequest<ReportItem>(`/admin/reports/${encodeURIComponent(id)}`, {
    signal,
  });
}

export async function approveReport(id: string): Promise<ReportItem> {
  return apiRequest<ReportItem>(
    `/admin/reports/${encodeURIComponent(id)}/approve`,
    { method: 'PATCH' },
  );
}

export async function rejectReport(
  id: string,
  reason: string,
): Promise<ReportItem> {
  return apiRequest<ReportItem>(
    `/admin/reports/${encodeURIComponent(id)}/reject`,
    { method: 'PATCH', body: JSON.stringify({ reason }) },
  );
}

export async function updateMyReport(
  id: string,
  input: UpdateReportInput,
): Promise<ReportItem> {
  return apiRequest<ReportItem>(`/reports/my/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function closeMyReport(id: string): Promise<ReportItem> {
  return apiRequest<ReportItem>(`/reports/my/${encodeURIComponent(id)}/close`, {
    method: 'PATCH',
  });
}

export async function deleteMyReport(
  id: string,
): Promise<{ id: string; deletedAt: string }> {
  return apiRequest<{ id: string; deletedAt: string }>(
    `/reports/my/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}
