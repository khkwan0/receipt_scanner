export const RECEIPT_TYPES = new Set([
  "bank_transfer",
  "credit_card",
  "cash",
  "other",
]);

export const RECEIPT_RESPONSE_TEMPLATE = {
  receipt_type: null,
  merchant: null,
  customer_name: null,
  cashier_name: null,
  date: null,
  time: null,
  currency: null,
  subtotal: null,
  tax: null,
  total: null,
  payment_method: null,
  account_number: null,
  transaction_id: null,
  reference_number: null,
  invoice_number: null,
  receipt_number: null,
  tax_id: null,
  phone: null,
  address: null,
  line_items: [],
  additional_fields: {},
  notes: null,
};

const NULLABLE_STRING_FIELDS = [
  "merchant",
  "customer_name",
  "cashier_name",
  "date",
  "time",
  "currency",
  "payment_method",
  "account_number",
  "transaction_id",
  "reference_number",
  "invoice_number",
  "receipt_number",
  "tax_id",
  "phone",
  "address",
  "notes",
];

const NULLABLE_NUMBER_FIELDS = ["subtotal", "tax", "total"];

function normalizeString(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim();
  return text === "" ? null : text;
}

function normalizeReceiptType(value) {
  const text = normalizeString(value)?.toLowerCase();
  return RECEIPT_TYPES.has(text) ? text : null;
}

function normalizeNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const parsed = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeLineItem(item) {
  if (!item || typeof item !== "object") {
    return null;
  }

  return {
    description: normalizeString(item.description) ?? "",
    quantity: normalizeNumber(item.quantity),
    unit_price: normalizeNumber(item.unit_price),
    amount: normalizeNumber(item.amount),
  };
}

function normalizeAdditionalFields(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, fieldValue]) => {
      const normalizedKey = normalizeString(key);
      if (!normalizedKey) {
        return [];
      }

      if (fieldValue === null || fieldValue === undefined) {
        return [[normalizedKey, null]];
      }

      if (typeof fieldValue === "number" && Number.isFinite(fieldValue)) {
        return [[normalizedKey, fieldValue]];
      }

      const normalizedValue = normalizeString(fieldValue);
      return [[normalizedKey, normalizedValue]];
    }),
  );
}

export function normalizeReceiptResponse(data) {
  const source = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const normalized = structuredClone(RECEIPT_RESPONSE_TEMPLATE);

  normalized.receipt_type = normalizeReceiptType(source.receipt_type);

  for (const field of NULLABLE_STRING_FIELDS) {
    normalized[field] = normalizeString(source[field]);
  }

  for (const field of NULLABLE_NUMBER_FIELDS) {
    normalized[field] = normalizeNumber(source[field]);
  }

  normalized.line_items = Array.isArray(source.line_items)
    ? source.line_items.map(normalizeLineItem).filter(Boolean)
    : [];

  normalized.additional_fields = normalizeAdditionalFields(source.additional_fields);

  return normalized;
}

export const RECEIPT_RESPONSE_EXAMPLE = JSON.stringify(
  {
    receipt_type: "bank_transfer",
    merchant: null,
    customer_name: "XXXXXXXX7222",
    cashier_name: null,
    date: "2056-11-31",
    time: "23:44:16",
    currency: "THB",
    subtotal: null,
    tax: null,
    total: 1,
    payment_method: null,
    account_number: "010753600031501",
    transaction_id: "KB000002155215",
    reference_number: "MPI0024642210624016426899",
    invoice_number: null,
    receipt_number: null,
    tax_id: "KPS004KB0000021552",
    phone: null,
    address: null,
    line_items: [],
    additional_fields: {
      description: "จํานวนเงิน : ค่าธรรมเนียม (บาท)",
    },
    notes: "นางสาว กัลยรัตน์ วารีรัตน์ ไปยัง บริษัท เวสต์ อีเอ็นดี จำกัด",
  },
  null,
  2,
);
