export interface DiffLine {
  kind: 'context' | 'added' | 'removed';
  oldLine?: number;
  newLine?: number;
  text: string;
}

export interface DiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
}

/**
 * Pure line-by-line LCS diff for Context Vault revision comparisons.
 * Safe for rendering directly via React JSX (never produces raw HTML).
 * Caps comparison size to keep mobile rendering instantaneous.
 */
export function computeLineDiff(oldText: string, newText: string, maxLines = 400): DiffResult {
  const a = oldText.replace(/\r\n/g, '\n').split('\n').slice(0, maxLines);
  const b = newText.replace(/\r\n/g, '\n').split('\n').slice(0, maxLines);
  const m = a.length;
  const n = b.length;

  // Compact DP table using Uint16Array rows
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'context', oldLine: i + 1, newLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'removed', oldLine: i + 1, text: a[i] });
      removed++;
      i++;
    } else {
      lines.push({ kind: 'added', newLine: j + 1, text: b[j] });
      added++;
      j++;
    }
  }

  while (i < m) {
    lines.push({ kind: 'removed', oldLine: i + 1, text: a[i] });
    removed++;
    i++;
  }
  while (j < n) {
    lines.push({ kind: 'added', newLine: j + 1, text: b[j] });
    added++;
    j++;
  }

  return { lines, added, removed };
}
