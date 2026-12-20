export async function resolveLocalFileUrl(relativePath: string): Promise<string> {
  return window.electronAPI.getLocalFileUrl(relativePath)
}
