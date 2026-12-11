const messages = new Map([
  ['access_denied', 'Google Drive access was not granted. Select Connect Google Drive to try again.'],
  ['missing_code', 'Google did not finish the connection. Start the connection again.'],
  ['google_oauth_not_configured', 'Google Drive isn’t configured for this portal. Contact the portal administrator.'],
  ['google_oauth_client_invalid', 'Google rejected the portal’s OAuth configuration. Contact the portal administrator.'],
  ['google_redirect_uri_mismatch', 'Google rejected the portal callback address. Contact the portal administrator.'],
  ['google_authorization_code_invalid', 'The Google authorization expired or was already used. Reconnect Google Drive.'],
  ['token_exchange_failed', 'Google couldn’t complete the connection. Try again or contact the portal administrator.'],
  ['consent_required', 'Google did not grant offline access. Reconnect Google Drive and approve the requested permissions.'],
  ['unauthorized', 'Your portal session could not be verified. Sign in again and reconnect Google Drive.'],
  ['database_save_failed', 'The portal couldn’t save your Google Drive connection. Try again or contact the portal administrator.'],
])

export function getGoogleDriveErrorMessage(code: string): string {
  return messages.get(code) ?? 'Couldn’t connect to Google Drive. Try again or contact the portal administrator.'
}

export function getGoogleDriveConnectionState(connection: { connected: boolean; status?: string } | null) {
  if (!connection?.connected) return 'disconnected'
  return connection.status === 'connected' ? 'connected' : 'reconnect'
}
