import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile, readdir, copyFile, chmod, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const version = 'sf_19'
const platform = process.platform === 'win32' ? 'windows' : process.platform === 'linux' ? 'linux' : ''
if (!platform || process.arch !== 'x64') throw new Error('Cài binary Stockfish tương ứng CPU rồi cấu hình STOCKFISH_PATH.')
const directory = fileURLToPath(new URL('../.cache/stockfish/', import.meta.url))
await mkdir(directory, { recursive: true })
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'multigame-stockfish-setup' }
const release = await fetch('https://api.github.com/repos/official-stockfish/Stockfish/releases/tags/' + version, { headers })
if (!release.ok) throw new Error('Không tải được thông tin bản phát hành Stockfish.')
const metadata = await release.json() as { assets: Array<{ name: string; browser_download_url: string; digest?: string }> }
const name = `stockfish-${platform}-x86-64-universal.${platform === 'windows' ? 'zip' : 'tar.gz'}`
const asset = metadata.assets.find(item => item.name === name)
if (!asset || !asset.digest?.startsWith('sha256:')) throw new Error('Thiếu bản phát hành hoặc SHA-256.')
const response = await fetch(asset.browser_download_url)
if (!response.ok) throw new Error('Không tải được Stockfish.')
const bytes = Buffer.from(await response.arrayBuffer())
if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest) throw new Error('SHA-256 không khớp.')
const archive = join(directory, name)
await writeFile(archive, bytes)
execFileSync('tar', ['-xf', archive, '-C', directory], { stdio: 'inherit' })
async function files(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true })
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? files(join(path, entry.name)) : [join(path, entry.name)]))).flat()
}
const unpacked = await files(directory)
const executable = unpacked.find(path => /stockfish(?:-windows-x86-64-universal)?\.exe$/.test(path) || /stockfish-linux-x86-64-universal$/.test(path))
if (!executable) throw new Error('Không tìm thấy executable trong gói Stockfish.')
const target = join(directory, platform === 'windows' ? 'stockfish.exe' : 'stockfish')
if (executable !== target) await copyFile(executable, target)
if (platform === 'linux') await chmod(target, 0o755)
await writeFile(join(directory, 'release.json'), JSON.stringify({ version, digest: asset.digest, source: 'https://github.com/official-stockfish/Stockfish/tree/' + version }, null, 2))
const license = unpacked.find(path => /Copying\.txt$/i.test(path))
if (license) await writeFile(join(directory, 'LICENSE.txt'), await readFile(license))
console.log('Stockfish 19 ready in apps/server/.cache/stockfish; verified SHA-256, license and source retained.')
