// Keeps the team's Notion table of issues and pull requests in step with
// GitHub. Each one gets a row when it opens, and its row's State follows it
// when it closes or reopens.
//
// The event that started the workflow says which one to sync, and a manual run
// names them by number. The details always come fresh from GitHub, so a late or
// repeated run still writes the current State. One without a row gets one
// whatever the event, which fills in what was missed.

import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';

const {
  GITHUB_API_URL,
  GITHUB_EVENT_PATH,
  GITHUB_REPOSITORY,
  GITHUB_TOKEN,
  NOTION_API_KEY,
  NOTION_API_URL = 'https://api.notion.com',
  NOTION_DATABASE,
} = process.env;

// Notion rejects a text object longer than this.
const MAX_TEXT_LENGTH = 2000;
const MAX_ATTEMPTS = 3;

async function request(method, url, headers, body) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method,
      headers: {'Content-Type': 'application/json', ...headers},
      body: body && JSON.stringify(body),
    });
    if (response.ok) return response.json();

    const retryAfter = Number(response.headers.get('Retry-After'));
    if (response.status === 429 && retryAfter && attempt < MAX_ATTEMPTS) {
      await sleep(retryAfter * 1000);
      continue;
    }
    throw new Error(
      `${method} ${url} answered ${response.status}: ${await response.text()}`,
    );
  }
}

const notion = (method, path, body) =>
  request(
    method,
    `${NOTION_API_URL}/v1/${path}`,
    {
      Authorization: `Bearer ${NOTION_API_KEY}`,
      // The last version that queries a database by its own ID.
      'Notion-Version': '2022-06-28',
    },
    body,
  );

/** Fetches an issue or a pull request, which share one set of numbers. */
const fetchItem = number =>
  request(
    'GET',
    `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/issues/${number}`,
    {Authorization: `Bearer ${GITHUB_TOKEN}`},
  );

/** Splits text into pieces Notion accepts, without cutting an emoji in half. */
function toRichText(text) {
  const pieces = [];
  let piece = '';
  for (const character of text) {
    if (piece.length + character.length > MAX_TEXT_LENGTH) {
      pieces.push(piece);
      piece = '';
    }
    piece += character;
  }
  if (piece) pieces.push(piece);
  return pieces.map(content => ({type: 'text', text: {content}}));
}

async function sync(item) {
  const state = item.state === 'open' ? 'Open' : 'Closed';
  const stateProperty = {State: {select: {name: state}}};

  // The table can hold several rows for one number, and all of them follow it.
  const {results: rows} = await notion(
    'POST',
    `databases/${NOTION_DATABASE}/query`,
    {filter: {property: 'Number', number: {equals: item.number}}},
  );
  for (const row of rows) {
    await notion('PATCH', `pages/${row.id}`, {properties: stateProperty});
  }
  if (rows.length > 0) {
    console.log(`Set #${item.number} to ${state}`);
    return;
  }

  await notion('POST', 'pages', {
    parent: {database_id: NOTION_DATABASE},
    properties: {
      Name: {title: toRichText(item.title)},
      ...stateProperty,
      Number: {number: item.number},
      URL: {url: item.html_url},
    },
    children: [
      {
        type: 'paragraph',
        paragraph: {rich_text: toRichText(item.body ?? '')},
      },
    ],
  });
  console.log(`Added #${item.number} as ${state}`);
}

/** Reads numbers separated by spaces or commas, with or without a #. */
function parseNumbers(text) {
  const words = text.split(/[\s,]+/).filter(Boolean);
  const numbers = words.map(word => Number(word.replace(/^#/, '')));
  if (!numbers.length || !numbers.every(n => Number.isInteger(n) && n > 0)) {
    throw new Error(`Expected numbers, such as "128 129", but got "${text}"`);
  }
  return numbers;
}

if (!NOTION_API_KEY || !NOTION_DATABASE) {
  throw new Error('The NOTION_API_KEY and NOTION_DATABASE secrets must be set');
}

const event = JSON.parse(await readFile(GITHUB_EVENT_PATH, 'utf8'));
const item = event.issue ?? event.pull_request;
const numbers = item ? [item.number] : parseNumbers(event.inputs.numbers);
for (const number of numbers) {
  await sync(await fetchItem(number));
}
