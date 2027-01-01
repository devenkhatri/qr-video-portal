/**
 * In-memory stand-in for the parts of the Google Sheets API the app uses.
 * Like the real API, reads return strings and trim trailing empty cells and rows,
 * and a range naming a missing tab fails with "Unable to parse range".
 */
type Cell = string | number | boolean;
type Grid = string[][];

interface Range {
  tab: string;
  row: number; // 0-based start row
  col: number;
  endRow: number; // inclusive; Infinity when open
  endCol: number;
}

const colIndex = (letters: string) => letters.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function parseRange(range: string): Range {
  const m = /^([^!]+)!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(range);
  if (!m) throw new Error(`Unable to parse range: ${range}`);
  const [, tab, c1, r1, c2, r2] = m;
  const single = c2 === undefined;
  return {
    tab,
    col: colIndex(c1),
    row: r1 ? Number(r1) - 1 : 0,
    endCol: single ? Infinity : colIndex(c2),
    endRow: r2 ? Number(r2) - 1 : Infinity,
  };
}

function trimTrailing(row: string[]): string[] {
  let end = row.length;
  while (end > 0 && (row[end - 1] ?? '') === '') end--;
  return Array.from({ length: end }, (_, i) => row[i] ?? '');
}

class FakeSheet {
  private tabs: Record<string, Grid> = {};
  /** Every write, in order, so a test can assert exactly which cells were touched. */
  writes: { op: string; range: string }[] = [];
  /** Set to make every call fail, to simulate a Google outage. */
  down = false;
  /** Grid sizes set by `limit`; other tabs grow freely. */
  private limits: Record<string, { rows: number; columns: number }> = {};

  /** Give a tab a fixed grid, like a real one: an update past it fails. */
  limit(tab: string, rows: number, columns: number) {
    this.limits[tab] = { rows, columns };
  }

  reset() {
    this.limits = {};
    this.tabs = {};
    this.writes = [];
    this.down = false;
  }

  seed(tab: string, rows: Cell[][]) {
    this.tabs[tab] = rows.map(r => r.map(String));
  }

  rows(tab: string): Grid {
    return (this.tabs[tab] ?? []).map(r => [...r]);
  }

  private grid(r: Range, range: string): Grid {
    if (this.down) throw new Error('Sheets is down');
    const grid = this.tabs[r.tab];
    if (!grid) throw new Error(`Unable to parse range: ${range}`);
    return grid;
  }

  private write(range: string, values: Cell[][]) {
    const r = parseRange(range);
    const grid = this.grid(r, range);
    const limit = this.limits[r.tab];
    const width = Math.max(0, ...values.map(row => row.length));
    if (limit && (r.row + values.length > limit.rows || r.col + width > limit.columns)) {
      throw new Error(`Range (${range}) exceeds grid limits.`);
    }
    values.forEach((row, i) => {
      const target = (grid[r.row + i] ??= []);
      // Like the real API, null leaves the cell as it was
      row.forEach((v, c) => v !== null && (target[r.col + c] = String(v)));
    });
    for (let i = 0; i < grid.length; i++) grid[i] = Array.from(grid[i] ?? [], v => v ?? '');
  }

  client = {
    spreadsheets: {
      values: {
        get: async ({ range }: { range: string }) => {
          const r = parseRange(range);
          const rows = this.grid(r, range)
            .slice(r.row, r.endRow === Infinity ? undefined : r.endRow + 1)
            .map(row => trimTrailing(row.slice(r.col, r.endCol === Infinity ? undefined : r.endCol + 1)));
          while (rows.length && rows[rows.length - 1].length === 0) rows.pop();
          return { data: { values: rows } };
        },
        update: async ({ range, requestBody }: { range: string; requestBody: { values: Cell[][] } }) => {
          this.write(range, requestBody.values);
          this.writes.push({ op: 'update', range });
          return { data: {} };
        },
        append: async ({ range, requestBody }: { range: string; requestBody: { values: Cell[][] } }) => {
          const r = parseRange(range);
          const grid = this.grid(r, range);
          requestBody.values.forEach(row => grid.push(row.map(String)));
          this.writes.push({ op: 'append', range });
          return { data: {} };
        },
        clear: async ({ range }: { range: string }) => {
          const r = parseRange(range);
          const grid = this.grid(r, range);
          grid.forEach((row, i) => {
            if (i < r.row || i > r.endRow) return;
            for (let c = r.col; c < row.length && c <= r.endCol; c++) row[c] = '';
          });
          this.writes.push({ op: 'clear', range });
          return { data: {} };
        },
        batchUpdate: async ({ requestBody }: { requestBody: { data: { range: string; values: Cell[][] }[] } }) => {
          for (const d of requestBody.data) {
            this.write(d.range, d.values);
            this.writes.push({ op: 'batchUpdate', range: d.range });
          }
          return { data: {} };
        },
      },
      // Tab ids are their position, which is enough for appendDimension
      get: async () => ({
        data: {
          sheets: Object.keys(this.tabs).map((title, sheetId) => ({
            properties: {
              sheetId,
              title,
              gridProperties: {
                rowCount: this.limits[title]?.rows ?? 1000,
                columnCount: this.limits[title]?.columns ?? 26,
              },
            },
          })),
        },
      }),
      batchUpdate: async ({ requestBody }: { requestBody: { requests: {
        addSheet?: { properties: { title: string } };
        appendDimension?: { sheetId: number; dimension: 'ROWS' | 'COLUMNS'; length: number };
      }[] } }) => {
        for (const req of requestBody.requests) {
          if (req.addSheet) this.tabs[req.addSheet.properties.title] = [];
          if (req.appendDimension) {
            const { sheetId, dimension, length } = req.appendDimension;
            const limit = this.limits[Object.keys(this.tabs)[sheetId]];
            if (limit) limit[dimension === 'ROWS' ? 'rows' : 'columns'] += length;
          }
        }
        return { data: {} };
      },
    },
  };
}

export const fakeSheet = new FakeSheet();
