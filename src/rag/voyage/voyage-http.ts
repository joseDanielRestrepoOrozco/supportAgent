const DEFAULT_BASE_URL = 'https://api.voyageai.com/v1';
const MAX_RETRIES = 5;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function retryDelayMs(response: Response | null, attempt: number): number {
  const retryAfter = response?.headers.get('retry-after');
  if (retryAfter !== null && retryAfter !== undefined) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return seconds * 1000;
    }
  }
  if (response?.status === 429) {
    return 60_000;
  }
  return 1000 * 2 ** attempt;
}

async function postWithRetry(
  url: string,
  init: RequestInit,
  fetchFn: FetchLike,
  attempt = 0,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch (error) {
    if (attempt >= MAX_RETRIES) {
      throw error;
    }
    await sleep(retryDelayMs(null, attempt));
    return postWithRetry(url, init, fetchFn, attempt + 1);
  }

  if (!RETRYABLE_STATUS.has(response.status) || attempt >= MAX_RETRIES) {
    return response;
  }

  await response.text();
  await sleep(retryDelayMs(response, attempt));
  return postWithRetry(url, init, fetchFn, attempt + 1);
}

export async function postVoyage(
  path: string,
  body: unknown,
  apiKey: string,
  fetchFn: FetchLike = fetch,
): Promise<Response> {
  const response = await postWithRetry(
    `${DEFAULT_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    fetchFn,
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Voyage request failed (${response.status}): ${details.slice(0, 500)}`);
  }

  return response;
}
