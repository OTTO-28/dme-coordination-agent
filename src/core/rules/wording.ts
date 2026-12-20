/**
 * The guard on LLM-worded patient messages. An LLM may rephrase a text, but
 * every figure, date, phone number and name in the fixed template must
 * survive exactly, and it may not add a number of its own. Anything else and
 * the template is sent instead. Pure, so it is tested like any other rule.
 */

/** Numbers as written: $74.42, (312) 555-0198, 20%, 13, 2027-01-08. */
const NUMBER = /\$\d[\d,]*(?:\.\d+)?|\(\d{3}\)\s?\d{3}-\d{4}|\d{4}-\d{2}-\d{2}|\d+(?:\.\d+)?%?/g;

export function numbersIn(text: string): string[] {
  return text.match(NUMBER) ?? [];
}

export interface WordingCheck {
  ok: boolean;
  problems: string[];
}

export function checkWording(template: string, candidate: string, mustKeep: string[], maxLength: number): WordingCheck {
  const problems: string[] = [];
  const text = candidate.trim();
  if (!text) problems.push("empty");
  if (text.length > maxLength) problems.push(`too long (${text.length} > ${maxLength})`);

  const expected = numbersIn(template);
  const got = numbersIn(text);
  for (const n of new Set(expected)) if (!got.includes(n)) problems.push(`dropped ${n}`);
  for (const n of new Set(got)) if (!expected.includes(n)) problems.push(`added ${n}`);

  for (const phrase of mustKeep) if (phrase && !text.includes(phrase)) problems.push(`dropped "${phrase}"`);
  return { ok: problems.length === 0, problems };
}
