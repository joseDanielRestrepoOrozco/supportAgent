import { z } from 'zod';
import type { LlmTool } from '../../../core/llm/index.js';

export interface CurrentTimeInput {
  readonly timeZone?: string;
}

export interface CurrentTimeOutput {
  readonly iso: string;
  readonly timeZone: string;
  readonly localTime: string;
}

const inputSchema = z.object({
  timeZone: z.string().optional(),
});

export function createCurrentTimeTool(
  now: () => Date = () => new Date(),
): LlmTool<CurrentTimeInput, CurrentTimeOutput> {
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
      const { timeZone: requestedTimeZone } = inputSchema.parse(input);
      const timeZone = requestedTimeZone?.trim() || 'UTC';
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
