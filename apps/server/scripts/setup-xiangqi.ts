import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile, readFile, readdir, copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, basename } from 'node:path'

// Pin both the upstream tag and archive digest. Engine binaries stay outside source control.
const releases = [
  { name: 'pikafish', repo: 'official-pikafish/Pikafish', tag: 'Pikafish-2026-09-06', archive: 'Pikafish.2026-09-06.7z',
    sha256: '41952bbfe2520faceb5902c69e6ab4845cc999841d2b49a95cc1be7867a25e5b' },
  { name: 'abjchess', repo: 'lxsgx23/AB-JChess', tag: 'AB-JChess-20261127', archive: 'AB-JChess-20261127.zip',
    sha256: 'eb9ae173eb47f77f824c2e5977c2749e50877bb6a8167b725959f856e16e03fb' }
]
if (process.arch !== 'x64' || process.platform !== 'win32') throw new Error('Gói engine được ghim chỉ hỗ trợ cài tự động trên Windows x64. Với nền tảng khác, build engine từ upstream rồi cấu hình PIKAFISH_PATH, ABJCHESS_PATH và ABJCHESS_EVAL_FILE.')
async function files(path: string): Promise<string[]> {
  return (await Promise.all((await readdir(path, { withFileTypes: true })).map(entry => entry.isDirectory() ? files(join(path, entry.name)) : [join(path, entry.name)]))).flat()
}
for (const release of releases) {
  const directory = fileURLToPath(new URL(`../.cache/${release.name}/`, import.meta.url))
  await mkdir(directory, { recursive: true })
  const archivePath = join(directory, release.archive)
  let bytes: Buffer | undefined
  try { bytes = await readFile(archivePath) } catch { /* First installation. */ }
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  if (!bytes || digest(bytes) !== release.sha256) {
    const response = await fetch(`https://github.com/${release.repo}/releases/download/${release.tag}/${release.archive}`)
    if (!response.ok) throw new Error('Không tải được engine ' + release.name)
    bytes = Buffer.from(await response.arrayBuffer())
    if (digest(bytes) !== release.sha256) throw new Error('SHA-256 không khớp: ' + release.name)
    await writeFile(archivePath, bytes)
  }
  const unpack = join(directory, 'release')
  await mkdir(unpack, { recursive: true })
  execFileSync('tar', ['-xf', archivePath, '-C', unpack], { stdio: 'pipe' })
  const unpacked = await files(unpack)
  const candidates = unpacked.filter(path => /\.exe$/i.test(path))
    .filter(path => !/avx512|vnni|bmi2|avx2/i.test(path))
  const executable = candidates.find(path => /sse2|sse41|ssse3|popcnt|x86-64(?:\.|$)/i.test(path)) ?? candidates[0]
  if (!executable) throw new Error('Thiếu binary x64 cơ bản cho ' + release.name)
  const target = join(directory, release.name + '.exe')
  await copyFile(executable, target)
  for (const net of unpacked.filter(path => /\.nnue$/i.test(path))) await copyFile(net, join(directory, release.name === 'abjchess' ? 'eval.nnue' : basename(net)))
  const license = unpacked.find(path => /(?:copying|license)(?:\.txt|\.md)?$/i.test(path))
  if (!license) {
    const response = await fetch(`https://raw.githubusercontent.com/${release.repo}/${release.tag}/${release.name === 'abjchess' ? 'LICENSE' : 'Copying.txt'}`)
    if (!response.ok) throw new Error('Thiếu giấy phép nguồn cho ' + release.name)
    await writeFile(join(directory, 'LICENSE.txt'), await response.text())
  } else await copyFile(license, join(directory, 'LICENSE.txt'))
  if (release.name === 'abjchess') {
    const response = await fetch(`https://raw.githubusercontent.com/${release.repo}/${release.tag}/THIRD_PARTY_NOTICES.md`)
    if (!response.ok) throw new Error('Thiếu thông tin bản quyền thành phần của AB-JChess.')
    await writeFile(join(directory, 'THIRD_PARTY_NOTICES.md'), await response.text())
  }
  await writeFile(join(directory, 'release.json'), JSON.stringify({ ...release, binary: basename(executable), source: `https://github.com/${release.repo}/tree/${release.tag}` }, null, 2))
  console.log(`${release.name}: SHA-256 verified; binary ${basename(executable)}, network and license retained on the workspace drive.`)
}
