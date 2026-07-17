import { apiRequest } from "../../shared/api/client";
import {
    cachedRequest,
    clearApiCache,
    clearCacheKey,
} from "../../shared/api/cache";

export { clearApiCache };

function buildQuery(filters = {}) {
    const params = new URLSearchParams();

    Object.entries(filters).forEach(([key, value]) => {
        if (value !== "" && value !== null && value !== undefined) {
            params.append(key, value);
        }
    });

    return params.toString();
}

export async function loginRequest(username, password, otpCode = "", rememberDevice = false) {
    return apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({
            username,
            password,
            otp_code: otpCode || null,
            remember_device: rememberDevice,
        }),
    });
}
export async function refreshTokenRequest(refreshToken) {
    return apiRequest("/auth/refresh", {
        method: "POST",
        body: JSON.stringify({
            refresh_token: refreshToken,
        }),
    });
}
export async function logoutRequest(refreshToken) {
    const result = await apiRequest("/auth/logout", {
        method: "POST",
        body: JSON.stringify({
            refresh_token: refreshToken,
        }),
    });

    clearApiCache();

    return result;
}
export function getMeRequest(options = {}) {
    return cachedRequest(
        "core.me",
        () => apiRequest("/auth/me", { method: "GET" }),
        options,
    );
}
export async function getUsersRequest() {
    return apiRequest("/users/", {
        method: "GET",
    });
}
export function getRolesRequest(options = {}) {
    return cachedRequest(
        "core.roles",
        () => apiRequest("/roles/", { method: "GET" }),
        options,
    );
}
export function getFlagsRequest(options = {}) {
    return cachedRequest(
        "core.flags",
        () => apiRequest("/flags/", { method: "GET" }),
        options,
    );
}
export async function createUserRequest(payload) {
    const result = await apiRequest("/users/", {
        method: "POST",
        body: JSON.stringify(payload),
    });

    clearCacheKey("core.me");
    clearCacheKey("core.roles");

    return result;
}
export async function updateUserRequest(userId, payload) {
    const result = await apiRequest(`/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
    });

    clearCacheKey("core.me");
    clearCacheKey("core.roles");

    return result;
}
export async function deleteUserRequest(userId) {
    const result = await apiRequest(`/users/${userId}`, {
        method: "DELETE",
    });

    clearCacheKey("core.me");
    clearCacheKey("core.roles");

    return result;
}
export async function getAssignableRoleFlagsRequest() {
    return apiRequest("/roles/assignable-flags", {
        method: "GET",
    });
}
export async function updateRoleHierarchyRequest(items) {
    const result = await apiRequest("/roles/hierarchy", {
        method: "PUT",
        body: JSON.stringify({ items }),
    });

    clearCacheKey("core.roles");
    clearCacheKey("core.me");

    return result;
}
export async function createRoleRequest(payload) {
    const result = await apiRequest("/roles/", {
        method: "POST",
        body: JSON.stringify(payload),
    });

    clearCacheKey("core.roles");
    clearCacheKey("core.me");

    return result;
}
export async function updateRoleRequest(roleId, payload) {
    const result = await apiRequest(`/roles/${roleId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
    });

    clearCacheKey("core.roles");
    clearCacheKey("core.me");

    return result;
}
export async function deleteRoleRequest(roleId) {
    const result = await apiRequest(`/roles/${roleId}`, {
        method: "DELETE",
    });

    clearCacheKey("core.roles");
    clearCacheKey("core.me");

    return result;
}
export async function getSessionsRequest(filters = {}) {
    const query = buildQuery(filters);

    return apiRequest(`/auth/sessions${query ? `?${query}` : ""}`, {
        method: "GET",
    });
}
export async function revokeSessionRequest(sessionId) {
    return apiRequest(`/auth/sessions/${sessionId}`, {
        method: "DELETE",
    });
}
export async function revokeAllUserSessionsRequest(userId) {
    return apiRequest(`/auth/sessions/user/${userId}`, {
        method: "DELETE",
    });
}
export async function getRateLimitsRequest() {
    return apiRequest("/rate-limits/", {
        method: "GET",
    });
}
export async function getRateLimitWhitelistRequest() {
    return apiRequest("/rate-limits/whitelist", {
        method: "GET",
    });
}
export async function createRateLimitWhitelistRequest(payload) {
    return apiRequest("/rate-limits/whitelist", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}
export async function deleteRateLimitWhitelistRequest(itemId) {
    return apiRequest(`/rate-limits/whitelist/${itemId}`, {
        method: "DELETE",
    });
}
export async function refreshRateLimitWhitelistRequest() {
    return apiRequest("/rate-limits/whitelist/refresh", {
        method: "POST",
    });
}
export async function getRateLimitMetricsRequest(minutes = 60) {
    return apiRequest(`/rate-limits/metrics?minutes=${minutes}`, {
        method: "GET",
    });
}
export async function getAlertRulesRequest() {
    return apiRequest("/alerts/rules", {
        method: "GET",
    });
}
export async function updateAlertRuleRequest(ruleId, payload) {
    return apiRequest(`/alerts/rules/${ruleId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
    });
}
export async function getAlertChannelsRequest() {
    return apiRequest("/alerts/channels", {
        method: "GET",
    });
}
export async function createAlertChannelRequest(payload) {
    return apiRequest("/alerts/channels", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}
export async function updateAlertChannelRequest(channelId, payload) {
    return apiRequest(`/alerts/channels/${channelId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
    });
}
export async function deleteAlertChannelRequest(channelId) {
    return apiRequest(`/alerts/channels/${channelId}`, {
        method: "DELETE",
    });
}
export async function getLoadHeatmapRequest(days = 7) {
    return apiRequest(`/rate-limits/metrics/heatmap?days=${days}`, {
        method: "GET",
    });
}
export async function getAccountSecurityRequest() {
    return apiRequest("/account/security", {
        method: "GET",
    });
}
export async function changeAccountPasswordRequest(payload) {
    return apiRequest("/account/password", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}
export async function getTwoFactorStatusRequest() {
    return apiRequest("/account/2fa/status", {
        method: "GET",
    });
}
export async function setupTwoFactorRequest() {
    return apiRequest("/account/2fa/setup", {
        method: "POST",
    });
}
export async function confirmTwoFactorRequest(code) {
    return apiRequest("/account/2fa/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
    });
}
export async function disableTwoFactorRequest(code) {
    return apiRequest("/account/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ code }),
    });
}
export async function regenerateTwoFactorBackupCodesRequest(code) {
    return apiRequest("/account/2fa/backup-codes/regenerate", {
        method: "POST",
        body: JSON.stringify({ code }),
    });
}
export async function getTrustedDevicesRequest() {
    return apiRequest("/account/trusted-devices", {
        method: "GET",
    });
}
export async function revokeTrustedDeviceRequest(deviceId) {
    return apiRequest(`/account/trusted-devices/${deviceId}`, {
        method: "DELETE",
    });
}
export async function revokeAllTrustedDevicesRequest() {
    return apiRequest("/account/trusted-devices", {
        method: "DELETE",
    });
}
export async function getStreamsRequest() {
    return apiRequest("/streams", {
        method: "GET",
    });
}
export async function clearStreamDlqRequest(name) {
    return apiRequest(`/streams/${name}/dlq`, {
        method: "DELETE",
    });
}
export async function clearStreamPendingRequest(name) {
    return apiRequest(`/streams/${name}/pending`, {
        method: "DELETE",
    });
}
export async function getStreamDlqRequest(name, limit = 50) {
    return apiRequest(`/streams/${name}/dlq?limit=${limit}`, {
        method: "GET",
    });
}
export async function replayStreamDlqMessageRequest(name, messageId) {
    return apiRequest(`/streams/${name}/dlq/${encodeURIComponent(messageId)}/replay`, {
        method: "POST",
    });
}
export async function getNotificationsCountRequest() {
    return apiRequest("/notifications/count", {
        method: "GET",
    });
}
export async function getNotificationsRequest(limit = 20) {
    return apiRequest(`/notifications?limit=${limit}`, {
        method: "GET",
    });
}
export async function markNotificationReadRequest(notificationId) {
    return apiRequest(`/notifications/${notificationId}/read`, {
        method: "POST",
    });
}
export async function markAllNotificationsReadRequest() {
    return apiRequest("/notifications/read-all", {
        method: "POST",
    });
}
export async function getCredentialsRequest() {
    return apiRequest("/credentials");
}
export async function createCredentialRequest(payload) {
    return apiRequest("/credentials", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}
export async function updateCredentialRequest(key, payload) {
    return apiRequest(`/credentials/${key}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
}
export async function deleteCredentialRequest(key) {
    return apiRequest(`/credentials/${key}`, {
        method: "DELETE",
    });
}
