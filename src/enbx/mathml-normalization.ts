const MATHML_NS = 'http://www.w3.org/1998/Math/MathML'

// 官方 OperatorSymbols 使用旧 Symbol 字体的私用区编码。
const symbolCharacters: Record<string, string> = {
  '22': '∀', '24': '∃', '2f': '/', '3a': ':', '3d': '=',
  '40': '≅', '44': 'Δ', '57': 'Ω', '5c': '∴', '5e': '⊥',
  '61': 'α', '62': 'β', '63': 'χ', '64': 'δ', '65': 'ε', '67': 'γ',
  '68': 'η', '69': 'ι', '6a': 'φ', '6b': 'κ', '6c': 'λ', '6d': 'μ',
  '6e': 'ν', '6f': 'ο', '70': 'π', '71': 'θ', '72': 'ρ', '73': 'σ',
  '74': 'τ', '75': 'υ', '77': 'ω', '78': 'ξ', '79': 'ψ', '7a': 'ζ', '7c': '|',
  'a5': '∞', 'ab': '↔', 'ac': '←', 'ad': '↑', 'ae': '→',
  'b0': '°', 'b1': '±', 'b4': '×', 'b5': '∝', 'b8': '÷', 'b9': '≠',
  'ba': '≡', 'bb': '≈', 'bc': '…', 'ca': '⊇', 'cb': '⊄', 'cc': '⊂',
  'cd': '⊆', 'ce': '∈', 'cf': '∉', 'd5': '∏', 'd7': '⋅', 'd8': '¬',
  'd9': '∧', 'da': '∨', 'db': '⇔', 'de': '⇒', 'e5': '∑', 'ef': '|', 'f2': '∫'
}

function normalizeSymbols(text: string): string {
  return text.replace(/[\uf000-\uf0ff]/g, char =>
    symbolCharacters[(char.charCodeAt(0) - 0xf000).toString(16)] || char)
}

function createMathNode(node: Element, name: string): Element {
  return node.ownerDocument.createElementNS(MATHML_NS, name)
}

const relationOperators = new Set(['=', '\u2264', '\u2265', '<', '>', '\u2260', '\u2248', '\u2261', '\u2245'])

/**
 * 官方（WPF 公式排版）的围栏两侧几乎没有运算符间距；MathML Core 会把
 * 每侧约 0.17em 的间距直接算进 mo 的盒子宽度（lspace/rspace 属性对围栏
 * 无效），公式被撑宽后只能整体缩小，于是字形比官方小一圈。
 *
 * 围栏必须保留 mo 才能按内容高度纵向拉伸（官方公式的括号会包住上标和分式），
 * 因此用负外边距抵消盒子里的额外宽度：负外边距同时让盒子和后续内容左移，
 * 恰好等于去掉镜像对称的左右间距。
 */
function fenceNode(node: Element, text: string): Element {
  const operator = createMathNode(node, 'mo')
  operator.textContent = text
  operator.setAttribute('fence', 'true')
  operator.setAttribute('stretchy', 'true')
  operator.setAttribute('symmetric', 'true')
  // 浏览器把围栏的附加间距算进 mo 的盒子宽度；负外边距一边让盒子左移、
  // 一边让后续内容左移，正好抵消这一侧多出来的间距。
  const [left, right] = text === '{' ? ['-0.05', '-0.55']
    : text === '}' ? ['-0.55', '-0.05']
    : text === '|' ? ['-0.03', '-0.03']
    : ['-0.17', '-0.17']
  operator.setAttribute('style', `margin-left:${left}em;margin-right:${right}em`)
  return operator
}

/** 将希沃的 MathML 扩展与浏览器不支持的旧节点转换为 MathML Core。 */
export function normalizeMathML(root: Element) {
  function visit(node: Element) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) child.textContent = normalizeSymbols(child.textContent || '')
      else if (child.nodeType === 1) visit(child as Element)
    }

    if (node.localName === 'matom') {
      node.parentNode?.replaceChild(node.ownerDocument.createTextNode(node.textContent || ''), node)
    } else if (node.localName === 'mfenced') {
      const row = createMathNode(node, 'mrow')
      const open = node.getAttribute('open') ?? '('
      // 希沃分段函数只保存 open="{"，缺少 close 表示没有右括号。
      const close = node.getAttribute('close') ?? (open === '{' ? '' : ')')
      const separators = Array.from((node.getAttribute('separators') ?? ',').replace(/\s/g, ''))
      for (const attribute of Array.from(node.attributes)) {
        if (!['open', 'close', 'separators'].includes(attribute.name)) row.setAttribute(attribute.name, attribute.value)
      }
      if (open) row.appendChild(fenceNode(node, open))
      Array.from(node.children).forEach((child, index) => {
        if (index > 0 && separators.length) {
          const separator = createMathNode(node, 'mo')
          separator.textContent = separators[Math.min(index - 1, separators.length - 1)]
          row.appendChild(separator)
        }
        row.appendChild(child)
      })
      if (close) row.appendChild(fenceNode(node, close))
      node.parentNode?.replaceChild(row, node)
    } else if (node.localName === 'mtext' && /^\s+$/.test(node.textContent || '')) {
      // 希沃用「一个空格」的 mtext 表示公式里真正的空白；Chromium 会把纯空白
      // mtext 折叠成 0 宽，导致 = + - 两侧的间距整体丢失。
      const space = createMathNode(node, 'mspace')
      space.setAttribute('width', '0.25em')
      const previous = node.previousElementSibling
      const next = node.nextElementSibling
      // 官方运算符本身不额外加间距，视觉间距由这些空格给出。
      if (previous?.localName === 'mo') previous.setAttribute('rspace', '0')
      if (next?.localName === 'mo') next.setAttribute('lspace', '0')
      node.parentNode?.replaceChild(space, node)
    } else if (node.localName === 'mo' && relationOperators.has(node.textContent || '')) {
      // 官方关系符两侧约 0.16em；浏览器默认 0.28em 会明显撑宽。
      node.setAttribute('lspace', '0.16em')
      node.setAttribute('rspace', '0.16em')
    } else if (node.localName === 'mo' && node.textContent === '-') {
      // U+002D 在 MathML 中会按连字符排版（短横），官方公式使用数学减号 U+2212。
      node.textContent = '\u2212'
    } else if (node.localName === 'mtd') {
      // 官方公式的 mtable 单元格左右无内边距（UA 默认 0.4em 会把内容右移），
      // 上下行距约 0.42em，明显大于浏览器默认的 0.23em。
      const style = node.getAttribute('style')?.trim()
      const padding = 'padding-left:0;padding-right:0;padding-top:0.42em;padding-bottom:0.42em'
      node.setAttribute('style', style ? `${style.replace(/;?$/, ';')}${padding}` : padding)
    } else if (node.localName === 'mroot' && node.children.length === 2 && !node.children[1].textContent?.trim()) {
      const sqrt = createMathNode(node, 'msqrt')
      for (const attribute of Array.from(node.attributes)) sqrt.setAttribute(attribute.name, attribute.value)
      sqrt.appendChild(node.children[0])
      node.parentNode?.replaceChild(sqrt, node)
    } else if (node.localName === 'mover') {
      const over = node.children[1]
      if (over?.textContent?.trim() === '\u0305') {
        over.textContent = '¯'
        node.setAttribute('accent', 'true')
        const operator = over.localName === 'mo' ? over : createMathNode(node, 'mo')
        operator.textContent = '¯'
        operator.setAttribute('stretchy', 'true')
        if (operator !== over) node.replaceChild(operator, over)
      }
    }
  }
  visit(root)
}
