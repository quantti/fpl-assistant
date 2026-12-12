import { type ChatRequest, type PlayerCatalogue } from '../types';
import { apiFetch } from '../auth/apiFetch';

export type ChatOutcome =
  | { kind: 'completed'; content: string }
  | { kind: 'failed'; message: string } // isError message to append
  | { kind: 'gone' }
  | { kind: 'unauthorized' }
  | { kind: 'aborted' };

export interface ChatEvents {
  onConversation(id: string): void;
  onTruncated(dropped: number): void; // NaN/≤0 allowed; the hook picks the wording
  onCatalogue(catalogue: PlayerCatalogue): void;
  onToken(accumulated: string): void;
}

export const UNREACHABLE =
  'Could not reach the chat service. Check your connection — or, if you are running the app ' +
  'locally, that the backend is up — then try again.';

export function UNAVAILABLE(status: number): string {
  return `The chat service is temporarily unavailable (HTTP ${status}). Try again in a minute.`;
}

export function REJECTED(status: number): string {
  return `The chat request was rejected (HTTP ${status}). Reload the page and try again.`;
}

export const GENERATION_FAILED =
  'The assistant could not finish this answer — its AI service or a data lookup failed. The ' +
  'answer was not saved. Try again in a moment.';

const generationCauses = new Map([
  ['provider_rate_limit', 'The AI service rate limit or quota was reached.'],
  ['provider_timeout', 'The AI service took too long to answer.'],
  ['provider_unavailable', 'The AI service is temporarily unavailable.'],
  ['provider_rejected', 'The AI service rejected the request.'],
  ['output_limit', 'The AI reached its output limit before finishing the answer.'],
  ['empty_answer', 'The AI returned no answer.'],
  ['content_blocked', 'The AI service blocked the answer.'],
]);

export const INTERRUPTED =
  'The connection dropped before the answer finished. Wait a moment and check Conversations — ' +
  'the answer may have been saved — before sending again.';

export const GONE =
  'That conversation is no longer available. The messages above stay on screen but are no ' +
  'longer part of it — your next message starts a new conversation, without them.';

/** Retry-After in human terms. Empty when the header is missing — a suspended account has no when. */
function waitFor(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 90) return `Try again in ${plural(Math.ceil(seconds), 'second')}.`;
  const hours = seconds / 3600;
  if (hours < 1) return `Try again in ${plural(Math.ceil(seconds / 60), 'minute')}.`;
  if (hours < 48) return `Try again in ${plural(Math.round(hours), 'hour')}.`;
  return `Try again in ${plural(Math.round(hours / 24), 'day')}.`;
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

async function fetchSavedAnswer(
  path: string,
  signal: AbortSignal,
  events: ChatEvents,
): Promise<ChatOutcome | null> {
  const response = await apiFetch(path, { signal, cache: 'no-store' });
  if (response.status === 401) return { kind: 'unauthorized' };
  if (response.status === 404 || response.status >= 500) return null;
  if (!response.ok) return { kind: 'failed', message: INTERRUPTED };
  const { messages, catalogues } = (await response.json()) as {
    messages: { role: string; content: string; catalogueId?: string }[];
    catalogues?: Record<string, PlayerCatalogue>;
  };
  const answer = messages[0];
  if (answer?.role !== 'assistant' || !answer.content.trim()) {
    return { kind: 'failed', message: INTERRUPTED };
  }
  if (signal.aborted) return null;
  const catalogue = answer.catalogueId ? catalogues?.[answer.catalogueId] : undefined;
  if (catalogue) events.onCatalogue(catalogue);
  return { kind: 'completed', content: answer.content };
}

async function recoverAnswer(
  conversationId: string,
  answerId: string,
  signal: AbortSignal,
  events: ChatEvents,
): Promise<ChatOutcome> {
  // shortcut: bounded polling after a disconnect; use durable turn status when it is available.
  const recovery = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
  const path = `/api/conversations/${encodeURIComponent(conversationId)}/answers/${answerId}`;
  while (!recovery.aborted) {
    try {
      const saved = await fetchSavedAnswer(path, recovery, events);
      if (saved && !recovery.aborted) return saved;
    } catch {
      // A reconnect may fail until the browser has a connection again.
    }
    if (!recovery.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  return signal.aborted ? { kind: 'aborted' } : { kind: 'failed', message: INTERRUPTED };
}

/**
 * Runs one `POST /api/chat` turn to completion: the request, the status-code classification and
 * the SSE reader loop. Returns the outcome rather than throwing or touching UI state — the hook
 * decides what to show and when.
 */
export async function sendChatTurn(
  request: ChatRequest,
  signal: AbortSignal,
  events: ChatEvents,
): Promise<ChatOutcome> {
  let response: Response;
  try {
    response = await apiFetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  } catch {
    if (signal.aborted) return { kind: 'aborted' };
    return { kind: 'failed', message: UNREACHABLE };
  }

  // apiFetch has already signed out, so the sign-in screen is about to replace this view.
  if (response.status === 401) return { kind: 'unauthorized' };
  // The conversation is gone — deleted elsewhere, or never the caller's.
  if (response.status === 404) return { kind: 'gone' };
  // Two different 429s: the per-IP rate limit and the weekly quota. The backend says which in
  // the body, and Retry-After says when it frees.
  if (response.status === 429) {
    let reason = '';
    try {
      reason = (await response.text()).trim();
    } catch {
      if (signal.aborted) return { kind: 'aborted' };
      // Body unreadable — the status already told us which 429 this is broadly, fall back to
      // the generic reason.
    }
    const retryAfter = Number(response.headers.get('Retry-After'));
    return {
      kind: 'failed',
      message: [reason || 'Too many messages for now.', waitFor(retryAfter)]
        .filter(Boolean)
        .join(' '),
    };
  }
  if (response.status >= 500 && response.status <= 599) {
    return { kind: 'failed', message: UNAVAILABLE(response.status) };
  }
  if (!response.ok) {
    return { kind: 'failed', message: REJECTED(response.status) };
  }
  if (!response.body) {
    return { kind: 'failed', message: INTERRUPTED };
  }

  return readChatStream(response.body, request.conversationId, signal, events);
}

async function readChatStream(
  body: ReadableStream<Uint8Array>,
  conversationId: string | null,
  signal: AbortSignal,
  events: ChatEvents,
): Promise<ChatOutcome> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let failure: string | null = null;
  let outcome: ChatOutcome | null = null;
  let streamConversationId = conversationId;
  let answerId: string | undefined;

  const interrupted = (): ChatOutcome | Promise<ChatOutcome> => {
    if (signal.aborted) return { kind: 'aborted' };
    if (failure) return { kind: 'failed', message: failure };
    return streamConversationId && answerId
      ? recoverAnswer(streamConversationId, answerId, signal, events)
      : { kind: 'failed', message: INTERRUPTED };
  };

  // SSE events separated by a blank line. Dispatch on the `event:` line — the `done` event
  // carries empty data, so a data-presence check would swallow it. Token events' data is a
  // JSON-encoded string (the backend encodes so leading spaces and newlines survive SSE);
  // error/done payloads are plain text.
  const flushEvent = (block: string): void => {
    const lines = block.split('\n');
    const eventName =
      lines
        .find((l) => l.startsWith('event:'))
        ?.slice('event:'.length)
        .trim() ?? 'token';
    const data = lines
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice('data:'.length).replace(/^ /, ''))
      .join('\n');

    if (eventName === 'conversation') {
      try {
        const id: unknown = JSON.parse(data);
        if (typeof id !== 'string') return;
        streamConversationId = id;
        events.onConversation(id);
      } catch {
        // Unparseable id — the turn still streams; the next one opens a new conversation.
      }
      return;
    }
    if (eventName === 'answer-id') {
      if (/^[1-9]\d{0,18}$/.test(data)) answerId = data;
      return;
    }
    if (eventName === 'truncated') {
      events.onTruncated(Number(data));
      return;
    }
    if (eventName === 'catalogue') {
      try {
        const catalogue = JSON.parse(data) as PlayerCatalogue;
        if (
          typeof catalogue.catalogueId === 'string' &&
          typeof catalogue.season === 'string' &&
          Array.isArray(catalogue.players)
        ) {
          events.onCatalogue(catalogue);
        }
      } catch {
        // Catalogue metadata is optional; malformed identity evidence degrades to plain text.
      }
      return;
    }
    if (eventName === 'error') {
      const cause = generationCauses.get(data.trim());
      failure = cause ? `${cause} The answer was not saved.` : GENERATION_FAILED;
      return;
    }
    if (eventName === 'done') {
      // Resolve immediately — do not wait for EOF. A complete error frame wins over a later done.
      if (!failure && !accumulated.trim()) {
        failure = 'The AI returned no answer. The answer was not saved.';
      }
      outcome = failure
        ? { kind: 'failed', message: failure }
        : { kind: 'completed', content: accumulated };
      return;
    }
    if (eventName !== 'token') {
      // An unknown named event (e.g. a heartbeat) — not text. A comment-only block such as
      // `: ping` has no event: line, so it defaults to 'token' and falls through below, where
      // JSON.parse('') on its empty data throws and is caught, so it is skipped there instead.
      return;
    }
    try {
      accumulated += JSON.parse(data);
      events.onToken(accumulated);
    } catch {
      // Malformed token payload — skip it rather than corrupt the message.
    }
  };

  try {
    while (true) {
      let step: ReadableStreamReadResult<Uint8Array>;
      try {
        step = await reader.read();
      } catch {
        return interrupted();
      }
      if (step.done) break;
      // Normalize CRLF on the whole buffer, not the chunk — a \r\n split across chunks would
      // otherwise leave \n\r\n behind and break event framing.
      buffer = (buffer + decoder.decode(step.value, { stream: true })).replace(/\r\n/g, '\n');
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        flushEvent(buffer.slice(0, sep));
        buffer = buffer.slice(sep + 2);
        if (outcome) return outcome;
      }
    }
    // EOF: a trailing undelimited fragment (including an undelimited "done") is dropped.
    return interrupted();
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream may already be closed or errored — nothing to report.
    }
  }
}
