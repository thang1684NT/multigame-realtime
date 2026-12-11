import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const MCP_SCRIPT = fileURLToPath(
  new URL('../../../../../tools/mcp-pictionary-words/pictionary-words-mcp.mjs', import.meta.url)
)

async function runMcpRequests(requests: unknown[]) {
  const child = spawn(process.execPath, [MCP_SCRIPT], {
    stdio: ['pipe', 'pipe', 'pipe']
  })
  const responses: Array<Record<string, unknown>> = []
  const rl = createInterface({ input: child.stdout })

  const readDone = new Promise<void>((resolve) => {
    rl.on('line', (line) => {
      if (line.trim()) {
        responses.push(JSON.parse(line) as Record<string, unknown>)
      }
      if (responses.length >= requests.length) {
        rl.close()
        resolve()
      }
    })
  })

  for (const req of requests) {
    child.stdin.write(JSON.stringify(req) + '\n')
  }
  child.stdin.end()

  await readDone
  child.kill()
  return responses
}

describe('Part E Pictionary Words MCP server', () => {
  it('exposes 3 tools, validates the 120-word Vietnamese pack, searches accent-insensitively, and returns friendly errors', async () => {
    const replies = await runMcpRequests([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'check_word_pack_quality', arguments: {} }
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'search_words', arguments: { category: 'am_thuc', query: 'pho bo' } }
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'search_words', arguments: { category: 'khong_ton_tai' } }
      }
    ])

    const listResult = replies[1]?.result as { tools: Array<{ name: string }> }
    expect(listResult.tools.map((tool) => tool.name)).toEqual([
      'list_word_categories',
      'search_words',
      'check_word_pack_quality'
    ])

    const qualityContent = (replies[2]?.result as { content: Array<{ text: string }> }).content[0]
      .text
    const qualityReport = JSON.parse(qualityContent) as {
      total: number
      inSpecRange100To200: boolean
      duplicateCount: number
      invalidCount: number
    }
    expect(qualityReport.total).toBe(120)
    expect(qualityReport.inSpecRange100To200).toBe(true)
    expect(qualityReport.duplicateCount).toBe(0)
    expect(qualityReport.invalidCount).toBe(0)

    const searchContent = (replies[3]?.result as { content: Array<{ text: string }> }).content[0]
      .text
    const searchData = JSON.parse(searchContent) as { matches: Array<{ word: string }> }
    expect(searchData.matches.some((item) => item.word === 'phở bò')).toBe(true)

    const errorResult = replies[4]?.result as {
      isError?: boolean
      content: Array<{ text: string }>
    }
    expect(errorResult.isError).toBe(true)
    expect(errorResult.content[0]?.text).toMatch(/does not exist\. Valid categories:/i)
  })
})
