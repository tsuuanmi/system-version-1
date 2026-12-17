import { git } from '@system/git'
import { repositoryConfig } from '@system/work/contract'

/** The URL of the remote a repository's stored config names (`origin` by default). */
export async function remoteUrl(repository: string): Promise<string> {
  const { remote } = await repositoryConfig(repository)
  return (await git(repository, ['remote', 'get-url', remote])).trim()
}
