/**
 * In-memory stand-in for the parts of supabase-js the app uses. Like the real service it
 * returns at most 1,000 rows per select, and it enforces the table's two unique indexes.
 */
type Row = Record<string, unknown>;

const DUPLICATE = { code: '23505', message: 'duplicate key value violates unique constraint' };
const DOWN = { code: '500', message: 'Supabase is down' };

const clashes = (a: Row, b: Row) =>
  a.kind === b.kind && a.mobile === b.mobile && a.send_date === b.send_date &&
  (a.kind === 'scheduled' || (a.kind === 'broadcast' && a.point_id === b.point_id));

class FakeSupabase {
  /** `whatsapp_sends` */
  rows: Row[] = [];
  /** `whatsapp_stops` */
  stops: Row[] = [];
  down = false;
  /** `admin_audit` */
  audit: Row[] = [];
  /** Set to make only writes to `admin_audit` fail. */
  auditFails = false;
  /** `profiles` (staff accounts) */
  profiles: Row[] = [];
  /** Supabase Auth accounts made by invite, and every address an invite was sent to */
  authUsers: Row[] = [];
  invited: string[] = [];
  inviteError: Row | null = null;
  profileWriteError: Row | null = null;
  /** Runs just before a profile update: stands in for someone else changing it at that moment */
  beforeProfileUpdate: (() => void) | null = null;
  /** Set to make only the rate counters fail. */
  countersDown = false;
  /** Set to make only writes to `whatsapp_stops` fail. */
  stopsFail = false;
  /** Sign-in: what was asked of Supabase Auth, and by how many separate clients */
  authCalls: { method: string; args: Row }[] = [];
  authClients = 0;
  sendError: Row | null = null;
  verifyError: Row | null = null;
  /** The account each email belongs to, and the one code that opens it */
  accounts: Record<string, { id: string; code: string }> = {};
  /** `api_rate_counters`, ignoring the time windows */
  hits: Record<string, number> = {};
  private nextId = 1;

  /** A new client each time, like `createAuthClient` */
  authClient() {
    this.authClients++;
    return {
      auth: {
        signInWithOtp: async (args: Row) => {
          this.authCalls.push({ method: 'signInWithOtp', args });
          return { data: {}, error: this.down ? { ...DOWN, status: 500 } : this.sendError };
        },
        verifyOtp: async (args: Row) => {
          this.authCalls.push({ method: 'verifyOtp', args });
          const failed = (error: Row) => ({ data: { user: null, session: null }, error });
          if (this.down) return failed({ ...DOWN, status: 500 });
          if (this.verifyError) return failed(this.verifyError);
          const account = this.accounts[String(args.email)];
          if (account?.code !== args.token) return failed({ status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' });
          return { data: { user: { id: account.id, email: args.email }, session: {} }, error: null };
        },
      },
    };
  }

  reset() {
    this.rows = [];
    this.stops = [];
    this.down = false;
    this.audit = [];
    this.profiles = [];
    this.authUsers = [];
    this.invited = [];
    this.inviteError = null;
    this.profileWriteError = null;
    this.beforeProfileUpdate = null;
    this.countersDown = false;
    this.auditFails = false;
    this.authCalls = [];
    this.authClients = 0;
    this.sendError = null;
    this.verifyError = null;
    this.accounts = {};
    this.hits = {};
    this.stopsFail = false;
    this.nextId = 1;
  }

  private insert(input: Row | Row[]) {
    if (this.down) return { data: null, error: DOWN };
    const added: Row[] = [];
    for (const r of Array.isArray(input) ? input : [input]) {
      if ([...this.rows, ...added].some(x => clashes(x, r))) return { data: null, error: DUPLICATE };
      const now = new Date().toISOString();
      added.push({ created_at: now, updated_at: now, ...r, id: this.nextId++ });
    }
    this.rows.push(...added);
    return { data: added.map(r => ({ ...r })), error: null };
  }

  /** `profiles` reads all rows when awaited, or one by column */
  private profileQuery() {
    const all = () => (this.down ? { data: null, error: DOWN } : { data: this.profiles.map(r => ({ ...r })), error: null });
    return {
      then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(all()).then(ok, fail),
      eq: (column: string, value: unknown) => ({
        maybeSingle: async () => {
          if (this.down) return { data: null, error: DOWN };
          const found = this.profiles.find(r => r[column] === value);
          return { data: found ? { ...found } : null, error: null };
        },
      }),
    };
  }

  /** `profiles` updates: filtered by any number of columns, returning the rows that matched */
  private profileUpdate(changes: Row) {
    const filters: [string, unknown][] = [];
    const run = () => {
      if (this.down) return { data: null, error: DOWN };
      if (this.profileWriteError) return { data: null, error: this.profileWriteError };
      this.beforeProfileUpdate?.();
      const found = this.profiles.filter(r => filters.every(([c, v]) => (r[c] ?? null) === v));
      for (const r of found) Object.assign(r, changes);
      return { data: found.map(r => ({ ...r })), error: null };
    };
    const query = {
      eq: (column: string, value: unknown) => (filters.push([column, value]), query),
      select: async () => run(),
      then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, fail),
    };
    return query;
  }

  client = {
    auth: {
      admin: {
        listUsers: async () =>
          this.down ? { data: { users: [] }, error: DOWN } : { data: { users: this.authUsers.map(u => ({ ...u })) }, error: null },
        inviteUserByEmail: async (email: string) => {
          const failed = (error: Row) => ({ data: { user: null }, error });
          if (this.down) return failed(DOWN);
          if (this.inviteError) return failed(this.inviteError);
          if (this.authUsers.some(u => u.email === email)) return failed({ status: 422, code: 'email_exists', message: 'exists' });
          const user = { id: `auth-${this.nextId++}`, email };
          this.authUsers.push(user);
          this.invited.push(email);
          return { data: { user: { ...user } }, error: null };
        },
        updateUserById: async (id: string, attributes: Row) => {
          if (this.down) return { data: { user: null }, error: DOWN };
          Object.assign(this.authUsers.find(u => u.id === id) ?? {}, attributes);
          return { data: { user: { id } }, error: null };
        },
        deleteUser: async (id: string) => {
          if (this.down) return { data: { user: null }, error: DOWN };
          this.authUsers = this.authUsers.filter(u => u.id !== id);
          return { data: { user: null }, error: null };
        },
      },
    },
    rpc: async (name: string, args?: { p_partner: string }) => {
      if (this.down) return { data: null, error: DOWN };
      if (this.countersDown) return { data: null, error: DOWN };
      if (name === 'api_token_last_used') return { data: [], error: null };
      const { p_partner } = args!;
      const count = (this.hits[p_partner] = (this.hits[p_partner] ?? 0) + 1);
      const reset = new Date().toISOString();
      return { data: [{ min_count: count, min_reset: reset, day_count: count, day_reset: reset }], error: null };
    },
    from: (table: string) => ({
      upsert: async (input: Row[]) => {
        if (this.down || this.stopsFail) return { error: DOWN };
        for (const r of input) if (!this.stops.some(x => x.mobile === r.mobile)) this.stops.push({ ...r });
        return { error: null };
      },
      delete: () => ({
        eq: async (column: string, value: unknown) => {
          if (this.down) return { error: DOWN };
          this.stops = this.stops.filter(r => r[column] !== value);
          return { error: null };
        },
      }),
      insert: (input: Row | Row[]) => {
        if (table === 'profiles') {
          const error = this.down ? DOWN : this.profileWriteError;
          if (!error) this.profiles.push(...(Array.isArray(input) ? input : [input]).map(r => ({ ...r })));
          return Promise.resolve({ data: null, error });
        }
        if (table === 'admin_audit') {
          if (this.down || this.auditFails) return Promise.resolve({ data: null, error: DOWN });
          this.audit.push(...(Array.isArray(input) ? input : [input]).map(r => structuredClone(r)));
          return Promise.resolve({ data: null, error: null });
        }
        let result: ReturnType<FakeSupabase['insert']> | undefined;
        const run = () => (result ??= this.insert(input));
        return {
          then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, fail),
          select: () => ({
            single: async () => {
              const { data, error } = run();
              return { data: data?.[0] ?? null, error };
            },
          }),
        };
      },
      update: (changes: Row) => {
        if (table === 'profiles') return this.profileUpdate(changes);
        return {
          eq: async (column: string, value: unknown) => {
            if (this.down) return { error: DOWN };
            for (const r of this.rows) if (r[column] === value) Object.assign(r, changes);
            return { error: null };
          },
        };
      },
      select: () => {
        if (table === 'profiles') return this.profileQuery();
        if (table === 'admin_audit') {
          const keep: ((r: Row) => boolean)[] = [];
          const query = {
            in: (column: string, values: unknown[]) => (keep.push(r => values.includes(r[column])), query),
            neq: (column: string, value: unknown) => (keep.push(r => r[column] !== value), query),
            order: () => query,
            limit: async (count: number) =>
              this.down
                ? { data: null, error: DOWN }
                : { data: this.audit.filter(r => keep.every(f => f(r))).slice(0, count), error: null },
          };
          return query;
        }
        const filters: [string, unknown][] = [];
        const orders: [string, boolean][] = [];
        const minimums: [string, string][] = [];
        const query = {
          gte: (column: string, value: string) => (minimums.push([column, value]), query),
          eq: (column: string, value: unknown) => (filters.push([column, value]), query),
          order: (column: string, opts?: { ascending?: boolean }) => (orders.push([column, opts?.ascending !== false]), query),
          range: async (from: number, to: number) => {
            if (this.down) return { data: null, error: DOWN };
            const source = table === 'whatsapp_stops' ? this.stops : this.rows;
            const found = source.filter(
              r => filters.every(([c, v]) => r[c] === v) && minimums.every(([c, v]) => String(r[c]) >= v)
            );
            found.sort((a, b) => {
              for (const [column, ascending] of orders) {
                const x = a[column] as string | number;
                const y = b[column] as string | number;
                if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
              }
              return 0;
            });
            return { data: found.slice(from, Math.min(to + 1, from + 1000)).map(r => ({ ...r })), error: null };
          },
        };
        return query;
      },
    }),
  };
}

export const fakeSupabase = new FakeSupabase();
