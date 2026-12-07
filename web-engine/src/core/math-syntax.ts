import type MarkdownIt from 'markdown-it';
export function mathSyntax(md: MarkdownIt, render: (source: string, block: boolean) => string) {
  md.inline.ruler.before('escape', 'math_inline', (state, silent) => {
    const pos = state.pos;
    if (state.src[pos] !== '$' || /\s/.test(state.src[pos + 1] ?? ' ')) return false;
    let end = state.src.indexOf('$', pos + 1);
    while (end > pos && state.src[end - 1] === '\\') end = state.src.indexOf('$', end + 1);
    if (end <= pos + 1 || end >= state.posMax) return false;
    if (!silent) state.push('math_inline', 'math', 0).content = state.src.slice(pos + 1, end);
    state.pos = end + 1;
    return true;
  });
  md.block.ruler.before('fence', 'math_block', (state, start, end, silent) => {
    const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
    const first = line(start).trim();
    if (!first.startsWith('$$')) return false;
    let last = start;
    if (first.length < 4 || !first.endsWith('$$')) {
      while (++last < end && !line(last).trimEnd().endsWith('$$')) {}
      if (last >= end) return false;
    }
    if (!silent) {
      const token = state.push('math_block', 'math', 0);
      token.content = state
        .getLines(start, last + 1, state.blkIndent, false)
        .trim()
        .slice(2, -2)
        .trim();
      token.map = [start, last + 1];
    }
    state.line = last + 1;
    return true;
  });
  md.renderer.rules.math_inline = (tokens, i) => render(tokens[i].content, false);
  md.renderer.rules.math_block = (tokens, i) => render(tokens[i].content, true);
}
