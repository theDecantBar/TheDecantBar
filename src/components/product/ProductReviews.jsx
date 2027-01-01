import { useState, useEffect, useCallback } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Star,
  Trash2,
  Pencil,
  Send,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  LogIn,
  Image as ImageIcon,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { isAuthTokenError, isTokenExpired, notifyAuthExpired } from "../../utils/authSession";
import { Avatar, AvatarFallback } from "../ui/avatar";

const INITIAL_VISIBLE_REVIEWS = 6;

function getInitials(name) {
  const clean = String(name || "Customer").trim();
  if (!clean) return "C";
  return clean
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function ProductReviews({
  productId,
  productName = "",
  productImage = "",
}) {
  const { token, isAuthenticated } = useAuth();
  const location = useLocation();

  const [reviews, setReviews] = useState([]);
  const [averageRating, setAverageRating] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [ratingDistribution, setRatingDistribution] = useState({
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  });

  // New review form state (default unselected rating = 0)
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // List & pagination state
  const [loading, setLoading] = useState(true);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [expandedCardIds, setExpandedCardIds] = useState({});

  // Edit modal state
  const [editingReview, setEditingReview] = useState(null);
  const [editRating, setEditRating] = useState(5);
  const [editHoverRating, setEditHoverRating] = useState(0);
  const [editText, setEditText] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  // Delete confirmation modal state
  const [deletingReview, setDeletingReview] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Product photo preview modal
  const [previewOpen, setPreviewOpen] = useState(false);

  // Notification banner
  const [notice, setNotice] = useState(null);

  const showNotice = useCallback((type, text) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const loadReviews = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/product-reviews/${productId}`, {
        cache: "no-store",
        headers: token && !isTokenExpired(token) ? { Authorization: `Bearer ${token}` } : {},
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to load reviews.");
      }

      setShowAllReviews(false);
      setReviews(data.reviews || []);
      setAverageRating(Number(data.average_rating || 0));
      setReviewCount(Number(data.review_count || 0));

      setRatingDistribution({
        5: Number(
          data.rating_distribution?.[5] ??
            data.rating_distribution?.five_star ??
            0
        ),
        4: Number(
          data.rating_distribution?.[4] ??
            data.rating_distribution?.four_star ??
            0
        ),
        3: Number(
          data.rating_distribution?.[3] ??
            data.rating_distribution?.three_star ??
            0
        ),
        2: Number(
          data.rating_distribution?.[2] ??
            data.rating_distribution?.two_star ??
            0
        ),
        1: Number(
          data.rating_distribution?.[1] ??
            data.rating_distribution?.one_star ??
            0
        ),
      });
    } catch (error) {
      showNotice("error", error.message || "Unable to load reviews.");
    } finally {
      setLoading(false);
    }
  }, [productId, token, showNotice]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadReviews();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReviews]);

  // Escape key closes modals
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (editingReview && !editSaving) setEditingReview(null);
        if (deletingReview && !deleting) setDeletingReview(null);
        if (previewOpen) setPreviewOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingReview, editSaving, deletingReview, deleting, previewOpen]);

  // Submit a brand-new review (always POST; multiple per user allowed)
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setNotice(null);

    if (!isAuthenticated || !token) {
      showNotice("error", "Please log in to submit a review.");
      return;
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      showNotice("error", "Please select a star rating before submitting.");
      return;
    }

    if (!reviewText.trim()) {
      showNotice("error", "Please write your review comment.");
      return;
    }

    try {
      setSubmitting(true);
      const response = await fetch(`/api/product-reviews/${productId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rating,
          review_text: reviewText.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (isAuthTokenError(response.status, data, Boolean(token))) {
          notifyAuthExpired(data.message);
        }
        throw new Error(data.message || "Could not submit review.");
      }

      // Reset form ONLY after successful submission
      setRating(0);
      setHoverRating(0);
      setReviewText("");
      showNotice("success", data.message || "Your review has been submitted.");
      await loadReviews();
    } catch (error) {
      showNotice("error", error.message || "Could not submit review.");
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (review) => {
    setEditingReview(review);
    setEditRating(review.rating);
    setEditHoverRating(0);
    setEditText(review.review_text);
    setEditError("");
  };

  // Save Edited Review
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingReview || editSaving) return;
    setEditError("");

    if (!Number.isInteger(editRating) || editRating < 1 || editRating > 5) {
      setEditError("Please select a star rating from 1 to 5.");
      return;
    }

    if (!editText.trim()) {
      setEditError("Review comment cannot be empty.");
      return;
    }

    try {
      setEditSaving(true);
      const response = await fetch(
        `/api/product-reviews/${editingReview.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            rating: editRating,
            review_text: editText.trim(),
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        if (isAuthTokenError(response.status, data, Boolean(token))) {
          notifyAuthExpired(data.message);
        }
        throw new Error(data.message || "Could not update review.");
      }

      setEditingReview(null);
      showNotice("success", data.message || "Your review has been updated.");
      await loadReviews();
    } catch (error) {
      setEditError(error.message || "Could not update review.");
    } finally {
      setEditSaving(false);
    }
  };

  // Confirm Delete Review
  const handleConfirmDelete = async () => {
    if (!deletingReview || deleting) return;

    try {
      setDeleting(true);
      const response = await fetch(
        `/api/product-reviews/${deletingReview.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      const data = await response.json();
      if (!response.ok) {
        if (isAuthTokenError(response.status, data, Boolean(token))) {
          notifyAuthExpired(data.message);
        }
        throw new Error(data.message || "Could not delete review.");
      }

      setDeletingReview(null);
      showNotice("success", data.message || "Your review has been deleted.");
      await loadReviews();
    } catch (error) {
      setDeletingReview(null);
      showNotice("error", error.message || "Could not delete review.");
    } finally {
      setDeleting(false);
    }
  };

  const visibleReviews = showAllReviews
    ? reviews
    : reviews.slice(0, INITIAL_VISIBLE_REVIEWS);
  const hiddenCount = Math.max(0, reviews.length - INITIAL_VISIBLE_REVIEWS);

  const activeStarValue = hoverRating || rating;
  const activeEditStarValue = editHoverRating || editRating;

  return (
    <section className="mt-12 border-t border-white/10 pt-10">
      {/* Heading and Average Rating */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-[#c6a15b]">
            Customer Experiences
          </p>
          <h2 className="mt-2 font-display text-2xl text-[#f4efe6]">
            Perfume Reviews
          </h2>
        </div>

        <div className="rounded-xl border border-[#c6a15b]/30 bg-[#151512] px-4 py-3">
          <div className="flex items-center gap-2">
            <Star size={19} fill="#c6a15b" className="text-[#c6a15b]" />
            <span className="text-xl font-semibold text-[#f4efe6]">
              {averageRating.toFixed(1)}
            </span>
          </div>
          <p className="mt-1 text-[10px] text-[#8e8a82]">
            {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
          </p>
        </div>
      </div>

      {/* Rating Distribution */}
      {!loading && (
        <div className="mb-7 rounded-2xl border border-[#c6a15b]/25 bg-[#151512] p-5 sm:p-6">
          <h3 className="mb-5 text-sm font-semibold text-[#f4efe6]">
            Customer Rating Breakdown
          </h3>

          <div className="space-y-3.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = ratingDistribution[star] || 0;
              const percentage =
                reviewCount > 0 ? (count / reviewCount) * 100 : 0;

              return (
                <div
                  key={star}
                  className="grid grid-cols-[45px_minmax(0,1fr)_35px] items-center gap-3"
                >
                  <span className="flex items-center gap-1.5 text-sm text-[#f4efe6]">
                    {star}
                    <Star size={14} fill="#c6a15b" className="text-[#c6a15b]" />
                  </span>

                  <div className="h-2.5 overflow-hidden rounded-full bg-[#34332f]">
                    <div
                      className="h-full rounded-full bg-[#c6a15b] transition-all duration-700"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>

                  <span className="text-right text-sm font-medium text-[#f4efe6]">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-[11px] text-[#8e8a82]">
            Based on {reviewCount} customer{" "}
            {reviewCount === 1 ? "rating" : "ratings"}
          </p>
        </div>
      )}

      {/* Status Notification Banner */}
      {notice && (
        <div
          role="status"
          className={`mb-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs transition-all ${
            notice.type === "success"
              ? "border-[#c6a15b]/40 bg-[#c6a15b]/10 text-[#f4efe6]"
              : "border-red-500/40 bg-red-500/10 text-red-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notice.type === "success" ? (
              <CheckCircle2 size={15} className="shrink-0 text-[#c6a15b]" />
            ) : (
              <AlertCircle size={15} className="shrink-0 text-red-400" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="rounded-full p-1 text-[#8e8a82] hover:bg-white/10 hover:text-[#f4efe6] cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Compact Customer Review Cards */}
      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-[#8e8a82]">
          <Loader2 size={16} className="animate-spin text-[#c6a15b]" />
          <span>Loading reviews...</span>
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151512] p-6 text-center">
          <Star className="mx-auto mb-2 text-[#c6a15b]" size={24} />
          <p className="text-sm text-[#f4efe6]">No reviews yet.</p>
          <p className="mt-1 text-xs text-[#8e8a82]">
            Be the first to share your experience with this fragrance.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleReviews.map((review) => {
              const authorName = review.customer_name || "Customer";
              const initials = getInitials(authorName);
              const isExpanded = Boolean(expandedCardIds[review.id]);
              const isLongText = String(review.review_text || "").length > 150;
              const formattedDate = new Date(
                review.created_at
              ).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              });

              return (
                <article
                  key={review.id}
                  className="group/card relative flex flex-col rounded-[22px] border border-white/15 bg-[#171714] p-1.5 shadow-2xl transition-all duration-300 hover:border-[#c6a15b]/50 hover:shadow-[0_0_25px_rgba(198,161,91,0.12)] sm:p-2"
                >
                  <div className="flex h-full min-h-[210px] flex-col gap-2.5 rounded-[18px] border border-white/10 bg-[#121210] p-4 transition-colors duration-300 group-hover/card:border-white/20">
                    {/* Card Header: Avatar, Name, Location, Owner Actions */}
                    <div className="flex shrink-0 items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar className="h-9 w-9 shrink-0 border border-white/10">
                          <AvatarFallback className="bg-[#1b1a16] text-xs font-semibold text-[#c6a15b]">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="max-w-[130px] truncate text-xs font-semibold leading-tight text-[#f4efe6] sm:text-sm">
                              {authorName}
                            </h4>
                            {review.is_mine && (
                              <span className="rounded-full border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#c6a15b]">
                                You
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 max-w-[150px] truncate text-[11px] text-[#8e8a82]">
                            {review.customer_city || "Verified Customer"}
                          </p>
                        </div>
                      </div>

                      {review.is_mine && (
                        <div className="flex shrink-0 items-center gap-1 text-[#8e8a82]">
                          <button
                            type="button"
                            onClick={() => openEditModal(review)}
                            aria-label={`Edit review by ${authorName}`}
                            title="Edit review"
                            className="rounded-full p-1.5 transition hover:bg-white/10 hover:text-[#c6a15b] cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingReview(review)}
                            aria-label={`Delete review by ${authorName}`}
                            title="Delete review"
                            className="rounded-full p-1.5 transition hover:bg-white/10 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Stars & Fragrance Badge */}
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <div
                        role="img"
                        aria-label={`${review.rating} out of 5 stars`}
                        className="flex gap-0.5 text-[#c6a15b]"
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            size={12}
                            fill={star <= review.rating ? "currentColor" : "none"}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      {productName && (
                        <span
                          title={productName}
                          className="max-w-[165px] truncate rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/5 px-2.5 py-0.5 text-[10px] font-semibold text-[#c6a15b]"
                        >
                          {productName}
                        </span>
                      )}
                    </div>

                    {/* Comment Body & Optional Product Thumbnail */}
                    <div className="flex min-h-0 flex-1 items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p
                          className={`whitespace-pre-wrap break-words text-xs italic leading-5 text-[#c5c1b9] ${
                            isExpanded ? "" : "line-clamp-3"
                          }`}
                        >
                          &ldquo;{review.review_text}&rdquo;
                        </p>
                        {isLongText && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCardIds((prev) => ({
                                ...prev,
                                [review.id]: !prev[review.id],
                              }))
                            }
                            className="mt-1 text-[10px] font-medium text-[#c6a15b] hover:underline cursor-pointer"
                          >
                            {isExpanded ? "Show less" : "Read more"}
                          </button>
                        )}
                      </div>

                      {productImage && (
                        <button
                          type="button"
                          onClick={() => setPreviewOpen(true)}
                          aria-label={`View ${productName || "fragrance"} image`}
                          className="group/img flex shrink-0 flex-col items-center gap-1 rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6a15b]"
                        >
                          <img
                            src={productImage}
                            alt={productName || "Fragrance"}
                            loading="lazy"
                            className="h-11 w-11 rounded-lg border border-white/15 bg-[#171715] object-contain p-0.5 transition group-hover/img:border-[#c6a15b]/60"
                          />
                          <span className="inline-flex items-center gap-0.5 text-[9px] text-[#c6a15b]">
                            <ImageIcon size={9} />
                            View
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Footer: Date & Brand */}
                    <div className="mt-auto flex shrink-0 items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px] text-[#8e8a82]">
                      <span>
                        {formattedDate}
                        {review.is_edited ? " · Edited" : ""}
                      </span>
                      <span className="font-mono text-[9px] text-[#c6a15b]/80">
                        The Decant Bar
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Read More Reviews / Show Less Toggle */}
          {reviews.length > INITIAL_VISIBLE_REVIEWS && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllReviews((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-[#c6a15b]/40 bg-[#151512] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#c6a15b] transition hover:border-[#c6a15b] hover:bg-[#c6a15b]/10 cursor-pointer"
              >
                {showAllReviews ? (
                  <>
                    <ChevronUp size={14} />
                    <span>Show Less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    <span>Read More Reviews ({hiddenCount} more)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}

      {/* Write a New Review Form */}
      <div className="mt-8 rounded-2xl border border-[#c6a15b]/25 bg-[#151512] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg text-[#f4efe6]">
            Write a Review
          </h3>
          {isAuthenticated && (
            <span className="text-[11px] text-[#8e8a82]">
              Share your experience anytime
            </span>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl border border-white/10 bg-[#11110f] p-4 sm:flex-row sm:items-center">
            <p className="text-xs sm:text-sm text-[#c5c1b9]">
              Please log in to share your experience with this fragrance.
            </p>
            <Link
              to="/login"
              state={{ from: location }}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-4 py-2 text-xs font-semibold text-[#11110f] transition hover:bg-[#d8c08a]"
            >
              <LogIn size={13} />
              <span>Log in to Review</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="mb-2 block text-xs text-[#8e8a82]">
                Your Rating{" "}
                {rating > 0 ? (
                  <span className="text-[#c6a15b]">({rating} / 5)</span>
                ) : (
                  <span className="text-[#8e8a82]">(Select stars)</span>
                )}
              </label>
              <div
                className="flex gap-2"
                onMouseLeave={() => setHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    aria-label={`Rate ${star} out of 5`}
                    className="transition-transform hover:scale-110 cursor-pointer"
                  >
                    <Star
                      size={24}
                      fill={star <= activeStarValue ? "#c6a15b" : "none"}
                      className={
                        star <= activeStarValue
                          ? "text-[#c6a15b]"
                          : "text-white/30"
                      }
                    />
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="What do you think about this fragrance?"
              className="w-full resize-y rounded-xl border border-white/15 bg-[#11110f] p-3 text-sm text-[#f4efe6] placeholder:text-[#77736c] focus:border-[#c6a15b] focus:outline-none"
              required
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[10px] text-[#8e8a82]">
                {reviewText.length}/2000 characters
              </span>

              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-2 rounded-xl bg-[#c6a15b] px-5 py-2.5 text-xs font-semibold text-[#11110f] transition hover:bg-[#d8c08a] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>{submitting ? "Submitting..." : "Submit Review"}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Edit Review Modal */}
      {editingReview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget && !editSaving) {
              setEditingReview(null);
            }
          }}
        >
          <div className="relative w-full max-w-lg rounded-2xl border border-[#c6a15b]/40 bg-[#151512] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-xl text-[#f4efe6]">
                Edit Your Review
              </h3>
              <button
                type="button"
                onClick={() => !editSaving && setEditingReview(null)}
                aria-label="Close edit modal"
                className="rounded-full p-1.5 text-[#8e8a82] hover:bg-white/10 hover:text-[#f4efe6] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="mb-2 block text-xs text-[#8e8a82]">
                  Rating ({editRating} / 5)
                </label>
                <div
                  className="flex gap-2"
                  onMouseLeave={() => setEditHoverRating(0)}
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setEditRating(star)}
                      onMouseEnter={() => setEditHoverRating(star)}
                      aria-label={`Rate ${star} out of 5`}
                      className="transition-transform hover:scale-110 cursor-pointer"
                    >
                      <Star
                        size={24}
                        fill={star <= activeEditStarValue ? "#c6a15b" : "none"}
                        className={
                          star <= activeEditStarValue
                            ? "text-[#c6a15b]"
                            : "text-white/30"
                        }
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                maxLength={2000}
                rows={4}
                className="w-full resize-y rounded-xl border border-white/15 bg-[#11110f] p-3 text-sm text-[#f4efe6] placeholder:text-[#77736c] focus:border-[#c6a15b] focus:outline-none"
                required
              />

              {editError && (
                <p className="text-xs text-red-300" role="alert">
                  {editError}
                </p>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="text-[10px] text-[#8e8a82]">
                  {editText.length}/2000 characters
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={editSaving}
                    onClick={() => setEditingReview(null)}
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c5c1b9] hover:bg-white/5 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#c6a15b] px-5 py-2 text-xs font-semibold text-[#11110f] hover:bg-[#d8c08a] disabled:opacity-50 cursor-pointer"
                  >
                    {editSaving && <Loader2 size={13} className="animate-spin" />}
                    <span>{editSaving ? "Saving..." : "Save Changes"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingReview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) {
              setDeletingReview(null);
            }
          }}
        >
          <div className="relative w-full max-w-md rounded-2xl border border-[#c6a15b]/40 bg-[#151512] p-6 shadow-2xl">
            <h3 className="font-display text-xl text-[#f4efe6]">
              Delete Review?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#c5c1b9]">
              Are you sure you want to permanently delete this review? This
              action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeletingReview(null)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c5c1b9] hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/20 px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 disabled:opacity-50 cursor-pointer"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                <span>{deleting ? "Deleting..." : "Delete Review"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Image Preview Modal */}
      {previewOpen && productImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          <div className="relative w-full max-w-md rounded-2xl border border-white/20 bg-[#171715] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-4">
              <p className="text-sm font-medium text-[#f4efe6]">
                {productName || "Fragrance"}
              </p>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close image preview"
                className="rounded-full p-1.5 text-[#f4efe6] hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={productImage}
              alt={productName || "Fragrance"}
              className="max-h-[65vh] w-full rounded-xl bg-[#11110f] object-contain p-4"
            />
          </div>
        </div>
      )}
    </section>
  );
}
