export function getGoogleOAuthAppUrl(requestOrigin: string): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || requestOrigin

  try {
    const url = new URL(configuredUrl)
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:' && url.hostname !== 'localhost') {
      throw new Error('Production Google OAuth requires an HTTPS app URL.')
    }
    return url.origin
  } catch {
    throw new Error('Set NEXT_PUBLIC_APP_URL or APP_URL to the public HTTPS origin of this app.')
  }
}

export function getGoogleDriveRedirectUri(appUrl: string): string {
  return `${appUrl}/api/storage/google/callback`
}

export function getGoogleTokenExchangeErrorCode(error: unknown): string {
  switch (error) {
    case 'invalid_client':
      return 'google_oauth_client_invalid'
    case 'redirect_uri_mismatch':
      return 'google_redirect_uri_mismatch'
    case 'invalid_grant':
      return 'google_authorization_code_invalid'
    default:
      return 'token_exchange_failed'
  }
}
