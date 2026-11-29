export function resolveRelativePath(currentFilePath: string, targetPath: string): string {
  if (targetPath.startsWith('http://') || targetPath.startsWith('https://') || targetPath.startsWith('mailto:')) {
    return targetPath;
  }

  const decoded = decodeURIComponent(targetPath);

  // If target has no ../ and starts from root
  if (decoded.startsWith('/')) {
    return decoded.replace(/^\/+/, '');
  }

  const currentDir = currentFilePath.includes('/')
    ? currentFilePath.substring(0, currentFilePath.lastIndexOf('/'))
    : '';

  const full = currentDir ? `${currentDir}/${decoded}` : decoded;
  const parts = full.split('/');
  const stack: string[] = [];

  for (const p of parts) {
    if (p === '' || p === '.') continue;
    if (p === '..') {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(p);
    }
  }

  return stack.join('/');
}

export function computeRelativeLink(fromFilePath: string, toFilePath: string): string {
  const fromParts = fromFilePath.includes('/')
    ? fromFilePath.substring(0, fromFilePath.lastIndexOf('/')).split('/')
    : [];
  const toParts = toFilePath.split('/');

  let common = 0;
  while (common < fromParts.length && common < toParts.length - 1 && fromParts[common] === toParts[common]) {
    common++;
  }

  const ups = fromParts.length - common;
  const rel: string[] = [];
  for (let i = 0; i < ups; i++) {
    rel.push('..');
  }
  for (let i = common; i < toParts.length; i++) {
    rel.push(toParts[i]);
  }

  // URL encode spaces and special characters for standard markdown compliance
  return encodeURI(rel.join('/'));
}
