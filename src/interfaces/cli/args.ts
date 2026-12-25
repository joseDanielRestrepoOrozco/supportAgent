export type CliCommand =
  | { readonly kind: 'run'; readonly prompt: string }
  | { readonly kind: 'help' };

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

export function parseCliArgs(args: readonly string[]): CliCommand {
  const normalizedArgs = args[0] === '--' ? args.slice(1) : args;

  if (normalizedArgs.includes('--help') || normalizedArgs.includes('-h')) {
    return { kind: 'help' };
  }

  const prompt = normalizedArgs.join(' ').trim();
  if (prompt.length === 0) {
    throw new CliUsageError('Prompt is required.');
  }

  return { kind: 'run', prompt };
}
