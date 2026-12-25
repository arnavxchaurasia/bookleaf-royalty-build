import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  computeAuthorRoyalty,
  computeBookRoyalty,
  type AuthorInput,
  type BookInput,
} from "./royalty-oracle.js";

describe("royalty-oracle (ROYALTY-MATH-SPEC.md + KB)", () => {
  const TODAY = "2026-12-24";

  it("1. Book in production (substring match): badge NA and zeroed figures", () => {
    const book: BookInput = {
      book_key: "b_prod",
      author_key: "a1",
      title: "Raising Roots",
      status: "In Production - Cover Design",
      publication_date: null,
      copies_sold: 100, // even if dirty data exists, in_production must zero out
      royalty_earned: 5000,
    };

    const res = computeBookRoyalty(book, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.badge).toBe("NA");
    expect(res.status).toBe("in_production");
    expect(res.raw_status).toBe("In Production - Cover Design");
    expect(res.copies_sold).toBe(0);
    expect(res.royalty_earned).toBe(0);
    expect(res.royalty_paid).toBe(0);
    expect(res.royalty_pending).toBe(0);
    expect(res.last_payout_date).toBeNull();
    expect(res.anomaly).toBeNull();
  });

  it("2. Pending & never paid, published >90 days ago: RED badge (from publication_date)", () => {
    // 2026-01-01 to 2026-12-24 = 357 days (> 90)
    const book: BookInput = {
      book_key: "b_red",
      author_key: "a1",
      title: "Overdue Debut",
      status: "Published & Live",
      publication_date: "2026-01-01",
      copies_sold: 120,
      royalty_earned: 3600,
      royalty_paid: 0,
      royalty_pending: 3600,
      last_payout_date: null,
    };

    const res = computeBookRoyalty(book, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.copies_sold).toBe(120);
    expect(res.royalty_earned).toBe(3600);
    expect(res.royalty_paid).toBe(0);
    expect(res.royalty_pending).toBe(3600);
    expect(res.last_payout_date).toBeNull();
    expect(res.badge).toBe("RED");
  });

  it("3. Pending & never paid, published recently (<=90 days): YELLOW badge", () => {
    // 2026-11-10 to 2026-12-24 = 44 days (<= 90)
    const book: BookInput = {
      book_key: "b_yellow",
      author_key: "a1",
      title: "Fresh Release",
      status: "Published & Live",
      publication_date: "2026-11-10",
      copies_sold: 50,
      royalty_earned: 1500,
      royalty_paid: 0,
      royalty_pending: 1500,
    };

    const res = computeBookRoyalty(book, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.royalty_pending).toBe(1500);
    expect(res.badge).toBe("YELLOW");
  });

  it("4. Fully paid: GREEN badge and empty next_payout_sentence", () => {
    const author: AuthorInput = { author_key: "a_green", name: "Maya" };
    const books: BookInput[] = [
      {
        book_key: "b_green",
        author_key: "a_green",
        title: "Settled Book",
        status: "Published & Live",
        publication_date: "2024-01-10",
        copies_sold: 189,
        royalty_earned: 7938,
        royalty_paid: 7938,
        royalty_pending: 0,
        last_payout_date: "2025-12-01",
      },
    ];

    const res = computeAuthorRoyalty(author, books, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.total_earned).toBe(7938);
    expect(res.total_paid).toBe(7938);
    expect(res.total_pending).toBe(0);
    expect(res.payout_status).toBe("fully_paid");
    expect(res.next_payout_sentence).toBe("");
    expect(res.books[0].badge).toBe("GREEN");
    expect(res.books[0].last_payout_date).toBe("2025-12-01");
  });

  it("5. Mixed author (>= ₹1000 pending): correct roll-up & next-payout date sentence", () => {
    const author: AuthorInput = { author_key: "a_mix", name: "Rohan" };
    const books: BookInput[] = [
      {
        book_key: "b1",
        author_key: "a_mix",
        title: "Paid Book",
        status: "Published & Live",
        publication_date: "2025-01-01",
        copies_sold: 100,
        royalty_earned: 2500,
        royalty_paid: 2500,
        royalty_pending: 0,
        last_payout_date: "2025-11-15",
      },
      {
        book_key: "b2",
        author_key: "a_mix",
        title: "Pending Recent",
        status: "Published & Live",
        publication_date: "2026-11-01",
        copies_sold: 40,
        royalty_earned: 1200,
        royalty_paid: 200,
        royalty_pending: 1000,
        last_payout_date: "2026-12-01",
      },
      {
        book_key: "b3",
        author_key: "a_mix",
        title: "In Prod",
        status: "In Production - Typesetting",
      },
    ];

    const res = computeAuthorRoyalty(author, books, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.total_earned).toBe(3700);
    expect(res.total_paid).toBe(2700);
    expect(res.total_pending).toBe(1000);
    expect(res.payout_status).toBe("pending");
    // Today 2026-12-24 -> next quarter end 2026-12-31 -> +45 days = 2027-02-14
    expect(res.next_payout_sentence).toBe(
      "Your pending royalties of ₹1,000 are scheduled for the next quarterly cycle — expected on or around 2027-02-14."
    );
    expect(res.books.map((b) => b.badge)).toEqual(["GREEN", "YELLOW", "NA"]);
  });

  it("6. Below-₹1,000 threshold: rollover sentence", () => {
    const author: AuthorInput = { author_key: "a_low", name: "Kavita Deshmukh" };
    const books: BookInput[] = [
      {
        book_key: "BK015",
        author_key: "a_low",
        title: "Raising Roots",
        status: "In Production - Cover Design",
      },
      {
        book_key: "BK016",
        author_key: "a_low",
        title: "Monsoon Poems",
        status: "Published & Live",
        publication_date: "2025-08-01",
        copies_sold: 34,
        royalty_earned: 850,
        royalty_paid: 0,
        royalty_pending: 850,
        last_payout_date: null,
      },
    ];

    const res = computeAuthorRoyalty(author, books, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.total_pending).toBe(850);
    expect(res.payout_status).toBe("overdue");
    expect(res.books.map((b) => b.badge)).toEqual(["NA", "RED"]);
    expect(res.next_payout_sentence).toBe(
      "Your pending royalties of ₹850 are below BookLeaf's ₹1,000 minimum payout threshold and will roll over to the next quarterly cycle."
    );
  });

  it("7. Over-payment (paid > earned): pending clamped to 0, anomaly flagged, badge GREEN", () => {
    const author: AuthorInput = { author_key: "a_over", name: "Kavya" };
    const books: BookInput[] = [
      {
        book_key: "b_over",
        author_key: "a_over",
        title: "Rounding Edge",
        status: "Published & Live",
        publication_date: "2025-05-01",
        copies_sold: 10,
        royalty_earned: 500,
        royalty_paid: 550,
        last_payout_date: "2025-11-01",
      },
    ];

    const res = computeAuthorRoyalty(author, books, [], [], TODAY, DEFAULT_CONFIG);
    expect(res.books[0].royalty_pending).toBe(0);
    expect(res.books[0].badge).toBe("GREEN");
    expect(res.books[0].anomaly).toContain("Over-payment");
    expect(res.anomalies).toHaveLength(1);
    expect(res.total_pending).toBe(0);
    expect(res.payout_status).toBe("fully_paid");
  });
});
