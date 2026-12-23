// Check the inline Markdown links and # headings used in this repository.
// Keep this offline so a documentation-only PR needs neither PDFs nor a network.
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {dirname, join, relative, resolve, sep} from 'node:path'

export function checkDocs(root) {
  const index = join('docs', 'README.md')
  const names = ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', join('.github', 'PULL_REQUEST_TEMPLATE.md')]
  for (const file of readdirSync(join(root, 'docs'), {recursive:true})) {
    if (file.endsWith('.md')) names.push(join('docs', file))
  }

  const pages = new Map()
  const errors = []
  let links = 0
  for (const name of names) {
    const body = readFileSync(join(root, name), 'utf8')
      .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*\r?$/gm, '')
      .replace(/<!--[\s\S]*?-->/g, '')
    const headings = new Set()
    for (const [,title] of body.matchAll(/^#{1,6}[ \t]+(.+)$/gm)) {
      const slug = title.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-')
      let anchor = slug
      for (let i=1; headings.has(anchor); i++) anchor = slug + '-' + i
      headings.add(anchor)
    }
    const targets = []
    const prose = body.replace(/`+[^`\n]*`+/g, '')
    for (const [,href] of prose.matchAll(/\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^(?:[a-z]+:|\/)/i.test(href)) continue
      let path, anchor
      try {
        [path, anchor] = href.split('#').map(decodeURIComponent)
      } catch {
        errors.push(name + ' → URLを確認してください ' + href)
        continue
      }
      const target = path ? relative(root, resolve(root, dirname(name), path)) : name
      targets.push({href, target, anchor})
      links++
    }
    pages.set(name, {headings, targets})
  }

  for (const [name, page] of pages) {
    for (const {href, target, anchor} of page.targets) {
      if (target === '..' || target.startsWith('..' + sep) || !existsSync(join(root, target))) {
        errors.push(name + ' → 参照先がありません ' + href)
      } else if (anchor && pages.has(target) && !pages.get(target).headings.has(anchor)) {
        errors.push(name + ' → 見出しがありません ' + href)
      }
    }
  }

  const reachable = new Set([index])
  for (const name of reachable) {
    for (const {target} of pages.get(name)?.targets ?? []) {
      if (pages.has(target)) reachable.add(target)
    }
  }
  for (const name of names) {
    if (!reachable.has(name)) errors.push('docs/README.md からたどれません ' + name)
  }
  return {errors, pages:pages.size, links}
}

if (import.meta.main) {
  const {errors, pages, links} = checkDocs(process.cwd())
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exitCode = 1
  } else {
    console.log('Markdown ' + pages + '件、相対リンク ' + links + '件を確認しました。')
  }
}
