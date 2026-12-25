import type { AgentTool } from '../../domain/agent/index.js';

export interface CurrentTimeInput {
  readonly timeZone?: string;
}

export interface CurrentTimeOutput {
  readonly iso: string;
  readonly timeZone: string;
  readonly localTime: string;
}

export function createCurrentTimeTool(
  now: () => Date = () => new Date(),
): AgentTool<CurrentTimeInput, CurrentTimeOutput> {
  return {
    name: 'current_time',
    description:
      'Returns the current date and time, optionally formatted in a specific IANA time zone.',
    inputSchema: {
      type: 'object',
      properties: {
        timeZone: {
          type: 'string',
          description:
            'IANA time zone, for example "America/Argentina/Buenos_Aires" or "Europe/Madrid". Defaults to UTC.',
        },
      },
      additionalProperties: false,
    },
    execute(input) {
      const timeZone = input.timeZone?.trim() || 'UTC';
      const date = now();

      let formatter: Intl.DateTimeFormat;
      try {
        formatter = new Intl.DateTimeFormat('en-US', {
          dateStyle: 'full',
          timeStyle: 'long',
          timeZone,
        });
      } catch {
        throw new Error(
          `Unknown time zone "${timeZone}". Use an IANA time zone such as "UTC" or "Europe/Madrid".`,
        );
      }

      return {
        iso: date.toISOString(),
        timeZone,
        localTime: formatter.format(date),
      };
    },
  };
}
