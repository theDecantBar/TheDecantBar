import test from "node:test";
import assert from "node:assert/strict";
import pool from "../server/config/db.js";
import {
  getProductReviews,
  createProductReview,
  updateProductReview,
  deleteProductReview,
} from "../server/controllers/productReviewController.js";

function makeRes() {
  return {
    code: 200,
    status(c) {
      this.code = c;
      return this;
    },
    json(d) {
      this.data = d;
      return this;
    },
  };
}

test("product reviews allow multiple reviews per user, enforce ownership, and support edit/delete", async (t) => {
  const rows = [];
  let nextId = 1;

  t.mock.method(pool, "query", async (sql, params = []) => {
    if (sql.includes("to_regclass")) return { rows: [] };
    if (sql.startsWith("SELECT id FROM products")) return { rows: [{ id: 10 }] };

    if (sql.includes("INSERT INTO product_reviews")) {
      const [productId, userId, rating, reviewText] = params;
      const row = {
        id: nextId++,
        product_id: productId,
        user_id: userId,
        rating,
        review_text: reviewText,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_edited: false,
        customer_name: userId === 1 ? "Alice" : "Bob",
        customer_city: "Mumbai",
        is_mine: true,
      };
      rows.unshift(row);
      return { rows: [row] };
    }

    if (sql.includes("FROM product_reviews pr")) {
      const [productId, viewerId] = params;
      const matched = rows
        .filter((r) => r.product_id === productId)
        .map((r) => ({
          ...r,
          is_mine: viewerId != null && r.user_id === viewerId,
        }));
      return { rows: matched };
    }

    if (sql.includes("COALESCE(ROUND(AVG(rating)")) {
      const [productId] = params;
      const matched = rows.filter((r) => r.product_id === productId);
      const count = matched.length;
      const avg = count
        ? Number((matched.reduce((s, r) => s + r.rating, 0) / count).toFixed(1))
        : 0;
      return {
        rows: [
          {
            average_rating: avg,
            review_count: count,
            five_star: matched.filter((r) => r.rating === 5).length,
            four_star: matched.filter((r) => r.rating === 4).length,
            three_star: matched.filter((r) => r.rating === 3).length,
            two_star: matched.filter((r) => r.rating === 2).length,
            one_star: matched.filter((r) => r.rating === 1).length,
          },
        ],
      };
    }

    if (sql.includes("UPDATE product_reviews")) {
      const [rating, reviewText, reviewId, userId] = params;
      const found = rows.find((r) => r.id === reviewId && r.user_id === userId);
      if (!found) return { rows: [] };
      found.rating = rating;
      found.review_text = reviewText;
      found.is_edited = true;
      return { rows: [{ ...found, is_mine: true }] };
    }

    if (sql.includes("DELETE FROM product_reviews")) {
      const [reviewId, userId] = params;
      const idx = rows.findIndex((r) => r.id === reviewId && r.user_id === userId);
      if (idx === -1) return { rows: [] };
      const [removed] = rows.splice(idx, 1);
      return { rows: [{ id: removed.id }] };
    }

    return { rows: [] };
  });

  // 1. Same user submits 2 separate reviews for product 10
  const r1 = makeRes();
  await createProductReview(
    { params: { productId: "10" }, user: { id: 1 }, body: { rating: 5, review_text: "First wear review" } },
    r1
  );
  assert.equal(r1.code, 201);

  const r2 = makeRes();
  await createProductReview(
    { params: { productId: "10" }, user: { id: 1 }, body: { rating: 4, review_text: "Second wear review" } },
    r2
  );
  assert.equal(r2.code, 201);
  assert.notEqual(r1.data.review.id, r2.data.review.id);

  // 2. Both reviews returned; is_mine true for user 1, false for user 2
  const listUser1 = makeRes();
  await getProductReviews({ params: { productId: "10" }, user: { id: 1 } }, listUser1);
  assert.equal(listUser1.data.review_count, 2);
  assert.equal(listUser1.data.reviews.every((r) => r.is_mine === true), true);

  const listUser2 = makeRes();
  await getProductReviews({ params: { productId: "10" }, user: { id: 2 } }, listUser2);
  assert.equal(listUser2.data.reviews.every((r) => r.is_mine === false), true);

  // 3. Another user cannot edit or delete user 1's review
  const badEdit = makeRes();
  await updateProductReview(
    { params: { reviewId: String(r1.data.review.id) }, user: { id: 2 }, body: { rating: 1, review_text: "Hijack" } },
    badEdit
  );
  assert.equal(badEdit.code, 404);

  const badDelete = makeRes();
  await deleteProductReview({ params: { reviewId: String(r1.data.review.id) }, user: { id: 2 } }, badDelete);
  assert.equal(badDelete.code, 404);

  // 4. Owner edits first review and deletes second review
  const okEdit = makeRes();
  await updateProductReview(
    { params: { reviewId: String(r1.data.review.id) }, user: { id: 1 }, body: { rating: 5, review_text: "Updated first review" } },
    okEdit
  );
  assert.equal(okEdit.code, 200);
  assert.equal(okEdit.data.review.is_edited, true);

  const okDelete = makeRes();
  await deleteProductReview({ params: { reviewId: String(r2.data.review.id) }, user: { id: 1 } }, okDelete);
  assert.equal(okDelete.code, 200);

  const finalList = makeRes();
  await getProductReviews({ params: { productId: "10" }, user: { id: 1 } }, finalList);
  assert.equal(finalList.data.review_count, 1);
  assert.equal(finalList.data.reviews[0].review_text, "Updated first review");
});
