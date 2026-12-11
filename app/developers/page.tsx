import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { LANGUAGES } from '@/lib/languages';
import { getSettings } from '@/lib/settings';
import { getRequestOrigin } from '@/lib/requestOrigin';
import styles from './developers.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const { site_name: name } = await getSettings();
  return {
    title: 'Partner API documentation',
    description: `How hospitals and partner organisations fetch ${name} guide content (chapters and points in Gujarati, Hindi and English) through a token-authenticated REST API.`,
  };
}

const TOKEN = 'qrp_live_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
const LANG_CODES = LANGUAGES.map(l => l.code);

const SECTIONS = [
  ['overview', 'Overview'],
  ['auth', 'Authentication'],
  ['endpoints', 'Endpoints'],
  ['sync', 'Keeping a copy in sync'],
  ['errors', 'Errors'],
  ['limits', 'Rate limits'],
  ['content', 'Content notes'],
  ['versioning', 'Versioning'],
  ['support', 'Support'],
] as const;

function Code({ children, label }: { children: string; label?: string }) {
  return (
    <figure className={styles.code}>
      {label && <figcaption>{label}</figcaption>}
      <pre tabIndex={0}>
        <code>{children.trim()}</code>
      </pre>
    </figure>
  );
}

function Endpoint({
  id,
  path,
  summary,
  params,
  request,
  response,
  children,
}: {
  id: string;
  path: string;
  summary: string;
  params: [string, string, string][];
  request: string;
  response: string;
  children?: ReactNode;
}) {
  return (
    <article className={styles.endpoint} id={id} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className={styles.endpointHead}>
        <span className={styles.method}>GET</span>
        <code>{path}</code>
      </h3>
      <p>{summary}</p>
      {params.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Parameter</th>
                <th scope="col">Required</th>
                <th scope="col">Description</th>
              </tr>
            </thead>
            <tbody>
              {params.map(([name, req, desc]) => (
                <tr key={name}>
                  <td><code>{name}</code></td>
                  <td>{req}</td>
                  <td>{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {children}
      <Code label="Request">{request}</Code>
      <Code label="Response 200">{response}</Code>
    </article>
  );
}


export default async function DevelopersPage() {
  const { site_name: siteName } = await getSettings();
  // The docs show the host the reader is on, so examples work on any domain or preview
  const BASE = `${await getRequestOrigin()}/api/v1`;
  const curl = (path: string) => `curl -H "Authorization: Bearer $API_TOKEN" \\\n  "${BASE}${path}"`;
  return (
    <>
      <SiteHeader />
      <main id="main" className={styles.main}>
        <header className={styles.hero}>
          <div className={styles.container}>
            <span className={styles.eyebrow}>Partner API · v1</span>
            <h1 className={styles.title}>Use our guide content in your own systems</h1>
            <p className={styles.lead}>
              Hospitals and partner organisations can fetch the {siteName} patient guide (chapters, points, images and
              videos in Gujarati, Hindi and English) over a simple read-only REST API, and keep their copy up to date.
            </p>
          </div>
        </header>

        <div className={`${styles.container} ${styles.layout}`}>
          <nav className={styles.toc} aria-label="On this page">
            <p className={styles.tocTitle}>On this page</p>
            <ol>
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`}>{label}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className={styles.body}>
            <section id="overview" aria-labelledby="overview-h">
              <h2 id="overview-h">Overview</h2>
              <ul>
                <li>
                  Base URL: <code>{BASE}</code>
                </li>
                <li>All endpoints are <code>GET</code> and return JSON (UTF-8).</li>
                <li>
                  Content is the patient guide only: chapters and the points inside them. No patient or user data is
                  available through this API.
                </li>
                <li>
                  Languages: {LANGUAGES.map((l, i) => (
                    <span key={l.code}>
                      {i > 0 && ', '}
                      <code>{l.code}</code> ({l.english})
                    </span>
                  ))}
                  . Your account is enabled for some or all of them.
                </li>
                <li>
                  Access is by invitation. To request access, or another language, contact the program team (see{' '}
                  <a href="#support">Support</a>).
                </li>
              </ul>
            </section>

            <section id="auth" aria-labelledby="auth-h">
              <h2 id="auth-h">Authentication</h2>
              <p>
                Every request needs your API token in the <code>Authorization</code> header. Tokens look like{' '}
                <code>qrp_live_</code> followed by 43 characters.
              </p>
              <Code>{`Authorization: Bearer ${TOKEN}`}</Code>
              <ul>
                <li>
                  <strong>Call the API from your server, never from a browser or mobile app.</strong> Anyone who can see
                  the token can use your account. Cross-origin browser requests are not supported.
                </li>
                <li>Store the token in a secrets manager or environment variable, not in source code.</li>
                <li>
                  Tokens may have an expiry date. When we rotate a token, the old one keeps working for an agreed grace
                  period (usually 7 days) so you can switch without downtime.
                </li>
                <li>
                  If a token may have leaked, tell us straight away. We can revoke it immediately and issue a new one.
                </li>
                <li>Your account may also be limited to specific server IP addresses.</li>
              </ul>
            </section>

            <section id="endpoints" aria-labelledby="endpoints-h">
              <h2 id="endpoints-h">Endpoints</h2>

              <Endpoint
                id="ep-languages"
                path="/languages"
                summary="The languages your account can use that currently have content. Start here."
                params={[]}
                request={curl('/languages')}
                response={`{
  "languages": [
    { "code": "gu", "name": "Gujarati" },
    { "code": "en", "name": "English" }
  ]
}`}
              />

              <Endpoint
                id="ep-chapters"
                path="/chapters?lang={lang}"
                summary="All chapters in a language, in reading order."
                params={[['lang', 'Yes', `One of ${LANG_CODES.join(', ')}.`]]}
                request={curl('/chapters?lang=en')}
                response={`{
  "lang": "en",
  "chapters": [
    {
      "id": "diagnosis",
      "order": 1,
      "title": "Diagnosis",
      "description": "Understand how cancer is tested for and diagnosed.",
      "icon": "🔬",
      "pointCount": 4,
      "updatedAt": "2026-11-28T09:14:03.000Z"
    }
  ]
}`}
              />

              <Endpoint
                id="ep-chapter"
                path="/chapters/{id}?lang={lang}"
                summary="One chapter with all of its points, in order."
                params={[
                  ['id', 'Yes', 'Chapter id from /chapters.'],
                  ['lang', 'Yes', `One of ${LANG_CODES.join(', ')}.`],
                ]}
                request={curl('/chapters/diagnosis?lang=en')}
                response={`{
  "lang": "en",
  "chapter": { "id": "diagnosis", "order": 1, "title": "Diagnosis", "...": "..." },
  "points": [
    {
      "id": "diagnosis-1",
      "chapterId": "diagnosis",
      "order": 1,
      "heading": "How is cancer diagnosed?",
      "text": "Diagnosis may need examination, scans and a biopsy.",
      "images": ["https://.../scan.jpg"],
      "video": {
        "youtubeId": "abc123XYZ_0",
        "url": "https://www.youtube.com/watch?v=abc123XYZ_0"
      },
      "questions": [
        {
          "id": "diagnosis-1-q1",
          "order": 1,
          "question": "Which test confirms a cancer diagnosis?",
          "options": [
            { "key": "a", "text": "Biopsy" },
            { "key": "b", "text": "Blood pressure check" }
          ],
          "correct": "a",
          "explanation": "A biopsy examines a tissue sample under a microscope."
        }
      ],
      "updatedAt": "2026-11-28T09:14:03.000Z"
    }
  ]
}`}
              />

              <Endpoint
                id="ep-point"
                path="/points/{id}?lang={lang}"
                summary="A single point, in the same shape as inside a chapter."
                params={[
                  ['id', 'Yes', 'Point id.'],
                  ['lang', 'Yes', `One of ${LANG_CODES.join(', ')}.`],
                ]}
                request={curl('/points/diagnosis-1?lang=en')}
                response={`{
  "lang": "en",
  "point": { "id": "diagnosis-1", "chapterId": "diagnosis", "...": "..." }
}`}
              />

              <Endpoint
                id="ep-changes"
                path="/changes?since={time}"
                summary="What was added, edited or removed since a point in time. Language-independent: it returns ids, and you fetch the content in your languages."
                params={[
                  [
                    'since',
                    'No',
                    'ISO 8601 time, e.g. 2026-12-01T00:00:00Z. Use the serverTime from your previous call. Omit it to list everything.',
                  ],
                ]}
                request={curl('/changes?since=2026-12-01T00:00:00Z')}
                response={`{
  "chapters": [
    { "id": "diagnosis", "chapterId": "diagnosis", "status": "active", "updatedAt": "2026-12-02T10:01:00.000Z" }
  ],
  "points": [
    { "id": "diagnosis-1", "chapterId": "diagnosis", "status": "active",  "updatedAt": "2026-12-02T10:01:00.000Z" },
    { "id": "diagnosis-5", "chapterId": "diagnosis", "status": "removed", "updatedAt": "2026-12-02T09:40:00.000Z" }
  ],
  "serverTime": "2026-12-03T07:28:00.000Z"
}`}
              >
                <p>
                  <code>status: &quot;removed&quot;</code> means the item has been taken down: delete or hide your copy.
                </p>
              </Endpoint>
            </section>

            <section id="sync" aria-labelledby="sync-h">
              <h2 id="sync-h">Keeping a copy in sync</h2>
              <p>Most partners store the content in their own system and refresh it on a schedule:</p>
              <ol className={styles.steps}>
                <li>
                  <strong>First load.</strong> Call <code>/changes</code> with no <code>since</code> and save the{' '}
                  <code>serverTime</code>. Then, for each language, call <code>/chapters</code> and{' '}
                  <code>/chapters/&#123;id&#125;</code> for every chapter.
                </li>
                <li>
                  <strong>Every hour or so</strong>, call <code>/changes?since=&lt;saved serverTime&gt;</code>. For each
                  item:
                  <ul>
                    <li>
                      <code>active</code>: refetch it (or its chapter) in each of your languages. A 404 means it has no
                      content in that language: remove it for that language.
                    </li>
                    <li><code>removed</code>: delete or hide your copy.</li>
                  </ul>
                  Then save the new <code>serverTime</code>.
                </li>
                <li>
                  <strong>Once a week</strong>, do a full refresh (step 1). Occasionally content is corrected outside our
                  normal editing workflow, and a full refresh picks up anything the change feed can&apos;t see.
                </li>
              </ol>
              <p>
                <code>serverTime</code> overlaps slightly with the previous window, so you may see the same item twice.
                That&apos;s deliberate (it means nothing is ever missed), so make your updates idempotent. Edits appear
                in the API within about a minute.
              </p>
            </section>

            <section id="errors" aria-labelledby="errors-h">
              <h2 id="errors-h">Errors</h2>
              <p>Errors use standard HTTP status codes and always have the same body:</p>
              <Code>{`{
  "error": { "code": "lang_not_allowed", "message": "Your account does not have access to language \\"hi\\"." },
  "requestId": "6f1c2a1e-3b0d-4c55-9b7e-0d6c3f1f2a90"
}`}</Code>
              <p>
                Branch on <code>error.code</code>, not on the message text, which may change. Every response (success or
                error) also has an <code>X-Request-Id</code> header; quote it if you contact us.
              </p>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Status</th>
                      <th scope="col">Code</th>
                      <th scope="col">Meaning and what to do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['400', 'invalid_request', 'A parameter is missing or malformed (e.g. no lang, or a bad since). Fix the request.'],
                      ['401', 'unauthorized', 'Token missing, wrong, or revoked. Check the header; ask us for a new token if needed.'],
                      ['401', 'token_expired', 'Token has passed its expiry date. Ask us for a new one.'],
                      ['403', 'partner_suspended', 'API access for your account is paused. Contact us.'],
                      ['403', 'ip_not_allowed', 'The call came from an IP address not on your allowlist. Send us your new server IPs.'],
                      ['403', 'lang_not_allowed', 'Your account is not enabled for that language.'],
                      ['404', 'not_found', 'No such chapter or point in that language. Treat it as removed for that language.'],
                      ['429', 'rate_limited', 'Too many calls. Wait for the Retry-After header (seconds), then retry.'],
                      ['503', 'unavailable', 'Temporary problem on our side. Retry after a short wait, with backoff.'],
                      ['500', 'internal', 'Unexpected error. Retry later; if it persists, contact us with the requestId.'],
                    ].map(([s, c, d]) => (
                      <tr key={c}>
                        <td>{s}</td>
                        <td><code>{c}</code></td>
                        <td>{d}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section id="limits" aria-labelledby="limits-h">
              <h2 id="limits-h">Rate limits</h2>
              <p>
                Each account has a per-minute and a per-day limit (by default 60 per minute and 10,000 per day; per day
                resets at midnight India time). A full refresh takes one call per chapter per language plus a few more,
                so normal syncing stays far below the limits. Space out bulk fetches rather than sending them all at once.
              </p>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Header</th>
                      <th scope="col">Meaning</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td><code>X-RateLimit-Limit</code></td><td>Your per-minute limit.</td></tr>
                    <tr><td><code>X-RateLimit-Remaining</code></td><td>Calls left in the current minute.</td></tr>
                    <tr><td><code>X-RateLimit-Reset</code></td><td>When the current minute window resets (Unix seconds).</td></tr>
                    <tr><td><code>Retry-After</code></td><td>On 429 or 503: seconds to wait before retrying.</td></tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section id="content" aria-labelledby="content-h">
              <h2 id="content-h">Content notes</h2>
              <ul>
                <li>
                  <strong>Strictly per language.</strong> There is no fallback to another language. A chapter without a
                  title in your language is not listed, and a point with nothing in your language is left out. Fields with
                  no text are empty strings.
                </li>
                <li>
                  <strong>Quiz.</strong> Each point has a <code>questions</code> array of multiple-choice questions in the
                  requested language (empty when there are none). <code>correct</code> is the <code>key</code> of the right
                  option; show <code>explanation</code> after the answer. Editing a quiz updates the point&apos;s{' '}
                  <code>updatedAt</code>, so <code>/changes</code> reports it.
                </li>
                <li>
                  <strong>Text</strong> is plain text (no HTML). Keep line breaks as they are.
                </li>
                <li>
                  <strong>Images</strong> are absolute URLs. They can change when content is edited, so take them from
                  the latest response rather than assuming they stay fixed. Caching your own copy is fine.
                </li>
                <li>
                  <strong>Videos</strong> are on YouTube. Embed them with the YouTube player using <code>youtubeId</code>, or
                  link to <code>url</code>.
                </li>
                <li>
                  <strong>Medical content.</strong> This guide supports, and does not replace, advice from a patient&apos;s
                  own care team. Please show that clearly wherever you display it, and keep the content unaltered.
                </li>
                <li>
                  Responses are marked <code>Cache-Control: private, no-store</code>. Store what you need in your own
                  database rather than in an HTTP cache.
                </li>
              </ul>
            </section>

            <section id="versioning" aria-labelledby="versioning-h">
              <h2 id="versioning-h">Versioning</h2>
              <p>
                The version is in the path (<code>/api/v1</code>). Within v1 we may <em>add</em> endpoints, fields and
                error codes, so ignore fields you don&apos;t recognise. Anything that would break an existing integration
                (removing or renaming a field, changing its type or meaning) will only happen in a new version, with
                notice to every partner in advance.
              </p>
            </section>

            <section id="support" aria-labelledby="support-h">
              <h2 id="support-h">Support</h2>
              <p>
                Your account contact on the program team issues tokens, changes limits and languages, and handles
                questions. When reporting a problem, include the <code>requestId</code>, the time, and the endpoint you
                called. Never send your token itself, by email or anywhere else.
              </p>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter lang="en" />
    </>
  );
}
