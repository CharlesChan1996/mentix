// Tests for the invite page (guest.html): the Markdown renderer and the shell.
// The renderer sits between two markers in the page, so the page and this test
// run the same code.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const html = readFileSync(join(here, '..', 'guest.html'), 'utf8')

// ---- the page shell
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
assert.equal(scripts.length, 1, 'one inline script')
new vm.Script(scripts[0], { filename: 'guest.html (script)' }) // throws on a syntax error

assert.ok(!/<script[^>]+src=/i.test(html), 'no external scripts')
assert.ok(!/<link[^>]+href="https?:/i.test(html), 'no external stylesheets')
assert.ok(!/@import|url\(\s*['"]?https?:/i.test(html), 'no external css')
assert.ok(!/\beval\s*\(|new Function\s*\(|document\.write/.test(scripts[0]), 'no eval or document.write')
assert.ok(!/innerHTML\s*=\s*[^'"<\s]*(location|document\.cookie)/.test(scripts[0]))

// ---- the renderer
const start = html.indexOf('/* mx:markdown:start */')
const end = html.indexOf('/* mx:markdown:end */')
assert.ok(start > 0 && end > start, 'renderer markers')
const api = new Function(`${html.slice(start, end)}; return { escapeHtml, renderInline, renderMarkdown }`)()
const { escapeHtml, renderInline, renderMarkdown } = api

assert.equal(escapeHtml(`<a href="x">'&</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;')
assert.equal(escapeHtml(null), '')

// plain text
assert.equal(renderMarkdown(''), '')
assert.equal(renderMarkdown(null), '')
assert.equal(renderMarkdown('hello'), '<p>hello</p>')
assert.equal(renderMarkdown('one\ntwo'), '<p>one<br>two</p>')
assert.equal(renderMarkdown('one\n\ntwo'), '<p>one</p><p>two</p>')
assert.equal(renderMarkdown('第一行\r\n第二行'), '<p>第一行<br>第二行</p>')

// nothing the author writes becomes markup: after the tags the renderer itself
// writes are removed, no angle bracket may be left.
const OWN_TAGS = new RegExp(
  '</?(?:p|div|span|strong|em|del|code|pre|button|ul|ol|li|blockquote|hr|br)(?:\\s+(?:class|type|data-copy)="[A-Za-z0-9 _-]*")*\\s*/?>' +
    '|<a href="https?://[^"<>\\s]*" target="_blank" rel="noopener noreferrer">|</a>',
  'g',
)
function assertOnlyOwnMarkup(out, label) {
  const rest = out.replace(OWN_TAGS, '')
  assert.ok(!/[<>]/.test(rest), `foreign markup in ${label}: ${out}`)
  for (const [, href] of out.matchAll(/<a href="([^"]*)"/g))
    assert.match(href, /^https?:\/\//, `link scheme in ${label}`)
}
for (const attack of [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '"><svg onload=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '[click](javascript:alert(1))',
  '[click](data:text/html;base64,AAAA)',
  '[click](vbscript:msgbox)',
  '**<b onclick=1>**',
  '`<img src=x onerror=1>`',
  '```html\n<script>alert(1)</script>\n```',
  '```<img src=x onerror=1>\nx\n```',
  '> <iframe src=//evil></iframe>',
  '# <h1 onclick=x>',
  '- <style>*{}</style>',
  '[a](https://x.test/"onmouseover="alert(1))',
  'https://x.test/"><script>1</script>',
  '<<script>script>alert(1)<</script>/script>',
]) {
  assertOnlyOwnMarkup(renderMarkdown(attack), attack)
}
assert.ok(renderMarkdown('<script>alert(1)</script>').includes('&lt;script&gt;'))

// inline
assert.equal(renderInline('a **b** c'), 'a <strong>b</strong> c')
assert.equal(renderInline('a *b* c'), 'a <em>b</em> c')
assert.equal(renderInline('中文*强调*中文'), '中文<em>强调</em>中文')
assert.equal(renderInline('a ~~b~~ c'), 'a <del>b</del> c')
assert.equal(renderInline('snake_case_name and 2*3*4'), 'snake_case_name and 2*3*4')
assert.equal(renderInline('use `a < b` here'), 'use <code>a &lt; b</code> here')
assert.equal(renderInline('`**not bold**`'), '<code>**not bold**</code>')
assert.equal(
  renderInline('[Mentix](https://example.com/a?b=1&c=2)'),
  '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">Mentix</a>',
)
assert.equal(
  renderInline('see https://example.com/path.'),
  'see <a href="https://example.com/path" target="_blank" rel="noopener noreferrer">https://example.com/path</a>.',
)
assert.equal(
  renderInline('（见 https://example.com/x）'),
  '（见 <a href="https://example.com/x" target="_blank" rel="noopener noreferrer">https://example.com/x</a>）',
)
assert.ok(!renderInline('ftp://example.com and file:///etc/passwd').includes('<a '), 'only http and https become links')
assert.ok(renderInline('https://x.test/"onmouseover="1').includes('href="https://x.test/'), 'a quote ends the address')
assert.ok(
  !renderInline('https://x.test/"onmouseover="1').includes('onmouseover="1"'),
  'a quote cannot open an attribute',
)
assert.equal(renderInline('a\u0000b'), 'ab', 'a NUL byte cannot forge a placeholder')
assert.equal(renderInline('\u00000\u0000 `x`'), '0 <code>x</code>', 'a forged placeholder is not replaced')

// blocks
assert.equal(renderMarkdown('# Title'), '<div class="h h1">Title</div>')
assert.equal(renderMarkdown('### Small **b**'), '<div class="h h3">Small <strong>b</strong></div>')
assert.equal(renderMarkdown('#notaheading'), '<p>#notaheading</p>')
assert.equal(renderMarkdown('- a\n- b'), '<ul><li>a</li><li>b</li></ul>')
assert.equal(renderMarkdown('* a\n+ b'), '<ul><li>a</li><li>b</li></ul>')
assert.equal(renderMarkdown('1. a\n2) b'), '<ol><li>a</li><li>b</li></ol>')
assert.equal(renderMarkdown('before\n- a\nafter'), '<p>before</p><ul><li>a</li></ul><p>after</p>')
assert.equal(renderMarkdown('> quote\n> more'), '<blockquote>quote<br>more</blockquote>')
assert.equal(renderMarkdown('a\n\n---\n\nb'), '<p>a</p><hr><p>b</p>')

// code fences
const fenced = renderMarkdown('text\n```js\nconst a = 1 < 2 && "x"\n```\nafter')
assert.ok(fenced.includes('<span>js</span>'))
assert.ok(fenced.includes('data-copy="1"'))
assert.ok(fenced.includes('<pre><code>const a = 1 &lt; 2 &amp;&amp; &quot;x&quot;</code></pre>'))
assert.ok(fenced.startsWith('<p>text</p>') && fenced.endsWith('<p>after</p>'))
assert.ok(renderMarkdown('```\nplain\n```').includes('<span>代码</span>'))
assert.ok(
  renderMarkdown('```py\nnever closed').includes('<pre><code>never closed</code></pre>'),
  'an open fence still renders',
)
assert.ok(
  renderMarkdown('```\n**not bold** [x](https://a.b)\n```').includes('**not bold** [x](https://a.b)'),
  'markdown inside code stays text',
)

// a mixed, realistic answer
const answer = renderMarkdown(
  '结论：**可行**。\n\n1. 周三评审\n2. 周四缓冲\n\n```bash\nnpm test\n```\n详见 https://example.com/doc。',
)
assert.ok(answer.includes('<strong>可行</strong>'))
assert.ok(answer.includes('<ol><li>周三评审</li><li>周四缓冲</li></ol>'))
assert.ok(answer.includes('<code>npm test</code>'))
assert.ok(answer.includes('>https://example.com/doc</a>。'))

// size
const big = '段落 **粗体** `code` https://example.com/x\n\n- 项目\n'.repeat(4000)
const started = Date.now()
const rendered = renderMarkdown(big)
assert.ok(rendered.length > big.length)
assert.ok(Date.now() - started < 1500, `a large message renders quickly (${Date.now() - started} ms)`)

console.log('mentix-dsh-guest-test: all checks passed')
