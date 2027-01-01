import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ShieldCheck,
  Truck,
  CreditCard,
  CheckCircle2,
  ArrowRight,
  ShoppingBag,
  ArrowLeft,
  Droplets,
  Check,
  Lock,
  AlertCircle,
  Loader2,
  MapPin,
  Tag,
  X,
} from "lucide-react";
import Container from "../components/ui/Container";
import AddressAutocompleteField from "../components/checkout/AddressAutocompleteField";
import {
  INDIAN_STATES,
  getCitiesForState,
  normalizeIndianStateName,
} from "../data/indianLocations";
import { lookupIndianPincode } from "../services/pincodeLookup";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useOffers } from "../context/OffersContext";
import { formatVariantLabel } from "../utils/variantUtils";
import {
  createCashfreeOrderApi,
  verifyPaymentAndPlaceOrder,
  retrySavedPayment,
  validatePromoCodeApi,
} from "../services/authApi";
import {
  calculateShippingFee,
  calculateDiscount,
} from "../utils/shipping";

import { openCashfreeCheckout, onlinePaymentsEnabled } from "../services/cashfreeCheckout";

export default function Checkout() {
  const { cartItems, cartCount, cartSubtotal, clearCart } = useCart();
  const { token, isAuthenticated } = useAuth();
  const { offers } = useOffers();

  // Initial checkout form values start completely empty, even when customer is logged in
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    paymentMethod: "online",
    orderNotes: "",
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [savedReference, setSavedReference] = useState("");
  const [completedOrder, setCompletedOrder] = useState(null);
  const [pendingCashfreeOrder, setPendingCashfreeOrder] = useState(null);
  const [pendingOrderPayloadKey, setPendingOrderPayloadKey] = useState(null);
  const [paymentVerificationPending, setPaymentVerificationPending] = useState(false);
  const [paymentState, setPaymentState] = useState("ready");
  const [pinLookupStatus, setPinLookupStatus] = useState(null); // null | "loading" | "success" | "error"
  const [pinLocalities, setPinLocalities] = useState([]);
  const lastLookedUpPinRef = useRef("");
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState("");

  const fullNameRef = useRef(null);
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const addressRef = useRef(null);
  const cityRef = useRef(null);
  const stateRef = useRef(null);
  const pincodeRef = useRef(null);
  const orderNotesRef = useRef(null);

  const fieldRefs = {
    fullName: fullNameRef,
    phone: phoneRef,
    email: emailRef,
    address: addressRef,
    city: cityRef,
    state: stateRef,
    pincode: pincodeRef,
    orderNotes: orderNotesRef,
  };

  const FIELD_ORDER = [
    "fullName",
    "phone",
    "email",
    "address",
    "city",
    "state",
    "pincode",
  ];

  const validateField = (name, value) => {
    const val = String(value || "").trim();
    switch (name) {
      case "fullName": {
        if (!val) return "Please enter your full name.";
        if (val.length < 2) return "Full name must be at least 2 characters.";
        if (!/^[A-Za-z\s.'-]+$/.test(val)) {
          return "Full name can only contain letters, spaces, dots, and hyphens.";
        }
        return "";
      }
      case "phone": {
        let cleanDigits = val.replace(/^(\+91|91|0)/, "").replace(/\D/g, "");
        if (!cleanDigits) return "Please enter your 10-digit mobile number.";
        if (!/^[6-9]\d{9}$/.test(cleanDigits)) {
          return "Please enter a valid 10-digit Indian mobile number.";
        }
        return "";
      }
      case "email": {
        if (!val) return "Please enter your email address.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
          return "Please enter a valid email address.";
        }
        return "";
      }
      case "address": {
        if (!val) return "Please enter your delivery address.";
        if (val.length < 5) return "Please enter a complete delivery address (minimum 5 characters).";
        return "";
      }
      case "city": {
        if (!val) return "Please enter your city.";
        return "";
      }
      case "state": {
        if (!val) return "Please select your state.";
        if (!normalizeIndianStateName(val)) {
          return "Please select a valid Indian state or union territory.";
        }
        return "";
      }
      case "pincode": {
        const cleanPin = val.replace(/\D/g, "");
        if (!cleanPin) return "Please enter your 6-digit PIN code.";
        if (!/^[1-9]\d{5}$/.test(cleanPin)) {
          return "Please enter a valid 6-digit Indian PIN code.";
        }
        return "";
      }
      case "orderNotes": {
        if (val.length > 300) {
          return "Order notes must be 300 characters or fewer.";
        }
        return "";
      }
      default:
        return "";
    }
  };

  const validateAll = (data) => {
    const newErrors = {};
    FIELD_ORDER.forEach((field) => {
      const err = validateField(field, data[field]);
      if (err) newErrors[field] = err;
    });
    if (data.orderNotes) {
      const noteErr = validateField("orderNotes", data.orderNotes);
      if (noteErr) newErrors.orderNotes = noteErr;
    }
    return newErrors;
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const error = validateField(name, value);
    setErrors((prev) => ({ ...prev, [name]: error }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (name === "phone") {
      let cleanDigits = value.replace(/\D/g, "");
      if (cleanDigits.length > 10 && (cleanDigits.startsWith("91") || cleanDigits.startsWith("0"))) {
        cleanDigits = cleanDigits.replace(/^(91|0)/, "");
      }
      nextValue = cleanDigits.slice(0, 10);
    } else if (name === "pincode") {
      nextValue = value.replace(/\D/g, "").slice(0, 6);
    } else if (name === "orderNotes") {
      nextValue = value.slice(0, 300);
    }

    setFormData((prev) => ({ ...prev, [name]: nextValue }));

    // Invalidate stale pending order so it will not be reused if checkout details change
    if (pendingCashfreeOrder) {
      setPendingCashfreeOrder(null);
      setPendingOrderPayloadKey(null);
      setSavedReference("");
    }

    if (touched[name]) {
      const err = validateField(name, nextValue);
      setErrors((prev) => ({ ...prev, [name]: err }));
    }

    if (errorMessage) setErrorMessage("");
  };

  const normalizedSelectedState = normalizeIndianStateName(formData.state);
  const availableCities = useMemo(
    () => getCitiesForState(normalizedSelectedState),
    [normalizedSelectedState]
  );

  const invalidatePendingOrder = useCallback(() => {
    if (pendingCashfreeOrder) {
      setPendingCashfreeOrder(null);
      setPendingOrderPayloadKey(null);
      setSavedReference("");
    }
  }, [pendingCashfreeOrder]);

  const handleStateSelect = (selectedState) => {
    const prevNormalized = normalizeIndianStateName(formData.state);
    const nextNormalized = normalizeIndianStateName(selectedState) || selectedState;
    setFormData((prev) => ({
      ...prev,
      state: nextNormalized,
      city: prevNormalized !== nextNormalized ? "" : prev.city,
    }));
    setErrors((prev) => ({
      ...prev,
      state: "",
      ...(prevNormalized !== nextNormalized ? { city: "" } : {}),
    }));
    setTouched((prev) => ({ ...prev, state: true }));
    if (prevNormalized !== nextNormalized) {
      setPinLocalities([]);
    }
    invalidatePendingOrder();
  };

  const handleStateTextChange = (rawText) => {
    const prevNormalized = normalizeIndianStateName(formData.state);
    const nextNormalized = normalizeIndianStateName(rawText);
    setFormData((prev) => ({
      ...prev,
      state: rawText,
      city: prevNormalized && prevNormalized !== nextNormalized ? "" : prev.city,
    }));
    if (touched.state) {
      setErrors((prev) => ({ ...prev, state: validateField("state", rawText) }));
    }
    invalidatePendingOrder();
  };

  const handleCitySelect = (selectedCity) => {
    setFormData((prev) => ({ ...prev, city: selectedCity }));
    setErrors((prev) => ({ ...prev, city: "" }));
    setTouched((prev) => ({ ...prev, city: true }));
    invalidatePendingOrder();
  };

  const handleCityTextChange = (rawText) => {
    setFormData((prev) => ({ ...prev, city: rawText }));
    if (touched.city) {
      setErrors((prev) => ({ ...prev, city: validateField("city", rawText) }));
    }
    invalidatePendingOrder();
  };

  // Automatic debounced Indian PIN code lookup when 6 valid digits are entered
  useEffect(() => {
    const cleanPin = String(formData.pincode || "").replace(/\D/g, "");
    if (cleanPin.length < 6) {
      lastLookedUpPinRef.current = "";
      const resetTimer = setTimeout(() => {
        setPinLookupStatus(null);
        setPinLocalities([]);
      }, 0);
      return () => clearTimeout(resetTimer);
    }

    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      const errTimer = setTimeout(() => {
        setPinLookupStatus("error");
        setPinLocalities([]);
      }, 0);
      return () => clearTimeout(errTimer);
    }

    if (lastLookedUpPinRef.current === cleanPin) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPinLookupStatus("loading");
      try {
        const result = await lookupIndianPincode(cleanPin, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        lastLookedUpPinRef.current = cleanPin;
        setFormData((prev) => ({
          ...prev,
          state: result.state || prev.state,
          city: result.city || prev.city,
        }));
        setErrors((prev) => ({
          ...prev,
          ...(result.state ? { state: "" } : {}),
          ...(result.city ? { city: "" } : {}),
        }));
        setPinLocalities(result.localities || []);
        setPinLookupStatus("success");
        invalidatePendingOrder();
      } catch (err) {
        if (controller.signal.aborted || err.name === "AbortError") return;
        lastLookedUpPinRef.current = cleanPin;
        setPinLocalities([]);
        setPinLookupStatus("error");
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [formData.pincode, invalidatePendingOrder]);

  const freeShippingThreshold = Number(offers?.freeShippingThreshold ?? 499);
  const discountActive = Boolean(offers?.discountActive);
  const discountPercent = Number(offers?.discountPercent ?? 0);
  const discountThreshold = Number(offers?.discountMinSubtotal ?? 999);

  const shippingFee = cartItems.length > 0 ? calculateShippingFee(cartSubtotal, offers) : 0;
  const baseAutoDiscount = cartItems.length > 0 ? calculateDiscount(cartSubtotal, offers) : 0;
  const discountAmount = appliedPromo ? Number(appliedPromo.autoDiscount ?? 0) : baseAutoDiscount;
  const promoDiscountAmount = appliedPromo ? Number(appliedPromo.promoDiscount ?? 0) : 0;
  const totalDiscountAmount = discountAmount + promoDiscountAmount;
  const finalTotal =
    cartItems.length > 0
      ? Math.max(0, cartSubtotal - totalDiscountAmount + shippingFee)
      : 0;
  const isFreeShipping = cartSubtotal >= freeShippingThreshold;
  const amountForFreeShipping = Math.max(0, freeShippingThreshold - cartSubtotal);
  const amountForDiscount = Math.max(0, discountThreshold - cartSubtotal);

  const handleApplyPromo = async () => {
    const cleanCode = promoInput.trim().toUpperCase();
    if (!cleanCode) {
      setPromoError("Please enter a promo code.");
      return;
    }
    setPromoLoading(true);
    setPromoError("");
    try {
      const res = await validatePromoCodeApi(
        {
          code: cleanCode,
          subtotal: cartSubtotal,
          email: formData.email.trim().toLowerCase(),
        },
        token
      );
      if (res?.promo) {
        setAppliedPromo(res.promo);
        setPromoInput(res.promo.code);
        invalidatePendingOrder();
      }
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err.message || "Invalid or expired promo code.");
    } finally {
      setPromoLoading(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError("");
    invalidatePendingOrder();
  };

  useEffect(() => {
    if (!appliedPromo?.code || cartSubtotal <= 0) return;
    let active = true;
    validatePromoCodeApi(
      {
        code: appliedPromo.code,
        subtotal: cartSubtotal,
        email: formData.email.trim().toLowerCase(),
      },
      token
    )
      .then((res) => {
        if (active && res?.promo) {
          setAppliedPromo(res.promo);
        }
      })
      .catch((err) => {
        if (active) {
          setAppliedPromo(null);
          setPromoError(err.message || "Promo code no longer applies to this subtotal.");
        }
      });
    return () => {
      active = false;
    };
    // Re-evaluate only when subtotal changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartSubtotal]);

  const buildAndShowCompletedOrder = useCallback(
    (verifiedOrder, fallbackCustomer = null) => {
      const cust = fallbackCustomer || {
        fullName: verifiedOrder.customerName || "",
        email: verifiedOrder.customerEmail || "",
        phone: verifiedOrder.customerPhone || "",
        address: verifiedOrder.shippingAddress || "",
        city: verifiedOrder.city || "",
        state: verifiedOrder.state || "",
        pincode: verifiedOrder.pincode || "",
      };

      const orderSummary = {
        orderNumber: verifiedOrder.orderNumber || "CONFIRMED",
        items: verifiedOrder.items || [...cartItems],
        total: verifiedOrder.total ? Number(verifiedOrder.total) : finalTotal,
        subtotal: verifiedOrder.subtotal ? Number(verifiedOrder.subtotal) : cartSubtotal,
        discountAmount:
          verifiedOrder.discountAmount !== undefined
            ? Number(verifiedOrder.discountAmount)
            : totalDiscountAmount,
        promoCode: verifiedOrder.promoCode || appliedPromo?.code || null,
        promoDiscountAmount:
          verifiedOrder.promoDiscountAmount !== undefined
            ? Number(verifiedOrder.promoDiscountAmount)
            : promoDiscountAmount,
        shippingFee:
          verifiedOrder.shippingFee !== undefined
            ? Number(verifiedOrder.shippingFee)
            : shippingFee,
        customer: {
          ...cust,
          paymentMethod: verifiedOrder.paymentMethod || "Online (Cashfree)",
          paymentStatus: verifiedOrder.paymentStatus || "Paid",
        },
        paymentId: verifiedOrder.cashfreePaymentId || verifiedOrder.cashfreeOrderId || "",
        date: new Date().toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      };

      setCompletedOrder(orderSummary);
      setPendingCashfreeOrder(null);
      setPendingOrderPayloadKey(null);
      setSavedReference("");
      setPaymentVerificationPending(false);
      setPaymentState("succeeded");
      sessionStorage.removeItem("tdb_pending_cf_order");
      clearCart();
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [
      appliedPromo?.code,
      cartItems,
      cartSubtotal,
      clearCart,
      finalTotal,
      promoDiscountAmount,
      shippingFee,
      totalDiscountAmount,
    ]
  );

  const verifyCashfreeOrderOnBackend = useCallback(
    async (cfOrderId, fallbackCustomer = null, fallbackOrderNumber = "") => {
      setIsSubmitting(true);
      setPaymentState("processing");
      setErrorMessage("");
      try {
        const res = await verifyPaymentAndPlaceOrder({ orderId: cfOrderId }, token);
        if (res?.order) {
          buildAndShowCompletedOrder(res.order, fallbackCustomer);
          return;
        }
        if (res?.status === "PENDING") {
          setPaymentState("pending");
          setPaymentVerificationPending(true);
          setErrorMessage(
            res.message ||
            `Your payment for ${fallbackOrderNumber || cfOrderId} is still processing. Please check My orders shortly.`
          );
          return;
        }
      } catch (verificationErr) {
        console.error("Payment confirmation error:", verificationErr);
        const statusFlag = verificationErr?.data?.status;
        if (statusFlag === "CANCELLED") {
          setPaymentState("cancelled");
          setErrorMessage(
            verificationErr.message ||
            `Payment was cancelled. Your order ${fallbackOrderNumber || ""} is saved and you can retry below.`
          );
        } else if (statusFlag === "FAILED" || statusFlag === "EXPIRED") {
          setPaymentState("failed");
          if (statusFlag === "EXPIRED") {
            setPendingCashfreeOrder(null);
          }
          setErrorMessage(
            verificationErr.message ||
            `Payment failed. Your order ${fallbackOrderNumber || ""} is saved and you can retry below.`
          );
        } else {
          setPaymentState("verification_error");
          setPaymentVerificationPending(true);
          setErrorMessage(
            `Payment was initiated, but confirmation could not be completed. Please check My orders for ${fallbackOrderNumber || cfOrderId
            } before attempting another payment.`
          );
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [buildAndShowCompletedOrder, token]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (paymentVerificationPending) {
      setErrorMessage(
        "Payment verification is currently pending. Please check My orders or wait for confirmation before attempting another payment."
      );
      return;
    }

    if (!onlinePaymentsEnabled) {
      setErrorMessage("Online payments are temporarily unavailable. Please try again later.");
      return;
    }

    if (cartItems.length === 0) {
      setErrorMessage("Your cart is empty. Please add fragrances before checking out.");
      return;
    }

    if (cartItems.some((item) => item.isSoldOut)) {
      setErrorMessage("Some items in your cart are currently sold out. Please return to your shopping bag and remove them.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (!isAuthenticated || !token) {
      setErrorMessage("Please log in to place your order.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const validationErrors = validateAll(formData);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const allTouched = FIELD_ORDER.reduce((acc, f) => ({ ...acc, [f]: true }), {});
      setTouched(allTouched);
      setErrorMessage("Please fill in all required fields correctly before placing your order.");

      const firstInvalidField = FIELD_ORDER.find((f) => validationErrors[f]);
      if (firstInvalidField && fieldRefs[firstInvalidField]?.current) {
        fieldRefs[firstInvalidField].current.focus();
        fieldRefs[firstInvalidField].current.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    const itemPayload = cartItems.map((item) =>
      item.itemType === "discovery_set"
        ? {
          itemType: "discovery_set",
          discoverySetId: item.discoverySetId,
          optionId: item.optionId ?? null,
          sizeId: item.sizeId ?? null,
          selectedSizeMl: item.selectedSizeMl ?? null,
          quantityOption: item.quantityOption,
          selectedProductIds: item.selectedProductIds,
          name: item.name,
          quantity: item.quantity,
          image_url: item.image_url,
        }
        : item.itemType === "partial_bottle"
        ? {
          itemType: "partial_bottle",
          partialBottleId: item.partialBottleId,
          name: item.name,
          quantity: item.quantity,
          image_url: item.image_url,
        }
        : {
          id: item.productId || item.id,
          productId: item.productId || item.id,
          variantId: item.variantId,
          name: item.name,
          size_ml: item.size_ml,
          variant_type: item.variant_type,
          price: item.price,
          quantity: item.quantity,
          image_url: item.image_url,
        }
    );

    const cleanPayload = {
      fullName: formData.fullName.trim(),
      email: formData.email.trim().toLowerCase(),
      phone: formData.phone.trim().replace(/^(\+91|91|0)/, "").replace(/\D/g, ""),
      address: formData.address.trim(),
      city: formData.city.trim(),
      state: formData.state.trim(),
      pincode: formData.pincode.trim().replace(/\D/g, ""),
      orderNotes: formData.orderNotes.trim().slice(0, 300),
      paymentMethod: "online",
      promoCode: appliedPromo?.code || "",
    };

    // -------------------------------------------------------------
    // Online Payment via Cashfree Sandbox Flow
    // -------------------------------------------------------------
    try {
      // 1. Request backend to create Cashfree Sandbox Order & Payment Session
      const currentPayloadKey = JSON.stringify({ cleanPayload, items: itemPayload });
      let cfOrderData = null;

      if (pendingCashfreeOrder && pendingOrderPayloadKey === currentPayloadKey) {
        setPaymentState("creating_session");
        cfOrderData = await retrySavedPayment(
          pendingCashfreeOrder.dbOrderId,
          token,
          { returnTarget: "checkout" }
        );
        if (cfOrderData?.order) {
          buildAndShowCompletedOrder(cfOrderData.order, cleanPayload);
          return;
        }
        cfOrderData = {
          ...pendingCashfreeOrder,
          ...cfOrderData,
        };
        setPendingCashfreeOrder(cfOrderData);
      } else {
        setPaymentState("creating_session");
        cfOrderData = await createCashfreeOrderApi(
          {
            ...cleanPayload,
            items: itemPayload,
          },
          token
        );

        if (!cfOrderData || !cfOrderData.paymentSessionId || !cfOrderData.orderId) {
          throw new Error("Unable to initialize secure payment. Please try again.");
        }

        setPendingCashfreeOrder(cfOrderData);
        setPendingOrderPayloadKey(currentPayloadKey);
        setSavedReference(cfOrderData.orderNumber);
      }

      sessionStorage.setItem(
        "tdb_pending_cf_order",
        JSON.stringify({
          orderId: cfOrderData.orderId,
          orderNumber: cfOrderData.orderNumber,
          customer: cleanPayload,
        })
      );

      // 2. Launch Cashfree Hosted Checkout using backend-provided environment
      setPaymentState("redirecting");
      const result = await openCashfreeCheckout({
        paymentSessionId: cfOrderData.paymentSessionId,
        environment: cfOrderData.environment,
        redirectTarget: "_modal",
      });

      if (result?.error) {
        setPaymentState("cancelled");
        setIsSubmitting(false);
        setErrorMessage(
          `Payment was not completed. Your order ${cfOrderData.orderNumber} is saved. You can retry payment below.`
        );
        return;
      }

      if (result?.paymentDetails) {
        setPaymentState("processing");
        await verifyCashfreeOrderOnBackend(cfOrderData.orderId, cleanPayload, cfOrderData.orderNumber);
      } else if (result?.redirect) {
        setPaymentState("redirecting");
      }
    } catch (err) {
      console.error("Order initiation error:", err);
      setPaymentState("failed");
      setErrorMessage(err.message || "Failed to initiate payment. Please try again.");
      setIsSubmitting(false);
    }
  };

  // Handle return_url redirect from Cashfree Hosted Checkout (?cf_order_id=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cfOrderId = params.get("cf_order_id") || params.get("order_id");
    if (!cfOrderId || !token) return;

    let cached;
    try {
      cached = JSON.parse(sessionStorage.getItem("tdb_pending_cf_order") || "null");
    } catch {
      cached = null;
    }

    window.history.replaceState({}, "", window.location.pathname);
    const timer = setTimeout(() => {
      verifyCashfreeOrderOnBackend(
        cfOrderId,
        cached?.orderId === cfOrderId ? cached.customer : null,
        cached?.orderId === cfOrderId ? cached.orderNumber : ""
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [token, verifyCashfreeOrderOnBackend]);

  // 1. Order Completed Screen
  if (completedOrder) {
    return (
      <Container className="py-20 sm:py-28">
        <div className="rounded-2xl mx-auto max-w-2xl border border-white/10 bg-[#171715] p-8 sm:p-12 shadow-2xl">
          <div className="text-center">
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 text-[#c6a15b]">
              <CheckCircle2 size={40} strokeWidth={1.5} />
            </div>

            <p className="text-xs uppercase tracking-[0.25em] text-[#c6a15b]">
              Payment Verified · Order Confirmed
            </p>

            <h1 className="mt-2 font-display text-4xl text-[#f4efe6] sm:text-5xl">
              Thank You for Your Order!
            </h1>

            <p className="mt-3 text-sm text-[#8e8a82]">
              Order Reference:{" "}
              <strong className="text-[#f4efe6]">#{completedOrder.orderNumber}</strong>
            </p>
          </div>

          <div className="mt-10 border-t border-white/10 pt-6 text-xs text-[#c5c1b9] space-y-4">
            <div className="flex justify-between">
              <span>Customer:</span>
              <span className="text-[#f4efe6] font-medium">
                {completedOrder.customer.fullName}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Address:</span>
              <span className="text-[#f4efe6] font-medium text-right max-w-xs">
                {completedOrder.customer.address}, {completedOrder.customer.city},{" "}
                {completedOrder.customer.state} - {completedOrder.customer.pincode}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Payment Method:</span>
              <span className="text-[#c6a15b] font-medium uppercase tracking-wider">
                {completedOrder.customer?.paymentMethod || "Online Payment via Cashfree"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Payment Status:</span>
              <span className="text-[#c6a15b] font-medium uppercase tracking-wider">
                Paid
              </span>
            </div>
            {completedOrder.paymentId && (
              <div className="flex justify-between">
                <span>Payment Reference:</span>
                <span className="text-[#f4efe6] font-mono text-[11px]">
                  {completedOrder.paymentId}
                </span>
              </div>
            )}
            {Number(completedOrder.discountAmount) > 0 && (
              <div className="flex justify-between">
                <span>
                  {completedOrder.promoCode
                    ? `Discounts (incl. ${completedOrder.promoCode})`
                    : "Offer Discount"}
                  :
                </span>
                <span className="text-[#c6a15b] font-semibold">
                  −₹{completedOrder.discountAmount}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Standard Shipping:</span>
              <span className={Number(completedOrder.shippingFee) === 0 ? "text-[#c6a15b] font-semibold uppercase tracking-wider" : "text-[#f4efe6] font-medium"}>
                {Number(completedOrder.shippingFee) === 0 ? "FREE" : `₹${completedOrder.shippingFee}`}
              </span>
            </div>
            <div className="flex justify-between border-t border-white/10 pt-4 text-sm font-semibold text-[#f4efe6]">
              <span>Total Amount Paid:</span>
              <span className="font-display text-2xl text-[#c6a15b]">
                ₹{completedOrder.total}
              </span>
            </div>
          </div>

          {/* Delivery Notice */}
          <div className="rounded-2xl mt-8 border border-white/10 bg-[#151512] p-4 text-xs text-[#8e8a82] leading-relaxed flex items-center gap-3">
            <Truck size={20} className="text-[#c6a15b] shrink-0" />
            <span>
              Your authentic decants are being safely sterile-packaged. Estimated delivery within{" "}
              <strong>3–5 business days</strong>. Tracking details will be shared on{" "}
              {completedOrder.customer.phone}.
            </span>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            {isAuthenticated && (
              <Link
                to="/account"
                className="rounded-2xl w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[#c6a15b] bg-[#c6a15b] px-6 py-3.5 text-xs uppercase tracking-[0.2em] font-semibold text-[#11110f] hover:bg-[#d8c08a] transition"
              >
                View in Order History
                <ArrowRight size={14} />
              </Link>
            )}
            <Link
              to="/products"
              className={`rounded-2xl w-full sm:w-auto inline-flex items-center justify-center gap-2 border px-6 py-3.5 text-xs uppercase tracking-[0.2em] font-semibold transition ${isAuthenticated
                ? "border-white/20 bg-transparent text-[#f4efe6] hover:bg-white/5"
                : "border-[#c6a15b] bg-[#c6a15b] text-[#11110f] hover:bg-[#d8c08a]"
                }`}
            >
              Discover More Fragrances
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  // 2. Empty Bag Guard (skip if currently verifying a returned Cashfree payment)
  if (cartItems.length === 0 && paymentState === "processing") {
    return (
      <Container className="py-24 sm:py-32">
        <div className="mx-auto max-w-md text-center">
          <Loader2 size={36} className="mx-auto mb-6 animate-spin text-[#c6a15b]" />
          <h1 className="font-display text-3xl text-[#f4efe6]">Verifying Payment...</h1>
          <p className="mt-3 text-xs sm:text-sm text-[#8e8a82]">
            Please wait while we confirm your payment with Cashfree Sandbox.
          </p>
        </div>
      </Container>
    );
  }

  if (cartItems.length === 0) {
    return (
      <Container className="py-24 sm:py-32">
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-white/10 bg-[#171715]">
            <ShoppingBag size={32} strokeWidth={1.2} className="text-[#c6a15b]" />
          </div>
          <h1 className="font-display text-4xl text-[#f4efe6]">Your Bag is Empty</h1>
          <p className="mt-4 text-xs sm:text-sm text-[#8e8a82]">
            Please add your desired perfume decants before proceeding to checkout.
          </p>
          <div className="mt-8">
            <Link
              to="/products"
              className="rounded-2xl inline-flex items-center gap-2 border border-[#c6a15b] bg-[#c6a15b] px-8 py-3.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#11110f] hover:bg-[#d8c08a] transition"
            >
              Explore Collection
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  // 3. Checkout Form Page
  return (
    <Container className="py-10 sm:py-16">
      {/* Breadcrumb Header */}
      <div className="mb-8 flex items-center justify-between border-b border-white/10 pb-6">
        <div>
          <Link
            to="/cart"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-[#8e8a82] hover:text-[#c6a15b] transition mb-2"
          >
            <ArrowLeft size={14} /> Return to Shopping Bag
          </Link>
          <h1 className="font-display text-3xl sm:text-4xl text-[#f4efe6]">
            Express Checkout
          </h1>
        </div>


      </div>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
        {/* Left Column: Checkout Input Form */}
        <div className="lg:col-span-7">
          {/* Guest Login Notice Banner */}
          {!isAuthenticated && (
            <div className="rounded-2xl mb-8 border border-[#c6a15b]/30 bg-[#1a1915] p-5 sm:p-6 text-xs text-[#c5c1b9] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#c6a15b]/40 bg-[#c6a15b]/10 text-[#c6a15b]">
                  <Lock size={15} />
                </div>
                <div>
                  <p className="font-semibold text-[#f4efe6] uppercase tracking-wider text-xs">
                    Customer Login Required
                  </p>
                  <p className="mt-1 text-[#8e8a82] leading-relaxed">
                    Please log in to place your order. Your selected fragrances will be safely preserved in your bag.
                  </p>
                </div>
              </div>
              <Link
                to="/login?redirect=/checkout"
                state={{ from: "/checkout" }}
                className="rounded-2xl w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-[#c6a15b] bg-[#c6a15b] px-5 py-2.5 text-xs uppercase tracking-wider font-semibold text-[#11110f] hover:bg-[#d8c08a] transition shrink-0"
              >
                Log In
                <ArrowRight size={14} />
              </Link>
            </div>
          )}

          {savedReference && <p className="mb-4 text-sm">Saved order {savedReference}. <Link className="underline" to="/account">Check payment or retry in My orders</Link></p>}
          {errorMessage && (
            <div className="rounded-2xl mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#b8845a]/40 bg-[#1a1612] p-4 text-xs text-[#eadbc8]">
              <div className="flex items-center gap-3">
                <AlertCircle size={16} className="text-[#d49a6a] shrink-0" />
                <span>{errorMessage} {savedReference && <Link to="/account" className="underline">Open My orders</Link>}</span>
              </div>
              {!isAuthenticated && (
                <Link
                  to="/login?redirect=/checkout"
                  state={{ from: "/checkout" }}
                  className="rounded-2xl inline-flex items-center justify-center gap-1.5 border border-[#c6a15b] bg-[#c6a15b] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#11110f] hover:bg-[#d8c08a] transition shrink-0"
                >
                  <span>Log In to Place Order</span>
                  <ArrowRight size={12} />
                </Link>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-10">
            {/* Section 1: Customer Contact */}
            <div className="rounded-2xl border border-white/10 bg-[#171715] p-6 sm:p-8">
              <h2 className="font-display text-2xl text-[#f4efe6] mb-5">
                1. Contact Information
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium">
                    Full Name <span className="text-[#c6a15b]">*</span>
                  </label>
                  <input
                    ref={fullNameRef}
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="Enter your full name"
                    className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.fullName && errors.fullName
                      ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                      : "border-white/15 focus:border-[#c6a15b]"
                      }`}
                  />
                  {touched.fullName && errors.fullName && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{errors.fullName}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium">
                      Phone Number <span className="text-[#c6a15b]">*</span>
                    </label>
                    <div className="flex">
                      <span
                        className={`inline-flex items-center px-3 rounded-l-xl border border-r-0 bg-white/5 text-xs font-mono text-[#c6a15b] select-none transition ${touched.phone && errors.phone
                          ? "border-[#c89364]"
                          : "border-white/15"
                          }`}
                      >
                        +91
                      </span>
                      <input
                        ref={phoneRef}
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        maxLength={10}
                        placeholder="Enter 10-digit mobile number"
                        className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.phone && errors.phone
                          ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                          : "border-white/15 focus:border-[#c6a15b]"
                          }`}
                      />
                    </div>
                    {touched.phone && errors.phone && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>{errors.phone}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium">
                      Email Address <span className="text-[#c6a15b]">*</span>
                    </label>
                    <input
                      ref={emailRef}
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="Enter your email address"
                      className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.email && errors.email
                        ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                        : "border-white/15 focus:border-[#c6a15b]"
                        }`}
                    />
                    {touched.email && errors.email && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>{errors.email}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Delivery Address */}
            <div className="rounded-2xl border border-white/10 bg-[#171715] p-6 sm:p-8">
              <h2 className="font-display text-2xl text-[#f4efe6] mb-5">
                2. Shipping Address
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium">
                    Flat / House No. / Street Address <span className="text-[#c6a15b]">*</span>
                  </label>
                  <input
                    ref={addressRef}
                    type="text"
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="Enter flat, house no., building, or street address"
                    className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.address && errors.address
                      ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                      : "border-white/15 focus:border-[#c6a15b]"
                      }`}
                  />
                  {touched.address && errors.address && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{errors.address}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="checkout-pincode"
                      className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium"
                    >
                      Pincode <span className="text-[#c6a15b]">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="checkout-pincode"
                        ref={pincodeRef}
                        type="text"
                        inputMode="numeric"
                        name="pincode"
                        maxLength={6}
                        value={formData.pincode}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        placeholder="Enter 6-digit PIN code"
                        className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.pincode && errors.pincode
                          ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                          : "border-white/15 focus:border-[#c6a15b]"
                          }`}
                      />
                      {pinLookupStatus === "loading" && (
                        <Loader2
                          size={14}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-[#c6a15b]"
                        />
                      )}
                    </div>
                    {pinLookupStatus === "loading" && (
                      <p className="mt-1.5 text-[11px] text-[#c6a15b]">
                        Looking up PIN code…
                      </p>
                    )}
                    {pinLookupStatus === "success" && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#c6a15b]">
                        <Check size={12} className="shrink-0" />
                        <span>Location found</span>
                      </p>
                    )}
                    {pinLookupStatus === "error" && !(touched.pincode && errors.pincode) && (
                      <p className="mt-1.5 text-[11px] text-[#8e8a82]">
                        Could not find location — please enter city and state manually.
                      </p>
                    )}
                    {touched.pincode && errors.pincode && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>{errors.pincode}</span>
                      </p>
                    )}
                  </div>

                  <AddressAutocompleteField
                    inputRef={stateRef}
                    label="State"
                    name="state"
                    value={formData.state}
                    options={INDIAN_STATES}
                    placeholder="Select or type state"
                    emptyMessage="No matching state found"
                    error={errors.state}
                    touched={touched.state}
                    onSelect={handleStateSelect}
                    onChangeText={handleStateTextChange}
                    onBlur={(e) => {
                      const norm = normalizeIndianStateName(e.target.value);
                      if (norm && norm !== e.target.value) {
                        handleStateSelect(norm);
                      } else {
                        handleBlur(e);
                      }
                    }}
                  />

                  <AddressAutocompleteField
                    inputRef={cityRef}
                    label="City"
                    name="city"
                    value={formData.city}
                    options={availableCities}
                    disabled={!normalizedSelectedState}
                    allowCustom={true}
                    placeholder={
                      normalizedSelectedState
                        ? "Select or type city"
                        : "Select a state first"
                    }
                    emptyMessage="No matching cities found — you can type your city manually"
                    error={errors.city}
                    touched={touched.city}
                    onSelect={handleCitySelect}
                    onChangeText={handleCityTextChange}
                    onBlur={handleBlur}
                  />
                </div>

                {pinLocalities.length > 1 && (
                  <div className="rounded-2xl border border-white/10 bg-[#11110f]/70 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#8e8a82] mr-1">
                        <MapPin size={11} className="text-[#c6a15b]" />
                        Post Office / Locality:
                      </span>
                      {pinLocalities.slice(0, 6).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => {
                            setFormData((prev) => {
                              const cur = prev.address.trim();
                              if (cur.toLowerCase().includes(loc.toLowerCase())) {
                                return prev;
                              }
                              return {
                                ...prev,
                                address: cur ? `${cur}, ${loc}` : loc,
                              };
                            });
                          }}
                          className="rounded-full border border-[#c6a15b]/30 bg-[#c6a15b]/10 px-2.5 py-0.5 text-[10px] text-[#d8c08a] hover:bg-[#c6a15b]/20 transition cursor-pointer"
                        >
                          + {loc}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#8e8a82] mb-1.5 font-medium">
                    Special Packaging or Delivery Instructions (Optional)
                  </label>
                  <input
                    ref={orderNotesRef}
                    type="text"
                    name="orderNotes"
                    maxLength={300}
                    value={formData.orderNotes}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="Special packaging or delivery instructions (optional)"
                    className={`rounded-2xl w-full border bg-[#11110f] px-4 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none ${touched.orderNotes && errors.orderNotes
                      ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
                      : "border-white/15 focus:border-[#c6a15b]"
                      }`}
                  />
                  {touched.orderNotes && errors.orderNotes && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{errors.orderNotes}</span>
                    </p>
                  )}
                </div>

                {/* Delivery Estimate Notice */}
                <div className="flex items-start gap-3 rounded-2xl border border-[#c6a15b]/25 bg-[#c6a15b]/[0.06] px-4 py-3.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#c6a15b]/30 bg-[#c6a15b]/10 text-[#c6a15b]">
                    <Truck size={15} strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold tracking-wide text-[#e6d5b2]">
                      Estimated Delivery: 4–5 Working Days
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#a8a093]">
                      Your order will be delivered within 4–5 working days.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Payment Method */}
            <div className="rounded-2xl border border-white/10 bg-[#171715] p-6 sm:p-8">
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-display text-2xl text-[#f4efe6]">
                  3. Payment Method
                </h2>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider text-[#c6a15b] bg-[#c6a15b]/10 border border-[#c6a15b]/30">
                  <Lock size={11} /> 100% Secure
                </span>
              </div>

              <div className="space-y-4">


                {/* Option 2: Pay Online (Cashfree) */}
                {onlinePaymentsEnabled ? (<label
                  className={`block cursor-pointer rounded-2xl border p-5 transition-all ${formData.paymentMethod === "online"
                    ? "border-[#c6a15b] bg-[#1a1915] shadow-lg shadow-[#c6a15b]/5"
                    : "border-white/10 bg-[#11110f]/70 hover:border-white/20"
                    }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="pt-0.5">
                        <input
                          type="radio"
                          name="paymentMethod"
                          value="online"
                          checked={formData.paymentMethod === "online"}
                          onChange={handleChange}
                          className="h-4 w-4 accent-[#c6a15b] cursor-pointer"
                        />
                      </div>
                      <div className="mt-[-2px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#c6a15b]/40 bg-[#c6a15b]/10 text-[#c6a15b]">
                        <CreditCard size={18} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-[#f4efe6]">
                            Pay Online (Cashfree)
                          </span>
                          <span className="rounded-full border border-[#c6a15b]/35 bg-[#c6a15b]/10 px-2.5 py-0.5 text-[10px] font-medium text-[#d8c08a] uppercase tracking-wider">
                            Instant Confirmation
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[#8e8a82] leading-relaxed">
                          Pay securely with UPI (Google Pay, PhonePe, Paytm), Credit / Debit Cards, NetBanking, or Wallets.
                        </p>

                        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#c5c1b9] uppercase">
                            UPI / QR
                          </span>
                          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#c5c1b9] uppercase">
                            Cards (Visa / Master / RuPay)
                          </span>
                          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#c5c1b9] uppercase">
                            NetBanking
                          </span>
                          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#c5c1b9] uppercase">
                            Wallets
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-[#c6a15b]">
                      <ShieldCheck size={20} />
                    </div>
                  </div>
                </label>)
                  : (
                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
                      <p className="text-sm font-medium text-amber-300">
                        Online payments are temporarily unavailable.
                      </p>
                      <p className="mt-1 text-xs text-[#8e8a82]">
                        Please try again later.
                      </p>
                    </div>
                  )}
              </div>
            </div>




            {/* Submit Place Order Button */}
            <button
              type="submit"
              disabled={
                isSubmitting ||
                paymentVerificationPending ||
                !onlinePaymentsEnabled
              }
              className="rounded-2xl w-full flex items-center justify-between border border-[#c6a15b] bg-[#c6a15b] px-8 py-5 text-xs font-semibold uppercase tracking-widest text-[#11110f] hover:bg-[#d8c08a] transition-all disabled:opacity-50 cursor-pointer shadow-lg"
            >
              <span className="flex items-center gap-2">
                {isSubmitting && <Loader2 size={16} className="animate-spin text-[#11110f]" />}
                {isSubmitting
                  ? paymentState === "creating_session"
                    ? "Creating Payment Session..."
                    : paymentState === "processing"
                      ? "Verifying Payment..."
                      : "Redirecting to Cashfree..."
                  : `Pay Online & Place Order · ₹${finalTotal}`}
              </span>
              {!isSubmitting && <ArrowRight size={16} />}
            </button>
          </form>
        </div>

        {/* Right Column: Order Review Sidebar */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl sticky top-28 border border-white/10 bg-[#171715] p-6 sm:p-8">
            <h2 className="font-display text-2xl text-[#f4efe6] mb-6">
              Order Summary ({cartCount} {cartCount === 1 ? "bottle" : "bottles"})
            </h2>

            {/* Free Shipping & Discount Alert / Status */}
            {cartSubtotal < freeShippingThreshold ? (
              <div className="rounded-2xl mb-6 border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <Truck size={14} className="text-[#c6a15b] shrink-0" />
                  <span>
                    Add <strong className="text-[#f4efe6]">₹{amountForFreeShipping}</strong> more to unlock <strong className="text-[#c6a15b]">FREE delivery</strong>
                    {discountActive && discountPercent > 0 ? ` (or ${discountPercent}% OFF at ₹${discountThreshold}+)` : ""}
                  </span>
                </div>
              </div>
            ) : discountActive && discountPercent > 0 && cartSubtotal < discountThreshold ? (
              <div className="rounded-2xl mb-6 border border-[#c6a15b]/35 bg-[#c6a15b]/10 p-2.5 text-xs text-[#d8c08a] flex items-center gap-2">
                <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                <span>
                  <strong className="text-[#f4efe6]">FREE delivery</strong> unlocked! Add <strong className="text-[#f4efe6]">₹{amountForDiscount}</strong> more for <strong className="text-[#c6a15b]">{discountPercent}% OFF</strong>.
                </span>
              </div>
            ) : discountAmount > 0 ? (
              <div className="rounded-2xl mb-6 border border-[#c6a15b]/40 bg-[#c6a15b]/15 p-2.5 text-xs text-[#d8c08a] flex items-center gap-2">
                <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                <span>You unlocked <strong className="text-[#f4efe6]">FREE delivery &amp; {discountPercent}% OFF</strong> (−₹{discountAmount} saved)!</span>
              </div>
            ) : (
              <div className="rounded-2xl mb-6 border border-[#c6a15b]/35 bg-[#c6a15b]/10 p-2.5 text-xs text-[#d8c08a] flex items-center gap-2">
                <Check size={14} className="text-[#c6a15b] shrink-0" strokeWidth={2.5} />
                <span>You unlocked <strong className="text-[#f4efe6]">FREE delivery</strong> on this order!</span>
              </div>
            )}

            {/* Items Mini List */}
            <div className="divide-y divide-white/10 max-h-72 overflow-y-auto pr-1">
              {cartItems.map((item) => (
                <div key={item.cartItemId} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="rounded-2xl h-14 w-12 shrink-0 border border-white/10 bg-[#1c1c18] flex items-center justify-center p-1">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-[9px] text-[#c6a15b]">Decant</span>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#f4efe6] line-clamp-1">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#8e8a82]">
                        {item.itemType === "discovery_set"
                          ? `Discovery Set (${item.selectedProducts?.length || item.size_ml} perfumes) × ${item.quantity}`
                          : item.itemType === "partial_bottle"
                          ? `Partial Bottle (${item.remainingMl}ml / ${item.totalMl}ml left) × ${item.quantity}`
                          : `${formatVariantLabel(item.size_ml, item.variant_type)} × ${item.quantity}`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#f4efe6] shrink-0">
                    ₹{item.price * item.quantity}
                  </span>
                </div>
              ))}
            </div>

            {/* Promo Code Input */}
            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#c6a15b] mb-2 flex items-center gap-1.5">
                <Tag size={12} />
                <span>Promo Code</span>
              </p>

              {appliedPromo ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#c6a15b]/45 bg-[#c6a15b]/12 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono font-bold tracking-wider text-[#f4efe6]">
                      {appliedPromo.code}
                    </span>
                    <span className="ml-2 text-[#d8c08a] font-sans tabular-nums">
                      ({appliedPromo.discountType === "percent"
                        ? `${appliedPromo.discountValue}% OFF`
                        : `₹${appliedPromo.discountValue} OFF`}{" "}
                      · −₹{promoDiscountAmount})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    aria-label="Remove promo code"
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#11110f] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#c5c1b9] hover:border-rose-400/60 hover:text-rose-200 transition cursor-pointer shrink-0"
                  >
                    <X size={11} />
                    <span>Remove</span>
                  </button>
                </div>
              ) : (
                <div
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyPromo();
                    }
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")
                      );
                      if (promoError) setPromoError("");
                    }}
                    placeholder="Enter promo code (e.g. VIP5)"
                    aria-label="Promo code"
                    className="flex-1 min-w-0 rounded-2xl border border-white/15 bg-[#11110f] px-3.5 py-2.5 font-mono text-xs uppercase tracking-wider text-[#f4efe6] placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-[#8e8a82] focus:border-[#c6a15b] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    disabled={promoLoading || !promoInput.trim()}
                    className="rounded-2xl border border-[#c6a15b]/50 bg-[#c6a15b]/15 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#d8c08a] hover:bg-[#c6a15b] hover:text-[#11110f] transition disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {promoLoading ? "..." : "Apply"}
                  </button>
                </div>
              )}

              {promoError && (
                <p role="alert" className="mt-2 text-[11px] text-rose-300">
                  {promoError}
                </p>
              )}
            </div>

            {/* Totals Breakdown */}
            <div className="mt-5 border-t border-white/10 pt-4 space-y-3 text-xs text-[#c5c1b9]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="text-[#f4efe6] font-medium font-sans tabular-nums">₹{cartSubtotal}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between items-center">
                  <span>{discountPercent}% Offer Discount (₹{discountThreshold}+)</span>
                  <span className="text-[#c6a15b] font-semibold font-sans tabular-nums">−₹{discountAmount}</span>
                </div>
              )}
              {promoDiscountAmount > 0 && appliedPromo && (
                <div className="flex justify-between items-center">
                  <span>Promo Code ({appliedPromo.code})</span>
                  <span className="text-[#c6a15b] font-semibold font-sans tabular-nums">−₹{promoDiscountAmount}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span>Standard Insured Shipping</span>
                <span className={isFreeShipping ? "text-[#c6a15b] font-semibold uppercase tracking-wider" : "text-[#f4efe6] font-medium"}>
                  {isFreeShipping ? "FREE" : `₹${shippingFee}`}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-4 text-base font-semibold text-[#f4efe6]">
                <span>Total Due</span>
                <span className="font-display text-2xl text-[#c6a15b]">
                  ₹{finalTotal}
                </span>
              </div>
            </div>

            {/* Trust highlights */}
            <div className="mt-8 border-t border-white/10 pt-6 space-y-3 text-[11px] text-[#8e8a82]">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={16} className="text-[#c6a15b] shrink-0" />
                <span>100% Authentic Hand-Decanted Fragrances</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Truck size={16} className="text-[#c6a15b] shrink-0" />
                <span>Leak-proof bubble wrapped secure dispatch</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Droplets size={16} className="text-[#c6a15b] shrink-0" />
                <span>Fine-mist glass spray atomizers</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}
