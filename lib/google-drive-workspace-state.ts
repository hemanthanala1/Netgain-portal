type WorkspaceFolder = { folderId: string; folderName: string; verified: boolean }

export function resolveWorkspaceDriveOwner(linkedBy: string | null | undefined, viewerId: string) {
  return linkedBy || viewerId
}

export function summarizeWorkspaceDrive<T extends WorkspaceFolder>(folders: T[], hasAccess: boolean, hasConnection: boolean, connectionOwnedByUser = true) {
  const primary = hasAccess ? folders.find(folder => folder.verified) : undefined
  return {
    linked: folders.length > 0,
    folders: hasAccess ? folders : [],
    verified: Boolean(primary),
    folderId: primary?.folderId,
    folderName: primary?.folderName,
    driveAccessible: hasAccess,
    googleConnected: hasAccess && connectionOwnedByUser,
    connectionScope: connectionOwnedByUser ? 'personal' : 'project',
    googleConnectionState: hasAccess ? 'connected' : hasConnection ? 'reconnect' : 'disconnected',
  }
}
