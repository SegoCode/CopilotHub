const GITHUB_PRICING_URL = 'https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing.md';
const ARENA_WEBDEV_URL = 'https://datasets-server.huggingface.co/rows?dataset=lmarena-ai/leaderboard-dataset&config=webdev&split=latest&length=100';

export async function fetchGithubPricing(read) {
  const md = await read(GITHUB_PRICING_URL, 'text');
  const lines = md.split(/\r?\n/);
  const header = lines.findIndex(line => /^\|\s*model/i.test(line) && /\|\s*input/i.test(line) && /\|\s*output/i.test(line));
  if (header < 0 || !lines.slice(header + 1).some(line => /^\|/.test(line) && /\$[\d.]+.*\$[\d.]+/.test(line))) {
    throw new Error('Invalid GitHub price table');
  }
  return md;
}

export async function fetchArenaWebdev(read) {
  const rows = [];
  let offset = 0, total;
  do {
    const page = await read(ARENA_WEBDEV_URL + '&offset=' + offset);
    total ??= page.num_rows_total ?? page.rows?.length;
    if (!page.rows?.length || !Number.isSafeInteger(total) || total < 1 || offset >= 3000) {
      throw new Error('Invalid or incomplete Arena pagination');
    }
    for (const { row } of page.rows) {
      if (row?.category === 'overall' && typeof row.model_name === 'string' && Number.isFinite(row.rating)) {
        rows.push({ model_name: row.model_name, rating: row.rating });
      }
    }
    offset += page.rows.length;
  } while (offset < total);
  if (!rows.length) throw new Error('No overall WebDev ratings');
  return rows;
}
