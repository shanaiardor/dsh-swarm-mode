/**
 * File-scope enforcement for swarm workers.
 *
 * Prompt-level "do not touch other files" fails in long contexts, so the scope is
 * enforced at the tool layer: a global guard inspects every file-mutating call and
 * denies paths outside the member's allowlist. Reads are left alone.
 */
import path from 'node:path'

const WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch', 'multi_edit', 'notebook_edit'])
const PATH_FIELDS = ['file_path', 'path', 'filePath', 'file']
const CASE_INSENSITIVE = process.platform === 'win32'
const PATCH_PATH_RE = /^\*\*\*\s+(?:Add File|Update File|Delete File|Move to):\s*(.+?)\s*$/gm

function normalizeForCompare(value) {
  const normalized = path.resolve(value).replace(/\\/g, '/').replace(/\/+$/, '')
  return CASE_INSENSITIVE ? normalized.toLowerCase() : normalized
}

function extractPatchPaths(input) {
  if (typeof input !== 'string' || input.length === 0) return []
  const paths = []
  PATCH_PATH_RE.lastIndex = 0
  let match
  while ((match = PATCH_PATH_RE.exec(input)) !== null) {
    const target = match[1].trim()
    if (target.length > 0) paths.push(target)
  }
  return paths
}

function candidatePaths(toolName, args) {
  if (!args || typeof args !== 'object') return []
  const paths = []
  if (toolName === 'apply_patch') {
    return extractPatchPaths(args.input)
  }
  for (const field of PATH_FIELDS) {
    const value = args[field]
    if (typeof value === 'string' && value.trim().length > 0) paths.push(value.trim())
  }
  if (Array.isArray(args.edits)) {
    for (const edit of args.edits) {
      if (edit && typeof edit.file_path === 'string') paths.push(edit.file_path)
    }
  }
  return paths
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function globToRegex(pattern) {
  let regex = '^'
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          regex += '(?:.*/)?'
          i += 2
        } else {
          regex += '.*'
          i += 1
        }
      } else {
        regex += '[^/]*'
      }
    } else if (ch === '?') {
      regex += '[^/]'
    } else {
      regex += escapeRegex(ch)
    }
  }
  regex += '$'
  return new RegExp(regex, CASE_INSENSITIVE ? 'i' : '')
}

/** Matches a normalized absolute target path against one allowlist entry (file, directory, or glob). */
function matchesScopeEntry(normalizedTarget, entry, cwd) {
  const raw = String(entry ?? '').trim()
  if (raw.length === 0) return false
  if (raw === '.' || raw === './' || raw === '.\\' || raw === '*' || raw === '**') {
    const root = normalizeForCompare(cwd)
    return normalizedTarget === root || normalizedTarget.startsWith(`${root}/`)
  }
  const noTrailingSlash = raw.replace(/[\\/]+$/, '')
  if (noTrailingSlash.length === 0) return false
  const hasWildcard = /[*?]/.test(noTrailingSlash)
  if (!hasWildcard) {
    const absolute = path.isAbsolute(noTrailingSlash) ? noTrailingSlash : path.resolve(cwd, noTrailingSlash)
    const root = normalizeForCompare(absolute)
    return normalizedTarget === root || normalizedTarget.startsWith(`${root}/`)
  }
  // Pure trailing `/*` or `/**` (with no earlier wildcard) is a directory-prefix allowlist.
  const strippedTail = noTrailingSlash.replace(/[\\/]+\*+$/, '')
  if (strippedTail.length > 0 && strippedTail !== noTrailingSlash && !/[*?]/.test(strippedTail)) {
    const absolute = path.isAbsolute(strippedTail) ? strippedTail : path.resolve(cwd, strippedTail)
    const root = normalizeForCompare(absolute)
    return normalizedTarget === root || normalizedTarget.startsWith(`${root}/`)
  }
  // General glob (e.g. `src/*.ts`, `src/**/*.test.ts`): resolve relative to cwd without mangling wildcards.
  const normalizedPattern = path.isAbsolute(noTrailingSlash)
    ? path.normalize(noTrailingSlash).replace(/\\/g, '/')
    : `${normalizeForCompare(cwd)}/${noTrailingSlash.replace(/\\/g, '/').replace(/^\.\//, '')}`
  const compiled = globToRegex(CASE_INSENSITIVE ? normalizedPattern.toLowerCase() : normalizedPattern)
  return compiled.test(normalizedTarget)
}

function isInside(target, allowed, cwd) {
  const normalized = normalizeForCompare(target)
  for (const entry of allowed) {
    if (matchesScopeEntry(normalized, entry, cwd)) return true
  }
  return false
}

/**
 * Installs the guard. `resolveMember(agent)` returns the swarm member that owns
 * that agent, or null for agents outside the swarm.
 */
export function installScopeGuard(ctx, options) {
  const { resolveMember, cwdFor, enabled } = options
  return ctx.tools.guard((execution) => {
    if (!enabled()) return undefined
    if (!WRITE_TOOLS.has(execution.name)) return undefined
    const member = resolveMember(execution.agent)
    if (!member) return undefined
    const allowed = member.files ?? []
    if (allowed.length === 0) {
      return {
        reason: `File scope violation: @${member.name} has no write scope assigned; ask the coordinator for one before writing files.`,
      }
    }
    const base = cwdFor(execution.agent)
    const paths = candidatePaths(execution.name, execution.arguments)
    if (paths.length === 0) {
      return {
        reason: `File scope violation: could not determine target path(s) for ${execution.name}; refusing unverified write for @${member.name}.`,
      }
    }
    for (const candidate of paths) {
      const resolved = path.isAbsolute(candidate) ? candidate : path.resolve(base, candidate)
      if (!isInside(resolved, allowed, base)) {
        return {
          reason: `File scope violation: @${member.name} may only write ${allowed.join(', ')}; refusing ${candidate}. Post a QUESTION on the board if another file is required.`,
        }
      }
    }
    return undefined
  })
}
