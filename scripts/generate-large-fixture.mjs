import { writeFileSync } from 'node:fs';

const sections = ['# Publishing handbook\n'];
const paragraph = 'Editors compare the source with the proof, check the table headings, and record revisions before approving the local copy. ';
for (let index = 1; index <= 672; index++) {
  sections.push(`## Review ${index}\n\n${Array.from({ length: 8 }, () => paragraph.repeat(8).trim()).join('\n\n')}\n`);
  sections.push('```swift\nlet revision = ' + index + '\n```\n');
  if (index % 16 === 0) sections.push('```mermaid\nflowchart LR\n    Draft --> Review --> Publish\n```\n');
}
const content = sections.join('\n');
writeFileSync(new URL('../fixtures/07-large-5mb.md', import.meta.url), content);
console.log(`Generated ${Buffer.byteLength(content)} bytes in 672 sections.`);
