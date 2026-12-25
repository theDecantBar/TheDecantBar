import { useState, useEffect, useCallback } from "react";
import {
  Search,
  Package,
  Truck,
  ChevronDown,
  ChevronUp,
  MapPin,
  Phone,
  Mail,
  Clock,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { formatVariantLabel } from "../../utils/variantUtils";
import {
  checkAdminPayment,
  fetchAdminOrders,
  updateAdminOrderStatus,
  initiateAdminOrderRefund,
  collectAdminCodPayment,
  retryAdminOrderEmailLog,
} from "../../services/adminApi";

const STATUS_OPTIONS = [
  "All",
  "Pending",
  "Awaiting payment",
  "Stock review",
  "Confirmed",
  "In Packaging",
  "Shipped",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

const COURIER_PRESETS = [
  "Delhivery",
  "Blue Dart",
  "DTDC",
  "Shree Maruti",
  "Shiprocket",
  "India Post",
  "Xpressbees",
  "Shadowfax",
  "Other",
];

export default function AdminOrders() {
  const { token } = useAuth();
  const [orders, setOrders] = useState([]);
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [checkingPayment, setCheckingPayment] = useState(null);
  const [paymentFeedback, setPaymentFeedback] = useState({});
  async function checkPayment(orderId) {
    setCheckingPayment(orderId);
    try {
      const result = await checkAdminPayment(token, orderId);
      setPaymentFeedback(prev => ({ ...prev, [orderId]: result.message }));
      await loadOrders();
    } catch (error) {
      setPaymentFeedback(prev => ({ ...prev, [orderId]: error.message }));
    } finally {
      setCheckingPayment(null);
    }
  }

  // Expandable item details per order
  const [expandedOrders, setExpandedOrders] = useState({});

  // Form states for status/courier modal or inline updater
  const [updatingId, setUpdatingId] = useState(null);
  const [updateFeedback, setUpdateFeedback] = useState({});
  const [updateErrors, setUpdateErrors] = useState({});

  const loadOrders = useCallback(async () => {
    try {
      setError("");
      const data = await fetchAdminOrders(token, {
        status: selectedStatus,
        search: searchQuery,
      });
      setOrders(data);
    } catch (err) {
      setError(err.message || "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, [token, selectedStatus, searchQuery]);

  useEffect(() => {
    let ignore = false;
    async function initLoad() {
      try {
        const data = await fetchAdminOrders(token, {
          status: selectedStatus,
          search: searchQuery,
        });
        if (!ignore) {
          setOrders(data);
          setError("");
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || "Failed to load orders");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    initLoad();

    return () => {
      ignore = true;
    };
  }, [token, selectedStatus, searchQuery]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setLoading(true);
    loadOrders();
  };


  const toggleExpand = (orderId) => {
    setExpandedOrders((prev) => ({
      ...prev,
      [orderId]: !prev[orderId],
    }));
  };

  const handleUpdateSubmit = async (
    orderId,
    newStatus,
    courierName,
    trackingNumber,
    cancellationReason
  ) => {
    if (updatingId === orderId) return;
    try {
      setUpdatingId(orderId);
      setUpdateErrors((prev) => ({ ...prev, [orderId]: "" }));
      const res = await updateAdminOrderStatus(token, orderId, {
        orderStatus: newStatus,
        courierName: courierName || null,
        trackingNumber: trackingNumber || null,
        cancellationReason: cancellationReason || null,
      });

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...res.order } : o))
      );

      setUpdateFeedback({ [orderId]: res.message || "Shipment details updated!" });
      setTimeout(() => setUpdateFeedback({}), 3500);
    } catch (err) {
      console.error("Shipment update error:", err);
      setUpdateErrors((prev) => ({
        ...prev,
        [orderId]: err?.message || "Unexpected error updating shipment details.",
      }));
    } finally {
      setUpdatingId(null);
    }
  };

  const [refundingId, setRefundingId] = useState(null);
  const [collectingCodId, setCollectingCodId] = useState(null);
  const [retryingLogId, setRetryingLogId] = useState(null);

  const handleInitiateRefund = async (order) => {
    if (
      !window.confirm(
        `Initiate a Cashfree refund for order #${order.order_number} (₹${order.total_amount})?`
      )
    ) {
      return;
    }
    try {
      setRefundingId(order.id);
      const res = await initiateAdminOrderRefund(token, order.id, {
        reason: order.cancellation_reason || "Admin initiated refund",
      });
      setPaymentFeedback((prev) => ({ ...prev, [order.id]: res.message }));
      await loadOrders();
    } catch (err) {
      setPaymentFeedback((prev) => ({ ...prev, [order.id]: err.message }));
    } finally {
      setRefundingId(null);
    }
  };

  const handleCollectCod = async (order) => {
    try {
      setCollectingCodId(order.id);
      const res = await collectAdminCodPayment(token, order.id);
      setPaymentFeedback((prev) => ({ ...prev, [order.id]: res.message }));
      await loadOrders();
    } catch (err) {
      setPaymentFeedback((prev) => ({ ...prev, [order.id]: err.message }));
    } finally {
      setCollectingCodId(null);
    }
  };

  const handleRetryEmailLog = async (orderId, logId) => {
    try {
      setRetryingLogId(logId);
      const res = await retryAdminOrderEmailLog(token, orderId, logId);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, email_logs: res.email_logs || o.email_logs } : o
        )
      );
    } catch {
      // Error surfaced via retry button state
    } finally {
      setRetryingLogId(null);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl">
      {/* Header */}
      <div>
        <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
          Dispatch & Fulfillment
        </p>
        <h1 className="font-display text-3xl sm:text-4xl text-[#f4efe6] mt-1">
          Orders Management
        </h1>
        <p className="text-xs text-[#8e8a82] mt-1">
          Monitor customer purchases, update packaging statuses, and assign courier AWB tracking.
        </p>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="space-y-4">
        {/* Status Pills */}
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setSelectedStatus(status)}
              className={`rounded-xl px-4 py-2 text-xs uppercase tracking-wider font-medium transition cursor-pointer border ${
                selectedStatus === status
                  ? "border-[#c6a15b] bg-[#c6a15b] text-[#11110f] font-semibold"
                  : "border-white/10 bg-[#171715] text-[#c5c1b9] hover:border-white/20"
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        {/* Search */}
        <form onSubmit={handleSearchSubmit} className="flex gap-2 max-w-xl">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8e8a82]"
            />
            <input
              type="search"
              aria-label="Search orders by order number, customer details, or payment reference"
              placeholder="Search order number, customer, or payment reference"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl bg-[#171715] border border-white/10 pl-11 pr-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] focus:border-[#c6a15b] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-2xl border border-[#c6a15b] bg-[#c6a15b] px-5 py-3 text-xs uppercase tracking-wider font-semibold text-[#11110f] hover:bg-[#d8c08a] transition cursor-pointer"
          >
            Search
          </button>
        </form>
      </div>

      {/* Orders List / Table */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#c6a15b] border-t-transparent mb-3" />
          <p className="text-xs uppercase tracking-wider text-[#8e8a82]">
            Loading customer orders...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#b8845a]/40 bg-[#1a1612] p-6 text-center text-sm text-[#eadbc8]">
          <p>{error}</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#171715] p-12 text-center text-[#8e8a82]">
          <Package size={36} strokeWidth={1.2} className="mx-auto text-[#c6a15b] mb-3" />
          <p className="text-sm text-[#f4efe6]">No orders found for this filter.</p>
          <p className="text-xs mt-1">Try switching tabs or resetting your search term.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const isExpanded = !!expandedOrders[order.id];
            const isCod = ["cod", "cash on delivery"].includes(order.payment_method?.trim().toLowerCase());
            const paymentStatus = isCod && order.payment_status === "Pending"
              ? "Pending collection (COD)"
              : order.payment_status || "Not recorded";
            return (
              <div
                key={order.id}
                className="rounded-2xl overflow-hidden border border-white/10 bg-[#171715] transition-all hover:border-white/20"
              >
                {/* Order Summary Bar */}
                <div className="p-5 lg:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-display text-xl text-[#f4efe6]">
                        #{order.order_number}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full ${
                          order.order_status === "Confirmed"
                            ? "bg-amber-400/10 text-amber-300 border border-amber-400/20"
                            : order.order_status === "In Packaging"
                            ? "bg-blue-400/10 text-blue-300 border border-blue-400/20"
                            : order.order_status === "Shipped"
                            ? "bg-purple-400/10 text-purple-300 border border-purple-400/20"
                            : order.order_status === "Delivered"
                            ? "bg-[#c6a15b]/10 text-[#d8c08a] border border-[#c6a15b]/30"
                            : "bg-[#1a1612] text-[#d49a6a] border border-[#b8845a]/40"
                        }`}
                      >
                        {order.order_status}
                      </span>
                      <span className="text-xs uppercase tracking-wider text-[#8e8a82]">
                        {isCod ? "Cash on Delivery" : (order.payment_method || "Method not recorded")}
                      </span>
                    </div>

                    <p className="text-xs text-[#8e8a82]">
                      Ordered on{" "}
                      {new Date(order.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>

                  {/* Customer Quick Info & Total */}
                  <div className="flex flex-wrap items-center gap-6 text-xs">
                    <div>
                      <p className="text-[#8e8a82]">Customer</p>
                      <p className="font-semibold text-[#f4efe6]">{order.customer_name}</p>
                    </div>

                    <div>
                      <p className="text-[#8e8a82]">Total Amount</p>
                      <p className="font-display text-xl text-[#c6a15b]">
                        ₹{order.total_amount}
                      </p>
                    </div>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(order.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs uppercase tracking-wider text-[#f4efe6] hover:bg-white/10 transition cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          Hide Details <ChevronUp size={14} />
                        </>
                      ) : (
                        <>
                          View details <ChevronDown size={14} />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <dl className="grid gap-3 border-t border-white/5 px-5 py-4 text-xs sm:grid-cols-3 lg:px-6">
                  <div>
                    <dt className="text-[#8e8a82]">Payment status</dt>
                    <dd className="mt-1 font-semibold text-[#f4efe6]">{paymentStatus}</dd>
                    {!isCod && <dd className="mt-1 text-[#c6a15b]">{order.payment_mode === "test" ? "Test payment" : order.payment_mode === "live" ? "Live payment" : "Payment environment not verified"}</dd>}
                  </div>
                  {isCod ? (
                    <div className="sm:col-span-2">
                      <dt className="text-[#8e8a82]">Payment reference</dt>
                      <dd className="mt-1 text-[#c5c1b9]">Not applicable for cash on delivery</dd>
                    </div>
                  ) : order.cashfree_order_id ? (
                    <>
                      <div>
                        <dt className="text-[#8e8a82]">Cashfree order ID</dt>
                        <dd className="mt-1 select-all break-all font-mono text-[#f4efe6]">{order.cashfree_order_id}</dd>
                      </div>
                      <div>
                        <dt className="text-[#8e8a82]">Cashfree payment ID</dt>
                        <dd className="mt-1 select-all break-all font-mono text-[#f4efe6]">{order.cashfree_payment_id || "Not recorded"}</dd>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <dt className="text-[#8e8a82]">Razorpay order ID (Historical)</dt>
                        <dd className="mt-1 select-all break-all font-mono text-[#f4efe6]">{order.razorpay_order_id || "Not recorded"}</dd>
                      </div>
                      <div>
                        <dt className="text-[#8e8a82]">Razorpay payment ID (Historical)</dt>
                        <dd className="mt-1 select-all break-all font-mono text-[#f4efe6]">{order.razorpay_payment_id || "Not recorded"}</dd>
                      </div>
                    </>
                  )}
                </dl>

                {order.cashfree_order_id && <div className="px-5 pb-4 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <button type="button" onClick={() => checkPayment(order.id)} disabled={checkingPayment !== null}
                      className="text-[#c6a15b] underline disabled:opacity-50 cursor-pointer">
                      {checkingPayment === order.id ? "Checking payment..." : "Check with Cashfree"}
                    </button>
                    {["Paid", "Partially refunded"].includes(order.payment_status) &&
                      order.refund_status !== "Refunded" && (
                        <button
                          type="button"
                          onClick={() => handleInitiateRefund(order)}
                          disabled={refundingId === order.id}
                          className="text-amber-300 underline disabled:opacity-50 cursor-pointer"
                        >
                          {refundingId === order.id ? "Initiating Refund..." : "Initiate Cashfree Refund"}
                        </button>
                      )}
                  </div>
                  {order.refund_status && order.refund_status !== "None" && (
                    <p className="mt-2 text-[#c6a15b]">
                      Refund status: <strong>{order.refund_status}</strong>
                      {Number(order.refunded_amount) > 0 && ` (₹${Number(order.refunded_amount).toFixed(2)})`}
                    </p>
                  )}
                  {order.paid_at && (
                    <p className="mt-1 text-[#8e8a82]">
                      Paid at: {new Date(order.paid_at).toLocaleString("en-IN")}
                    </p>
                  )}
                  {order.payment_check_error && <p role="status" className="mt-2 text-amber-300">{order.payment_check_error}</p>}
                  {paymentFeedback[order.id] && <p role="status" className="mt-2 text-[#d8c08a]">{paymentFeedback[order.id]}</p>}
                </div>}
                {isCod && order.payment_status !== "Paid" && (
                  <div className="px-5 pb-4 text-xs">
                    <button
                      type="button"
                      onClick={() => handleCollectCod(order)}
                      disabled={collectingCodId === order.id}
                      className="text-[#c6a15b] underline disabled:opacity-50 cursor-pointer"
                    >
                      {collectingCodId === order.id ? "Recording..." : "Mark COD Payment Collected (Paid)"}
                    </button>
                    {paymentFeedback[order.id] && <p role="status" className="mt-2 text-[#d8c08a]">{paymentFeedback[order.id]}</p>}
                  </div>
                )}
                {/* Expanded Details: Items & Fulfillment Action */}
                {isExpanded && (
                  <div className="p-6 bg-[#141412] border-t border-white/5 space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* Customer Address Details */}
                      <div className="rounded-xl border border-white/5 bg-[#171715] p-4 text-xs space-y-2">
                        <p className="uppercase tracking-wider text-[11px] font-semibold text-[#c6a15b] flex items-center gap-1.5">
                          <MapPin size={14} /> Shipping Destination
                        </p>
                        <p className="text-[#f4efe6] font-medium">{order.customer_name}</p>
                        <p className="text-[#c5c1b9] leading-relaxed">
                          {order.shipping_address}
                        </p>
                        <p className="text-[#c5c1b9]">
                          {order.city}, {order.state} - {order.pincode}
                        </p>
                        <div className="pt-2 border-t border-white/5 space-y-1 text-[#8e8a82]">
                          <p className="flex items-center gap-2 text-[#f4efe6]">
                            <Phone size={12} className="text-[#c6a15b]" /> {order.customer_phone}
                          </p>
                          <p className="flex items-center gap-2 text-[#f4efe6]">
                            <Mail size={12} className="text-[#c6a15b]" /> {order.customer_email}
                          </p>
                        </div>
                        {order.order_notes && (
                          <div className="pt-2 text-[11px] text-amber-300/80 italic">
                            Notes: "{order.order_notes}"
                          </div>
                        )}
                      </div>

                      {/* Items Ordered List */}
                      <div className="lg:col-span-2 rounded-xl border border-white/5 bg-[#171715] p-4 text-xs space-y-3">
                        <p className="uppercase tracking-wider text-[11px] font-semibold text-[#c6a15b] flex items-center gap-1.5">
                          <Package size={14} /> Decants In Package ({order.items?.length || 0})
                        </p>

                        <div className="divide-y divide-white/5 max-h-56 overflow-y-auto pr-2">
                          {order.items?.map((item, idx) => (
                            <div key={idx} className="py-2.5 flex items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                {item.image_url ? (
                                  <img
                                    src={item.image_url}
                                    alt={item.name}
                                    className="h-10 w-10 rounded-lg object-contain bg-[#11110f] p-1 border border-white/10"
                                  />
                                ) : (
                                  <div className="h-10 w-10 rounded-lg bg-[#11110f] border border-white/10 flex items-center justify-center text-[10px] text-[#8e8a82]">
                                    {item.size_ml}ml
                                  </div>
                                )}
                                <div>
                                  <p className="font-semibold text-[#f4efe6]">{item.name}</p>
                                  <p className="text-[11px] text-[#c6a15b]">
                                    {item.item_type === "discovery_set" || item.variant_type === "discovery_set"
                                      ? `Discovery Set (${item.selected_products?.length || item.size_ml} perfumes)`
                                      : formatVariantLabel(item.size_ml, item.variant_type)}
                                  </p>
                                  {(item.item_type === "discovery_set" || item.variant_type === "discovery_set") &&
                                    Array.isArray(item.selected_products) &&
                                    item.selected_products.length > 0 && (
                                      <p className="text-[10px] text-[#a39e93] mt-0.5 max-w-md">
                                        {item.selected_products.map((p) => p.name).join(", ")}
                                      </p>
                                    )}
                                </div>
                              </div>

                              <div className="text-right">
                                <p className="text-[#f4efe6] font-medium">
                                  {item.quantity} × ₹{item.price}
                                </p>
                                <p className="text-[11px] text-[#8e8a82]">
                                  = ₹{item.quantity * item.price}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="pt-3 border-t border-white/10 flex justify-between text-xs font-semibold text-[#f4efe6]">
                          <span>Subtotal + Delivery Fee ({Number(order.shipping_fee) === 0 ? "FREE" : `₹${order.shipping_fee}`})</span>
                          <span className="text-[#c6a15b] font-display text-base">
                            Total: ₹{order.total_amount}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Order Fulfillment Control Card */}
                    {["Awaiting payment", "Stock review"].includes(order.order_status) ? (
                      <p className="text-sm text-amber-300">
                        {order.order_status === "Stock review"
                          ? "Payment received, but stock could not be allocated. Contact the customer and resolve stock or refund in Cashfree before dispatch."
                          : "Waiting for payment confirmation before dispatch."}
                      </p>
                    ) : <OrderFulfillmentForm
                      order={order}
                      isUpdating={updatingId === order.id}
                      feedback={updateFeedback[order.id]}
                      errorMessage={updateErrors[order.id]}
                      onSave={handleUpdateSubmit}
                    />}

                    {/* Order Activity Timeline & Email Delivery Logs */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Order Timeline */}
                      <div className="rounded-xl border border-white/5 bg-[#171715] p-4 text-xs space-y-3">
                        <p className="uppercase tracking-wider text-[11px] font-semibold text-[#c6a15b] flex items-center gap-1.5">
                          <Clock size={14} /> Order Activity Timeline
                        </p>
                        {order.tracking_url && (
                          <a
                            href={order.tracking_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[11px] text-[#c6a15b] hover:underline"
                          >
                            <ExternalLink size={12} /> Track with {order.courier_name} ({order.tracking_number})
                          </a>
                        )}
                        {Array.isArray(order.timeline) && order.timeline.length > 0 ? (
                          <ol className="space-y-2.5 border-l border-[#c6a15b]/30 pl-3 ml-1">
                            {order.timeline.map((ev) => (
                              <li key={ev.id} className="relative">
                                <span className="absolute -left-[17px] top-1.5 h-2 w-2 rounded-full bg-[#c6a15b]" />
                                <p className="font-semibold text-[#f4efe6]">{ev.title}</p>
                                {ev.description && (
                                  <p className="text-[11px] text-[#c5c1b9]">{ev.description}</p>
                                )}
                                <p className="text-[10px] text-[#8e8a82] mt-0.5">
                                  {new Date(ev.created_at).toLocaleString("en-IN")} · {ev.actor_type}
                                </p>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="text-[#8e8a82] text-[11px]">No timeline events recorded yet.</p>
                        )}
                      </div>

                      {/* Email Delivery Logs */}
                      <div className="rounded-xl border border-white/5 bg-[#171715] p-4 text-xs space-y-3">
                        <p className="uppercase tracking-wider text-[11px] font-semibold text-[#c6a15b] flex items-center gap-1.5">
                          <Mail size={14} /> Email Notification Logs
                        </p>
                        {Array.isArray(order.email_logs) && order.email_logs.length > 0 ? (
                          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                            {order.email_logs.map((log) => (
                              <div
                                key={log.id}
                                className="rounded-lg border border-white/10 bg-[#11110f] p-2.5 flex items-start justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-[#f4efe6] truncate">{log.subject}</p>
                                  <p className="text-[10px] text-[#8e8a82] truncate">
                                    To: {log.recipient} · {new Date(log.updated_at).toLocaleString("en-IN")}
                                  </p>
                                  {log.error_message && (
                                    <p className="text-[10px] text-red-300 mt-0.5">{log.error_message}</p>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[9px] uppercase font-semibold ${
                                      log.status === "sent"
                                        ? "bg-emerald-400/10 text-emerald-300 border border-emerald-400/20"
                                        : "bg-red-400/10 text-red-300 border border-red-400/20"
                                    }`}
                                  >
                                    {log.status}
                                  </span>
                                  {log.status !== "sent" && (
                                    <button
                                      type="button"
                                      onClick={() => handleRetryEmailLog(order.id, log.id)}
                                      disabled={retryingLogId === log.id}
                                      className="inline-flex items-center gap-1 text-[10px] text-[#c6a15b] hover:underline cursor-pointer"
                                    >
                                      <RefreshCw size={10} className={retryingLogId === log.id ? "animate-spin" : ""} />
                                      Retry
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[#8e8a82] text-[11px]">No email logs recorded yet.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Sub-component for editing order status, courier, AWB, and cancellation reason
function OrderFulfillmentForm({ order, isUpdating, feedback, errorMessage, onSave }) {
  const orderSyncKey = `${order.id}|${order.order_status || "Confirmed"}|${order.courier_name || ""}|${order.tracking_number || ""}|${order.cancellation_reason || ""}`;
  const [prevOrderSyncKey, setPrevOrderSyncKey] = useState(orderSyncKey);
  const [status, setStatus] = useState(order.order_status || "Confirmed");
  const [courier, setCourier] = useState(order.courier_name || "");
  const [tracking, setTracking] = useState(order.tracking_number || "");
  const [reason, setReason] = useState(order.cancellation_reason || "");

  if (prevOrderSyncKey !== orderSyncKey) {
    setPrevOrderSyncKey(orderSyncKey);
    setStatus(order.order_status || "Confirmed");
    setCourier(order.courier_name || "");
    setTracking(order.tracking_number || "");
    setReason(order.cancellation_reason || "");
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(order.id, status, courier, tracking, status === "Cancelled" ? reason : null);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[#c6a15b]/30 bg-[#171715] p-5 text-xs space-y-4"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="uppercase tracking-wider font-semibold text-[#f4efe6] flex items-center gap-2">
            <Truck size={16} className="text-[#c6a15b]" /> Fulfillment & Tracking Status
          </p>
          <p className="text-[10px] text-[#8e8a82] mt-0.5">
            Manual administrative update; parcels are tracked via the courier&apos;s official tracking portal.
          </p>
        </div>
        {feedback && (
          <span className="text-[#d8c08a] font-semibold animate-pulse">
            {feedback}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Status Selector */}
        <div>
          <label className="block text-[11px] uppercase tracking-wider text-[#8e8a82] mb-1 font-medium">
            Shipment Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          >
            <option value="Pending">Pending</option>
            <option value="Confirmed">Confirmed</option>
            <option value="In Packaging">In Packaging</option>
            <option value="Shipped">Shipped</option>
            <option value="Out for Delivery">Out for Delivery</option>
            <option value="Delivered">Delivered</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        {/* Courier Name */}
        <div>
          <label className="block text-[11px] uppercase tracking-wider text-[#8e8a82] mb-1 font-medium">
            Courier Partner
          </label>
          <input
            type="text"
            list={`couriers-${order.id}`}
            value={courier}
            onChange={(e) => setCourier(e.target.value)}
            placeholder="e.g. Delhivery / Blue Dart"
            className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          />
          <datalist id={`couriers-${order.id}`}>
            {COURIER_PRESETS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        {/* Tracking AWB */}
        <div>
          <label className="block text-[11px] uppercase tracking-wider text-[#8e8a82] mb-1 font-medium">
            AWB Tracking Number
          </label>
          <input
            type="text"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            placeholder="e.g. 1423859201"
            className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          />
        </div>
      </div>

      {status === "Cancelled" && (
        <div>
          <label className="block text-[11px] uppercase tracking-wider text-[#8e8a82] mb-1 font-medium">
            Cancellation Reason (Shown in Customer Email)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Customer requested cancellation / Item out of stock"
            className="w-full rounded-xl bg-[#11110f] border border-white/15 px-3 py-2.5 text-xs text-[#f4efe6] focus:border-[#c6a15b] focus:outline-none"
          />
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {errorMessage}
        </div>
      )}

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isUpdating}
          className="rounded-xl border border-[#c6a15b] bg-[#c6a15b] px-6 py-2.5 text-xs uppercase tracking-wider font-semibold text-[#11110f] hover:bg-[#d8c08a] transition disabled:opacity-50 cursor-pointer shadow-md"
        >
          {isUpdating ? "Saving Changes..." : "Update Shipment Details"}
        </button>
      </div>
    </form>
  );
}
