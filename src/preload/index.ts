import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api } from '../shared/types'

const call =
  (channel: string) =>
  (...args: unknown[]): Promise<never> =>
    ipcRenderer.invoke(channel, ...args) as Promise<never>

const channels = [
  'listGroups', 'addGroup', 'updateGroup', 'removeGroup', 'reorderGroups',
  'listAccounts', 'addAccount', 'updateAccount', 'removeAccount', 'openAccount',
  'listIdentities', 'addIdentities', 'updateIdentity', 'removeIdentity', 'addSignup', 'removeSignup',
  'openSignup', 'finishSignup', 'reopenSignup', 'getPassword', 'newPassword', 'copyText', 'copySecret',
  'activeSignupId', 'lastFilled',
  'listVideos', 'addVideoFiles', 'pickVideoFiles', 'saveVideoText', 'removeVideo', 'retryClean', 'showInFolder',
  'createPosts', 'listPosts', 'removePost', 'clearFinishedPosts',
  'getSettings', 'pickFolder', 'pickChrome', 'openExtensionFolder', 'setNtfyTopic', 'sendTestNotification'
] as const

const api = Object.fromEntries(channels.map((c) => [c, call(c)])) as unknown as Api

api.pathForFile = (file: File) => webUtils.getPathForFile(file)
api.onChanged = (cb: () => void) => {
  const listener = (): void => cb()
  ipcRenderer.on('changed', listener)
  return () => ipcRenderer.removeListener('changed', listener)
}

contextBridge.exposeInMainWorld('api', api)
