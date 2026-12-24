import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  computeAuthorRoyalty,
  type AuthorInput,
  type BookInput,
} from "./royalty-oracle.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKFLOW_PATH = path.resolve(__dirname, "..", "n8n", "royalty-summary.workflow.json");

interface ParityFixture {
  name: string;
  today: string;
  author: AuthorInput;
  books: BookInput[];
}

function runNode7InSandbox(
  jsCode: string,
  fixture: ParityFixture,
  envOverrides: Record<string, string> = {}
) {
  const fixedNow = new Date(`${fixture.today}T12:00:00.000Z`).getTime();
  const RealDate = Date;
  class MockDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixedNow);
      } else {
        // @ts-expect-error forwarding Date constructor args
        super(...args);
      }
    }
    static now() {
      return fixedNow;
    }
  }

  const nodeOutputs: Record<string, unknown> = {
    "3a. Check Idempotency": {
      authorId: fixture.author.author_key,
      logId: `log_${fixture.author.author_key}`,
      nonce: "nonce-1",
    },
    "4. HTTP: Fetch Author": {
      response: {
        _id: fixture.author.author_key,
        name: fixture.author.name,
        city: fixture.author.city ?? "",
        email: fixture.author.email ?? "",
      },
    },
    "5. HTTP: Fetch Books": {
      response: {
        results: fixture.books.map((b) => ({
          _id: b.book_key,
          Author: b.author_key,
          title: b.title,
          status: b.status,
          publication_date: b.publication_date ?? null,
          copies_sold: b.copies_sold ?? 0,
          royalty_earned: b.royalty_earned ?? 0,
          royalty_paid: b.royalty_paid ?? 0,
          royalty_pending: b.royalty_pending,
          last_payout_date: b.last_payout_date ?? null,
        })),
      },
    },
  };

  const sandbox = {
    Date: MockDate,
    $env: {
      OVERDUE_DAYS: String(DEFAULT_CONFIG.overdue_days),
      PAYOUT_CYCLE: DEFAULT_CONFIG.payout_cycle,
      SETTLEMENT_WINDOW_DAYS: String(DEFAULT_CONFIG.settlement_window_days),
      MIN_PAYOUT_THRESHOLD: String(DEFAULT_CONFIG.min_payout_threshold),
      ...envOverrides,
    },
    $: (nodeName: string) => ({
      first: () => ({
        json: nodeOutputs[nodeName] ?? {},
      }),
    }),
  };

  const wrapped = `(function() {\n${jsCode}\n})()`;
  const result = vm.runInNewContext(wrapped, sandbox) as Array<{ json: Record<string, unknown> }>;
  return result[0].json;
}

const FIXTURES: ParityFixture[] = [
  {
    name: "1. In-production by substring (In Production - Cover Design / Typesetting)",
    today: "2026-12-24",
    author: { author_key: "a_prod", name: "Aarav" },
    books: [
      {
        book_key: "BK013",
        author_key: "a_prod",
        title: "Midnight in Mysore",
        status: "In Production - Typesetting",
        copies_sold: 0,
        royalty_earned: 0,
      },
      {
        book_key: "BK015",
        author_key: "a_prod",
        title: "Raising Roots",
        status: "In Production - Cover Design",
        copies_sold: 99,
        royalty_earned: 1200,
      },
    ],
  },
  {
    name: "2. Overdue by date (>90d since last payout -> RED / overdue)",
    today: "2026-12-24",
    author: { author_key: "AUTH001", name: "Priya Sharma" },
    books: [
      {
        book_key: "BK001",
        author_key: "AUTH001",
        title: "Whispers of the Ganges",
        status: "Published & Live",
        publication_date: "2023-06-20",
        copies_sold: 342,
        royalty_earned: 11970,
        royalty_paid: 8400,
        royalty_pending: 3570,
        last_payout_date: "2025-10-15",
      },
      {
        book_key: "BK002",
        author_key: "AUTH001",
        title: "The Saffron Diaries",
        status: "Published & Live",
        publication_date: "2024-01-10",
        copies_sold: 189,
        royalty_earned: 7938,
        royalty_paid: 7938,
        royalty_pending: 0,
        last_payout_date: "2025-12-01",
      },
    ],
  },
  {
    name: "3. Below-₹1,000 threshold rollover (Kavita Deshmukh)",
    today: "2026-12-24",
    author: { author_key: "AUTH009", name: "Kavita Deshmukh" },
    books: [
      {
        book_key: "BK015",
        author_key: "AUTH009",
        title: "Raising Roots",
        status: "In Production - Cover Design",
      },
      {
        book_key: "BK016",
        author_key: "AUTH009",
        title: "Monsoon Poems",
        status: "Published & Live",
        publication_date: "2025-08-01",
        copies_sold: 34,
        royalty_earned: 850,
        royalty_paid: 0,
        royalty_pending: 850,
        last_payout_date: null,
      },
    ],
  },
  {
    name: "4. Pending recent <=90d (YELLOW / pending)",
    today: "2026-12-24",
    author: { author_key: "a_yel", name: "Kabir" },
    books: [
      {
        book_key: "b_yel",
        author_key: "a_yel",
        title: "Spring Verse",
        status: "Published & Live",
        publication_date: "2026-11-01",
        copies_sold: 40,
        royalty_earned: 1200,
        royalty_paid: 0,
        royalty_pending: 1200,
      },
    ],
  },
  {
    name: "5. Over-payment (paid > earned -> clamped to 0 + anomaly)",
    today: "2026-12-24",
    author: { author_key: "a_ovr", name: "Kavya" },
    books: [
      {
        book_key: "b_ovr",
        author_key: "a_ovr",
        title: "Rounding Edge",
        status: "Published & Live",
        publication_date: "2025-05-01",
        copies_sold: 10,
        royalty_earned: 500,
        royalty_paid: 550,
        last_payout_date: "2025-11-01",
      },
    ],
  },
  {
    name: "6. Unrecognized book status surfaces in anomalies",
    today: "2026-12-24",
    author: { author_key: "a_unk", name: "Vikram" },
    books: [
      {
        book_key: "b_unk",
        author_key: "a_unk",
        title: "Mystery Status",
        status: "archived_legacy",
        publication_date: "2026-11-01",
        copies_sold: 20,
        royalty_earned: 600,
        royalty_paid: 0,
        royalty_pending: 600,
      },
    ],
  },
];

describe("Oracle <-> n8n Node 7 parity", () => {
  const workflow = JSON.parse(fs.readFileSync(WORKFLOW_PATH, "utf8"));
  const node7 = workflow.nodes.find((n: { id?: string }) => n.id === "node-7-compute-math");
  const node7Code: string = node7?.parameters?.jsCode ?? "";

  it("node 7 jsCode exists, is generated from royalty-oracle.ts, and workflow has no Fetch Payouts/RoyaltyRecords", () => {
    expect(node7Code).toContain("AUTO-GENERATED by scripts/build-n8n-math.ts");
    const ids = workflow.nodes.map((n: { id: string }) => n.id);
    expect(ids).not.toContain("node-6-fetch-payouts");
    expect(ids).not.toContain("node-6b-fetch-royalty-records");
  });

  for (const fixture of FIXTURES) {
    it(`matches oracle exactly for: ${fixture.name}`, () => {
      const expected = computeAuthorRoyalty(
        fixture.author,
        fixture.books,
        [],
        [],
        fixture.today,
        DEFAULT_CONFIG
      );

      const actual = runNode7InSandbox(node7Code, fixture);

      expect(actual.total_earned).toBe(expected.total_earned);
      expect(actual.total_paid).toBe(expected.total_paid);
      expect(actual.total_pending).toBe(expected.total_pending);
      expect(actual.payout_status).toBe(expected.payout_status);
      expect(actual.next_payout_sentence).toBe(expected.next_payout_sentence);
      expect(actual.anomalies).toEqual(expected.anomalies);
      expect(actual.books).toEqual(expected.books);
    });
  }
});
