# receipt_scanner

LINE webhook service that OCRs receipt images and uses an LLM to extract structured data.

## LLM response JSON

The LLM returns a single JSON object with the fields below. Missing or unknown values are `null`. Amounts are numbers (not strings). Dates use `YYYY-MM-DD`. Times use `HH:MM:SS`.

### Top-level fields

| Field | Type | Description |
|-------|------|-------------|
| `receipt_type` | `"bank_transfer"` \| `"credit_card"` \| `"cash"` \| `"other"` \| `null` | Document classification. `bank_transfer` for transfer slips and mobile banking confirmations; `credit_card` for card/POS receipts; `cash` for cash-only receipts; `other` when unclear. |
| `merchant` | string \| null | Store or business name. |
| `customer_name` | string \| null | Customer or payer name. |
| `cashier_name` | string \| null | Cashier or teller name. |
| `date` | string \| null | Transaction date (`YYYY-MM-DD`). |
| `time` | string \| null | Transaction time (`HH:MM:SS`). |
| `currency` | string \| null | Currency code, e.g. `"THB"`. |
| `subtotal` | number \| null | Subtotal before tax. |
| `tax` | number \| null | Tax amount. |
| `total` | number \| null | Total amount paid or transferred. |
| `payment_method` | string \| null | Human-readable payment detail, e.g. `"Visa"`, `"Mobile Banking / QR Code"`, `"Cash"`. Distinct from `receipt_type`. |
| `account_number` | string \| null | Bank account or masked card number. |
| `transaction_id` | string \| null | Bank or processor transaction ID. |
| `reference_number` | string \| null | Reference or confirmation number. |
| `invoice_number` | string \| null | Invoice number. |
| `receipt_number` | string \| null | Receipt or slip number. |
| `tax_id` | string \| null | Tax ID or VAT registration number. |
| `phone` | string \| null | Phone number on the receipt. |
| `address` | string \| null | Address on the receipt. |
| `line_items` | array | Purchased items; see below. Empty array `[]` when none. |
| `additional_fields` | object | Extra key-value pairs that do not fit a top-level field. Empty object `{}` when none. |
| `notes` | string \| null | Free-text notes, e.g. transfer memo or payee description. |

### `line_items[]`

Each element is an object:

| Field | Type | Description |
|-------|------|-------------|
| `description` | string | Item name or description. |
| `quantity` | number \| null | Quantity purchased. |
| `unit_price` | number \| null | Price per unit. |
| `amount` | number \| null | Line total. |

### Example

```json
{
  "receipt_type": "bank_transfer",
  "merchant": null,
  "customer_name": "XXXXXXXX7222",
  "cashier_name": null,
  "date": "2056-11-31",
  "time": "23:44:16",
  "currency": "THB",
  "subtotal": null,
  "tax": null,
  "total": 1,
  "payment_method": null,
  "account_number": "010753600031501",
  "transaction_id": "KB000002155215",
  "reference_number": "MPI0024642210624016426899",
  "invoice_number": null,
  "receipt_number": null,
  "tax_id": "KPS004KB0000021552",
  "phone": null,
  "address": null,
  "line_items": [],
  "additional_fields": {
    "description": "จํานวนเงิน : ค่าธรรมเนียม (บาท)"
  },
  "notes": "นางสาว กัลยรัตน์ วารีรัตน์ ไปยัง บริษัท เวสต์ อีเอ็นดี จำกัด"
}
```
