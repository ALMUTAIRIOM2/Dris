// Handles this project's SQL, including comments and DO $$ ... $$ blocks.
export function splitStatements(text) {
  const statements = [];
  let buffer = '', quoted = false;
  for (const line of text.split('\n')) {
    const code = line.replace(/--.*$/, '');
    if ((code.match(/\$\$/g) || []).length % 2) quoted = !quoted;
    buffer += line + '\n';
    if (!quoted && code.trim().endsWith(';')) {
      if (buffer.replace(/--[^\n]*/g, '').trim()) statements.push(buffer);
      buffer = '';
    }
  }
  if (buffer.replace(/--[^\n]*/g, '').trim()) statements.push(buffer);
  return statements;
}
