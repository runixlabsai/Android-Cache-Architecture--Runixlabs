import { SecretFinding } from '../types.ts';

interface SecretPattern {
  id: string;
  label: string;
  regex: RegExp;
  replacement: string;
}

const PATTERNS: SecretPattern[] = [
  {
    id: 'private_key',
    label: 'Private Key Block',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    id: 'google_api_key',
    label: 'Google API Key',
    regex: /\bAIza[0-9A-Za-z\-_]{32,}\b/g,
    replacement: '[REDACTED_GOOGLE_API_KEY]',
  },
  {
    id: 'openai_key',
    label: 'API Secret Key (sk-)',
    regex: /\bsk-[A-Za-z0-9\-_]{20,}\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    id: 'github_token',
    label: 'GitHub Token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  {
    id: 'aws_access_key',
    label: 'AWS Access Key ID',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_ACCESS_KEY]',
  },
  {
    id: 'slack_token',
    label: 'Slack Token',
    regex: /\bxox[baprs]-[0-9A-Za-z\-]{16,}\b/g,
    replacement: '[REDACTED_SLACK_TOKEN]',
  },
  {
    id: 'bearer_token',
    label: 'Bearer Authorization Token',
    regex: /Bearer\s+[A-Za-z0-9\-_.~+/]{24,}={0,2}/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    id: 'env_secret_assignment',
    label: 'Hardcoded Secret Assignment',
    regex: /\b(?:PASSWORD|PASSWD|SECRET|API_KEY|ACCESS_TOKEN|PRIVATE_TOKEN|AUTH_TOKEN)\s*[:=]\s*["']?[^\s"']{10,}["']?/gi,
    replacement: '[REDACTED_CREDENTIAL_ASSIGNMENT]',
  },
];

function maskPreview(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  if (flat.length <= 12) return '••••••';
  return `${flat.slice(0, 6)}…${flat.slice(-4)}`;
}

/**
 * Scans Context Vault text for accidentally pasted credentials, API keys, or private key blocks.
 * Runs 100% locally in the browser before saving or sending to Gemini.
 */
export function scanForSecrets(text: string): SecretFinding[] {
  if (!text) return [];
  const findings: SecretFinding[] = [];
  for (const pat of PATTERNS) {
    pat.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pat.regex.exec(text)) !== null) {
      findings.push({
        id: `${pat.id}_${match.index}`,
        label: pat.label,
        preview: maskPreview(match[0]),
        start: match.index,
        end: match.index + match[0].length,
      });
      if (findings.length >= 25) break;
    }
    if (findings.length >= 25) break;
  }
  return findings;
}

/**
 * Replaces detected secret material with deterministic redaction placeholders.
 */
export function redactSecrets(text: string): { redacted: string; count: number } {
  let out = text;
  let count = 0;
  for (const pat of PATTERNS) {
    pat.regex.lastIndex = 0;
    out = out.replace(pat.regex, () => {
      count++;
      return pat.replacement;
    });
  }
  return { redacted: out, count };
}
