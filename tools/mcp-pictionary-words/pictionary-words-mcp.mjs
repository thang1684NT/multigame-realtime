#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const WORDS_FILE = fileURLToPath(new URL('../../apps/server/src/game-engines/pictionary/data/words.vi.json', import.meta.url))

function stripVietnamese(input) {
  return input
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function loadWordPack() {
  const raw = readFileSync(WORDS_FILE, 'utf8')
  return JSON.parse(raw)
}

const TOOLS = [
  {
    name: 'list_word_categories',
    description: 'List all Vietnamese Pictionary word categories and word counts from the bundled Vietnamese word pack.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'search_words',
    description: 'Search Vietnamese Pictionary words by category and/or accent-insensitive keyword.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional category key (e.g. dong_vat, do_vat, am_thuc, dia_danh, hoat_dong).',
        },
        query: {
          type: 'string',
          description: 'Optional substring to match ignoring Vietnamese accents and letter case.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'check_word_pack_quality',
    description: 'Validate words.vi.json for duplicate words (accent-insensitive), empty entries, and 100-200 word spec range.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
]

function handleToolCall(name, args = {}) {
  const pack = loadWordPack()
  const validCategories = Object.keys(pack)

  if (name === 'list_word_categories') {
    const summary = validCategories.map(cat => ({ category: cat, count: pack[cat].length }))
    const total = summary.reduce((sum, item) => sum + item.count, 0)
    return {
      content: [{ type: 'text', text: JSON.stringify({ total, categories: summary }, null, 2) }],
    }
  }

  if (name === 'search_words') {
    const category = typeof args.category === 'string' ? args.category.trim() : ''
    const query = typeof args.query === 'string' ? args.query.trim() : ''

    if (category && !Object.prototype.hasOwnProperty.call(pack, category)) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Category '${category}' does not exist. Valid categories: ${validCategories.join(', ')}.`,
          },
        ],
      }
    }

    const normalizedQuery = stripVietnamese(query)
    const targetCategories = category ? [category] : validCategories
    const matches = []
    for (const cat of targetCategories) {
      for (const word of pack[cat]) {
        if (!normalizedQuery || stripVietnamese(word).includes(normalizedQuery)) {
          matches.push({ category: cat, word })
        }
      }
    }

    return {
      content: [{ type: 'text', text: JSON.stringify({ count: matches.length, matches }, null, 2) }],
    }
  }

  if (name === 'check_word_pack_quality') {
    const seen = new Map()
    const duplicates = []
    const invalidEntries = []
    let total = 0

    for (const cat of validCategories) {
      for (const word of pack[cat]) {
        total += 1
        if (typeof word !== 'string' || !word.trim() || word.trim().length > 40) {
          invalidEntries.push({ category: cat, word })
          continue
        }
        const key = stripVietnamese(word)
        if (seen.has(key)) {
          duplicates.push({ word, firstSeenIn: seen.get(key), duplicateIn: cat })
        } else {
          seen.set(key, cat)
        }
      }
    }

    const report = {
      total,
      inSpecRange100To200: total >= 100 && total <= 200,
      duplicateCount: duplicates.length,
      invalidCount: invalidEntries.length,
      duplicates,
      invalidEntries,
    }
    return {
      content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
    }
  }

  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: `Unknown tool '${name}'. Available tools: ${TOOLS.map(tool => tool.name).join(', ')}.`,
      },
    ],
  }
}

function sendResponse(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n')
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', line => {
  const trimmed = line.trim()
  if (!trimmed) return

  let request
  try {
    request = JSON.parse(trimmed)
  } catch {
    sendResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Invalid JSON payload sent to MCP server.' },
    })
    return
  }

  const { id, method, params } = request
  if (method === 'notifications/initialized') return

  if (method === 'initialize') {
    sendResponse({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'pictionary-words-mcp', version: '1.0.0' },
      },
    })
    return
  }

  if (method === 'tools/list') {
    sendResponse({
      jsonrpc: '2.0',
      id,
      result: { tools: TOOLS },
    })
    return
  }

  if (method === 'tools/call') {
    const result = handleToolCall(params?.name, params?.arguments)
    sendResponse({ jsonrpc: '2.0', id, result })
    return
  }

  if (id !== undefined) {
    sendResponse({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method '${method}' is not supported by pictionary-words-mcp.` },
    })
  }
})
