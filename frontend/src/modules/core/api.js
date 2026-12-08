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
export async function refreshTokenRequest() {
    return apiRequest("/auth/refresh", {
        method: "POST",
        body: JSON.stringify({}),
    }, false);
}
export async function logoutRequest() {
    const result = await apiRequest("/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
    }, false);

    clearApiCache();
    return result;
}
export async function startQrLoginRequest() {
    return apiRequest("/auth/qr/start", {
        method: "POST",
    });
}
export async function getQrLoginStatusRequest(code) {
    return apiRequest(`/auth/qr/status/${encodeURIComponent(code)}`, {
        method: "GET",
    });
}
export async function authEmployeeWebAppTelegramRequest(initData, deviceToken = null, metadata = {}, geo = null) {
    return apiRequest("/employee-webapp/auth/telegram", {
        method: "POST",
        body: JSON.stringify({
            init_data: initData,
            device_token: deviceToken || null,
            metadata,
            geo,
        }),
    });
}
export async function updateEmployeeWebAppLanguageRequest(language, token) {
    return apiRequest("/employee-webapp/runtime/preferences", {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ language }),
    });
}
export async function approveEmployeeQrLoginRequest(code, token, metadata = {}, geo = null) {
    return apiRequest("/employee-webapp/qr/approve", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code, metadata, geo }),
    });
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
export async function updateAccountPreferencesRequest(payload) {
    const result = await apiRequest("/account/preferences", {
        method: "PUT",
        body: JSON.stringify(payload),
    });

    clearCacheKey("core.me");
    return result;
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
export async function getTelegramLinkStatusRequest() {
    return apiRequest("/account/telegram/status", {
        method: "GET",
    });
}
export async function startTelegramLinkRequest(phoneNumber) {
    return apiRequest("/account/telegram/link/start", {
        method: "POST",
        body: JSON.stringify({
            phone_number: phoneNumber,
        }),
    });
}
export async function cancelTelegramLinkRequest() {
    return apiRequest("/account/telegram/link/cancel", {
        method: "POST",
    });
}
export async function unlinkTelegramAccountRequest() {
    return apiRequest("/account/telegram/link/unlink", {
        method: "POST",
    });
}
export async function unlinkTelegramWebAppDeviceRequest() {
    return apiRequest("/account/telegram/device/unlink", {
        method: "POST",
    });
}
export async function getTelegramBotSettingsRequest() {
    return apiRequest("/telegram/bot/settings", {
        method: "GET",
    });
}
export async function updateTelegramBotSettingsRequest(payload) {
    return apiRequest("/telegram/bot/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
    });
}
export async function testTelegramBotRequest() {
    return apiRequest("/telegram/bot/test", {
        method: "POST",
    });
}
export async function setTelegramWebhookRequest() {
    return apiRequest("/telegram/bot/set-webhook", {
        method: "POST",
    });
}
export async function regenerateTelegramWebhookCredentialsRequest() {
    return apiRequest("/telegram/bot/regenerate-webhook-credentials", {
        method: "POST",
    });
}
export async function deleteTelegramWebhookRequest() {
    return apiRequest("/telegram/bot/delete-webhook", {
        method: "POST",
    });
}
export async function getTwoFactorStatusRequest() {
    return apiRequest("/account/2fa/status", {
        method: "GET",
    });
}
export async function setupTwoFactorRequest(currentPassword, currentCode = "") {
    return apiRequest("/account/2fa/setup", {
        method: "POST",
        body: JSON.stringify({
            current_password: currentPassword,
            current_code: currentCode || null,
        }),
    });
}
export async function confirmTwoFactorRequest(code) {
    return apiRequest("/account/2fa/confirm", {
        method: "POST",
        body: JSON.stringify({ code }),
    });
}
export async function disableTwoFactorRequest(currentPassword, code) {
    return apiRequest("/account/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, code }),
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
export async function getStreamDlqPageRequest(name, limit = 25, before = "") {
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (before) {
        params.set("before", before);
    }
    return apiRequest(`/streams/${name}/dlq-page?${params.toString()}`, {
        method: "GET",
    });
}
export async function replayStreamDlqMessageRequest(name, messageId, force = false) {
    const suffix = force ? "?force=true" : "";
    return apiRequest(`/streams/${name}/dlq/${encodeURIComponent(messageId)}/replay${suffix}`, {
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
export async function getEmployeeWebAppRegistryRequest() {
    return apiRequest("/employee-webapp/registry", {
        method: "GET",
    });
}
export async function getEmployeeWebAppLayoutsRequest() {
    return apiRequest("/employee-webapp/layouts", {
        method: "GET",
    });
}
export async function getEmployeeWebAppLayoutRequest(roleId) {
    return apiRequest(`/employee-webapp/layouts/${roleId}`, {
        method: "GET",
    });
}
export async function saveEmployeeWebAppLayoutRequest(roleId, layoutJson) {
    return apiRequest(`/employee-webapp/layouts/${roleId}`, {
        method: "PUT",
        body: JSON.stringify({ layout_json: layoutJson }),
    });
}
export async function createEmployeeWebAppCustomSectionRequest(payload) {
    return apiRequest("/employee-webapp/custom-sections", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}
export async function updateEmployeeWebAppCustomSectionRequest(sectionId, payload) {
    return apiRequest(`/employee-webapp/custom-sections/${sectionId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
}
export async function deleteEmployeeWebAppCustomSectionRequest(sectionId) {
    return apiRequest(`/employee-webapp/custom-sections/${sectionId}`, {
        method: "DELETE",
    });
}
export async function getEmployeeWebAppRuntimeBootstrapRequest(roleId = null, preview = false, employeeToken = "") {
    const query = roleId ? `?role_id=${roleId}` : "";
    const path = preview
        ? `/employee-webapp/runtime/preview${query}`
        : `/employee-webapp/runtime/bootstrap${query}`;

    return apiRequest(path, {
        method: "GET",
        headers: employeeToken ? { Authorization: `Bearer ${employeeToken}` } : {},
    });
}

function getQrWsUrl(code) {
    const configuredUrl = import.meta.env.VITE_API_URL || "/api/v1";
    const encodedCode = encodeURIComponent(code);

    if (typeof window === "undefined") {
        return `/api/v1/auth/qr/ws/${encodedCode}`;
    }

    if (configuredUrl.startsWith("/")) {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const basePath = configuredUrl.replace(/\/$/, "");
        return `${protocol}//${window.location.host}${basePath}/auth/qr/ws/${encodedCode}`;
    }

    const url = new URL(configuredUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = `${url.pathname.replace(/\/$/, "")}/auth/qr/ws/${encodedCode}`;
    url.search = "";
    return url.toString();
}

export function createQrLoginSocket(code) {
    return new WebSocket(getQrWsUrl(code));
}

export const getStorageProfilesRequest = () => apiRequest("/storage/profiles", { method: "GET" });
export const createStorageProfileRequest = (payload) => apiRequest("/storage/profiles", { method: "POST", body: JSON.stringify(payload) });
export const updateStorageProfileRequest = (id, payload) => apiRequest(`/storage/profiles/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const deleteStorageProfileRequest = (id) => apiRequest(`/storage/profiles/${id}`, { method: "DELETE" });
export const testStorageProfileRequest = (id) => apiRequest(`/storage/profiles/${id}/test`, { method: "POST" });
