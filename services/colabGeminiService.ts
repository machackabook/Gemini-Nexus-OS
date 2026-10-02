import {spawn} from 'child_process';

export type ColabGeminiResult = {
  raw: unknown;
  text: string;
};

function extractText(payload: any): string {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p: any) => typeof p?.text === 'string' ? p.text : '').join('');
}

export function callColabGemini(prompt: string): Promise<ColabGeminiResult> {
  const sshBin = process.env.NEXUS_SSH_BIN || 'ssh';
  const host = process.env.NEXUS_COLAB_HOST || 'colab';
  const timeoutMs = Number(process.env.NEXUS_COLAB_TIMEOUT_MS || 180000);

  return new Promise((resolve, reject) => {
    const child = spawn(sshBin, [host], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('Colab Gemini backend timed out'));
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Colab Gemini backend failed with exit ${code}: ${stderr.trim()}`));
        return;
      }
      try {
        const raw = JSON.parse(stdout);
        resolve({raw, text: extractText(raw)});
      } catch {
        reject(new Error('Colab Gemini backend returned non-JSON output'));
      }
    });

    child.stdin.end(prompt);
  });
}
