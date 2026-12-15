import fs from 'node:fs';
import katex from 'katex';

// Reads JSON array [{tex, display}, ...] from stdin, writes JSON array of HTML MathML strings to stdout.
const input = fs.readFileSync(0, 'utf8');
let items;
try {
  items = JSON.parse(input);
} catch (err) {
  process.stderr.write(`Invalid JSON input: ${err.message}\n`);
  process.exit(1);
}

if (!Array.isArray(items)) {
  process.stderr.write('Input JSON must be an array of {tex, display} objects.\n');
  process.exit(1);
}

const out = items.map((item) => {
  const tex = typeof item === 'string' ? item : String(item.tex ?? '');
  const displayMode = typeof item === 'object' && item !== null ? Boolean(item.display) : false;
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      output: 'mathml',
      throwOnError: false,
      strict: false,
      trust: false,
    });
    // Chromium MathML Core collapses <munder><mspace width="..."/> <mo>‾</mo></munder> into a tiny "_".
    // Replace empty underlined spaces with a crisp full-width blank line while preserving <annotation>.
    return html.replace(/<munder accentunder="true"><mspace[^>]*\/><mo[^>]*>[‾_¯]<\/mo><\/munder>/g, '<mtext>＿＿＿＿</mtext>');
  } catch (err) {
    return `<span class="katex-error" title="${String(err.message).replace(/"/g, '&quot;')}">${tex.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</span>`;
  }
});

process.stdout.write(JSON.stringify(out));
