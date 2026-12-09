import type { Money } from '../lib/money';

// Formas contrastadas contra el backend real (src/disglobal/modules/*/schemas.py
// en el repo Displata), no contra la guía. Si algo cambia en el servidor, se
// ajusta solo este archivo y `endpoints.ts`.

export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  extra?: { reason?: string; [k: string]: unknown };
  [k: string]: unknown;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string | null;
  token_type: string;
}

export interface CurrentUser {
  id: string;
  tenant_id: string | null;
  email: string;
  full_name: string;
  role: string;
  mfa_enabled: boolean;
  must_change_password: boolean;
}

export type LoanStatus = 'disbursing' | 'active' | 'cancelled' | 'paid_off' | 'disbursement_failed';
export type LoanInstallmentStatus = 'scheduled' | 'cancelled' | 'overdue' | 'paid';

export interface PaymentDestination {
  bank_code: string;
  phone: string;
  national_id: string;
}

export interface Profile {
  full_name: string;
  national_id: string;
  /** Teléfono del trabajador (`584141234567`). Se cambia con «Pedir un cambio» (guía Rial §8). */
  phone?: string;
  email: string | null;
  company_legal_name: string;
  /** `display_name` de la marca de la empresa: «Exclusivo {empresa}». */
  company_short_name?: string | null;
  employment_status: string;
  payment_frequency: 'weekly' | 'biweekly' | 'monthly';
  salary_per_period_usd: Money;
  installments_count: number;
  credit_limit_usd: Money;
  credit_used_usd: Money;
  credit_available_usd: Money;
  /**
   * Límites ya en bolívares (respuesta del backend del 09/12/2026): el mínimo redondeado hacia
   * arriba y el máximo y el cupo hacia abajo, así que pedir exactamente uno de ellos nunca da
   * «fuera de rango». `null` si el BCV no respondió (o, mínimo y máximo, si no hay producto).
   */
  min_amount_bs?: Money | null;
  max_amount_bs?: Money | null;
  credit_available_bs?: Money | null;
  /** Tasa BCV de hoy, PARA MOSTRAR (2 decimales). El servidor convierte con la tasa completa. */
  usd_to_bs_rate?: Money | null;
  fx_rate_date?: string | null;
  fx_rate_source?: string | null;
  fx_rate_source_date?: string | null;
  fx_rate_is_stale?: boolean | null;
  fx_rate_age_days?: number | null;
  fx_rate_max_staleness_days?: number | null;
  credit_agreement_signed: boolean;
  payout_registered: boolean;
  /**
   * Pago móvil DE LA EMPRESA (no necesariamente la cuenta receptora del gateway; guía §10.1 y §15
   * A1). `null` si la empresa no tiene cuenta configurada: entonces no se ofrece reportar abonos.
   */
  payment_destination: PaymentDestination | null;
  /** Producto asignado al trabajador; `null` = no puede cotizar ni pedir crédito (guía §5.2). */
  credit_product?: CreditProduct | null;
  /** Marca de la empresa (colores y logo de la tarjeta). `null` o campos `null` = marca Rial ½. */
  branding?: Branding | null;
  /** Datos con una solicitud de cambio pendiente ante RRHH. */
  pending_change_requests?: DataChangeField[];
}

/** `GET /app/credit-products` (0 o 1 elemento) y `credit_product` del perfil (guía §7.1). */
export interface CreditProduct {
  id: string;
  tenant_id: string;
  name: string;
  funding_source: string;
  /** Obsoleto: usar `amortization_method`. */
  charge_model?: string;
  amortization_method: AmortizationMethod;
  rate_percent: Money;
  rate_period_months: number | null;
  allowed_installments: number[];
  min_amount_usd: Money;
  max_amount_usd: Money;
  /** Tasa ANUAL de mora. */
  default_interest_percent: Money;
  fees: { id?: string; name: string; percent: Money }[];
  version?: number;
  is_active?: boolean;
}

/** `GET /app/sessions`: un dispositivo con sesión abierta (guía §4.8). */
export interface DeviceSession {
  family_id: string;
  ip: string | null;
  user_agent: string | null;
  last_seen_at: string;
  is_current: boolean;
}

export interface CreditAgreement {
  signed: boolean;
  pdf_sha256: string;
  download_url: string;
  accepted_at: string | null;
}

export interface Bank {
  code: string;
  name: string;
}

export interface PayoutAccount {
  registered: boolean;
  bank_code: string | null;
  phone: string | null;
  national_id: string | null;
  registered_at: string | null;
}

/**
 * Cómo se arma el cronograma (lo elige el admin al crear el producto):
 * - `french`: cuota pareja; si hay comisiones, van todas en la cuota 1.
 * - `german`: capital fijo, el total de la cuota BAJA con el tiempo.
 * - `flat_prorated`: sin interés, la comisión prorrateada en todas las cuotas.
 * - `flat_interest`: cuotas iguales; el cargo es INTERÉS total del préstamo (no anual), repartido en
 *   partes iguales (`fee_component_usd` = 0).
 * Se toleran valores nuevos: la UI muestra el texto crudo.
 */
export type AmortizationMethod = 'french' | 'german' | 'flat_prorated' | 'flat_interest';

/** Una comisión del producto; su suma es `total_fees_usd`. */
export interface LoanFee {
  name: string;
  percent: Money;
  amount_usd: Money;
  /** Solo en el detalle del préstamo otorgado: en qué cuota se cobra. */
  applied_on_installment?: number | null;
}

// Los campos del desglose (tandas 2026-11-07 y 2026-11-08) se marcan opcionales mientras el
// servidor de pruebas no los tenga desplegados: la UI cae al total combinado si faltan.
/** Monto de un crédito: en bolívares (lo que elige el trabajador) o en dólares; nunca los dos. */
export type LoanPrincipal = { principal_bs: Money } | { principal_usd: Money };

/**
 * Cómo confirmó el teléfono la solicitud. Sin huella ni PIN (`none`) el servidor exige la
 * contraseña de la cuenta; con `biometric` o sin el campo, no.
 */
export type LoanConfirmation =
  { device_confirmation: 'biometric' } | { device_confirmation: 'none'; current_password: string };

export interface LoanQuoteInstallment {
  sequence_number: number;
  due_date: string;
  period_key: string;
  principal_component_usd: Money;
  /** Interés + comisión sumados (= interest_component_usd + fee_component_usd). */
  interest_or_fee_component_usd: Money;
  interest_component_usd?: Money;
  fee_component_usd?: Money;
  /** NO es constante: con `german` baja, y con `french` + comisiones la cuota 1 es más alta. */
  total_amount_usd: Money;
  total_amount_bs: Money;
}

export interface LoanQuote {
  principal_usd: Money;
  /** Lo que recibirá en Bs. Si se cotizó con `principal_bs`, es exactamente lo pedido. */
  principal_bs?: Money | null;
  installments_count: number;
  total_payable_usd: Money;
  /** = total_interest_usd + total_fees_usd. */
  total_charge_usd: Money;
  amortization_method?: AmortizationMethod;
  total_interest_usd?: Money;
  total_fees_usd?: Money;
  fees?: LoanFee[];
  fx_rate_date: string;
  usd_to_bs_rate: Money;
  total_payable_bs: Money;
  installments: LoanQuoteInstallment[];
  would_be_rejected: boolean;
  rejection_reason?: string | null;
  /**
   * El monto supera el cupo y es lo ÚNICO que falla. Junto con `would_be_rejected`, en vez de un
   * error se ofrece pedirlo como extra-crédito.
   */
  exceeds_credit_limit?: boolean;
  fx_rate_source?: string | null;
  fx_rate_source_date?: string | null;
  fx_rate_is_stale: boolean;
  fx_rate_age_days: number;
  fx_rate_confirmation_required: boolean;
  fx_rate_max_staleness_days?: number | null;
}

export interface LoanInstallment {
  sequence_number: number;
  due_date: string;
  period_key: string;
  principal_component_usd: Money;
  interest_or_fee_component_usd: Money;
  interest_component_usd?: Money;
  fee_component_usd?: Money;
  total_amount_usd: Money;
  status: LoanInstallmentStatus;
  paid_principal_usd: Money;
  paid_fee_interest_usd: Money;
  mora_accrued_usd: Money;
  mora_paid_usd: Money;
  outstanding_usd: Money;
  /** Lo que falta de capital, interés/comisión y mora en ESTA cuota (suman outstanding_usd). */
  outstanding_principal_usd?: Money;
  outstanding_interest_or_fee_usd?: Money;
  outstanding_mora_usd?: Money;
  overdue_since: string | null;
  paid_at: string | null;
  /** Último día SIN mora de esta cuota; `null` si el préstamo no tiene gracia. Solo en el detalle. */
  mora_grace_ends_on?: string | null;
  /** La cuota ya venció pero todavía no genera mora. */
  in_mora_grace_period?: boolean;
  /** Total y saldo de la cuota a la tasa de hoy (misma regla que el calendario). `null` sin tasa. */
  total_amount_bs?: Money | null;
  outstanding_bs?: Money | null;
}

export interface Loan {
  id: string;
  employee_id: string;
  credit_product_id: string;
  status: LoanStatus;
  principal_usd: Money;
  installments_count: number;
  total_payable_usd: Money;
  charge_model_snapshot: string;
  rate_percent_snapshot: Money;
  payment_frequency_snapshot: 'weekly' | 'biweekly' | 'monthly';
  fx_rate_at_disbursement: Money | null;
  /** Lo que el trabajador recibió en Bs (principal × tasa del desembolso); `null` si no se desembolsó. */
  principal_bs?: Money | null;
  fx_rate_date: string | null;
  requested_at: string;
  disbursed_at: string | null;
  /** Día de Caracas (`AAAA-MM-DD`) en que se pidió y se desembolsó: para «Crédito del DD/MM». */
  requested_on?: string | null;
  disbursed_on?: string | null;
  paid_off_at: string | null;
  created_at: string;
  /** `charge_model_snapshot` es ambiguo entre french/german; este es el que manda. */
  amortization_method_snapshot?: AmortizationMethod | null;
  rate_period_months_snapshot?: number | null;
  total_interest_usd?: Money;
  total_fees_usd?: Money;
  /** Días de gracia de mora de ESTE crédito (0 = sin gracia), fijados al originarse. */
  grace_period_days_snapshot?: number;
}

/** `GET /app/loans/{id}`: además trae el cronograma, las comisiones y el comprobante. */
export interface LoanDetail extends Loan {
  installments: LoanInstallment[];
  /** Tasa de hoy con la que vienen los montos en Bs de las cuotas. */
  usd_to_bs_rate?: Money | null;
  usd_to_bs_rate_date?: string | null;
  /** `null` mientras el préstamo esté en revisión. */
  receipt_download_url: string | null;
  fees?: LoanFee[];
}

export interface LoanApplicationResult {
  loan: Loan;
  receipt_download_url: string;
  receipt_pdf_sha256: string;
}

/** Los 3 desenlaces posibles de `POST /app/loans`, unificados para la UI. */
export type LoanRequestOutcome =
  | { status: 'disbursed'; loan: Loan; receipt_download_url: string }
  | { status: 'in_review'; message: string; loanId?: string };

/** Cómo se repartió ESE abono. Orden del backend: mora → interés/comisión → capital. */
export interface PaymentApplied {
  principal_usd: Money;
  interest_or_fee_usd: Money;
  mora_usd: Money;
}

export interface PaymentTransaction {
  id: string;
  loan_id: string | null;
  amount_usd: Money;
  /** La referencia que DECLARÓ el trabajador. */
  provider_reference: string;
  /** Referencia canónica del banco para ese pago (puede diferir de la declarada, o venir null). */
  bank_reference?: string | null;
  confirmed_at: string;
  applied: PaymentApplied;
}

// ---------- Extra-crédito: un monto por encima del cupo, que aprueba RRHH ----------

export type ExtraCreditStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface UserSummary {
  id: string;
  full_name: string;
  email: string;
}

/** `ExtraCreditRequestResponse` del backend (origination/schemas.py). */
export interface ExtraCreditRequest {
  id: string;
  employee_id: string;
  employee_full_name?: string | null;
  employee_national_id?: string | null;
  requested_amount_usd: Money;
  /** Lo pedido en Bs (exacto si se pidió en Bs) y lo que de verdad se desembolsó (`null` sin desembolso). */
  requested_amount_bs?: Money | null;
  approved_amount_bs?: Money | null;
  /** Cupo y deuda del trabajador al momento de pedir. */
  snapshot_credit_limit_usd: Money;
  snapshot_outstanding_principal_usd: Money;
  employee_note: string | null;
  status: ExtraCreditStatus;
  approved_amount_usd: Money | null;
  rejection_reason: string | null;
  loan_id: string | null;
  requested_by_user_id: string;
  resolved_at: string | null;
  resolved_by?: UserSummary | null;
  created_at: string;
  updated_at: string;
}

/**
 * Abono a UN crédito (`POST /app/loans/{id}/payments`). Se manda EXACTAMENTE uno de `amount_usd` o
 * `amount_bs` (422 `amount_required` / `amount_ambiguous`); con `amount_bs` el USD sale a la tasa del
 * día del pago (guía Rial §3.4).
 */
export interface DirectPaymentRequest {
  amount_usd?: Money;
  amount_bs?: Money;
  reference: string;
  payment_date: string;
  payer_bank_code: string;
  payer_account: string;
}

// ---------- «Vive la experiencia Rial» (guía del 30/11/2026, OpenAPI de dev) ----------

/** Degradado de la tarjeta: lineal de 3 paradas; el reverso usa `mid` → `end`. */
export interface BrandingGradient {
  start: string | null;
  mid: string | null;
  end: string | null;
}

export interface BrandingColors {
  primary: string | null;
  secondary: string | null;
  card_gradient: BrandingGradient;
  card_glow: string | null;
}

/** `GET /app/branding` (y `branding` del perfil). Un `null` = el valor por defecto de Rial ½. */
export interface Branding {
  tenant_id: string;
  /** Nombre corto o, si no hay, la razón social: el que se pinta en «Exclusivo {empresa}». */
  display_name: string;
  short_name: string | null;
  legal_name: string;
  /** URLs firmadas: vencen en 24 h. Se cachean los BYTES por `version`. */
  logo_url: string | null;
  mark_url: string | null;
  colors: BrandingColors;
  /** 0 = la empresa nunca configuró su marca. */
  version: number;
  updated_at: string | null;
}

export type PromotionPlacement = 'onboarding' | 'home';
export type PromotionCtaAction = 'none' | 'open_url' | 'request_loan';

/** `GET /app/promotions?placement=`: activas, en su ventana de fechas, máximo 10. */
export interface Promotion {
  id: string;
  placement: PromotionPlacement;
  tag: string | null;
  tag_color: string | null;
  headline: string | null;
  /** Ya trae `{empresa}` reemplazado por el `display_name`. */
  title: string;
  subtitle: string | null;
  cta_label: string | null;
  cta_action: PromotionCtaAction;
  /** Siempre `https://` cuando `cta_action` es `open_url`. */
  cta_url: string | null;
  image_url: string | null;
  /** Punto focal, como un `object-position` ("70% 60%"). */
  image_focus: string | null;
  exclusive_for_company: boolean;
  ends_at: string | null;
}

export type PaymentOptionKind = 'next_due' | 'through_month' | 'total';

export interface PaymentOption {
  kind: PaymentOptionKind;
  amount_usd: Money;
  /** Ya a la tasa de hoy y redondeado hacia arriba: es lo que hay que transferir. */
  amount_bs: Money;
  installments_count: number;
  loans_count: number;
  due_date?: string | null;
}

/** A quién hacer el pago móvil. Nunca trae el id interno del comercio del banco. */
export interface ReceivingAccount {
  bank_code: string;
  bank_name: string;
  holder_name: string | null;
  holder_tax_id: string | null;
  pago_movil_phone: string | null;
  account_number: string | null;
  /** `platform`: cuenta de la plataforma; `company`: de la empresa (solo si la plataforma no tiene). */
  source: 'platform' | 'company';
}

/** `GET /app/payment-options?month=AAAA-MM`. `options` vacío = no debe nada. */
export interface PaymentOptions {
  usd_to_bs_rate: Money;
  fx_rate_date: string;
  options: PaymentOption[];
  receiving_account: ReceivingAccount | null;
}

/** `POST /app/payments`: un pago móvil que se reparte entre todos los créditos activos. */
export interface EmployeePaymentRequest {
  amount_usd?: Money;
  amount_bs?: Money;
  reference: string;
  payment_date: string;
  payer_bank_code: string;
  payer_account: string;
}

export interface EmployeePaymentLoan {
  loan_id: string;
  principal_applied_usd: Money;
  interest_or_fee_applied_usd: Money;
  mora_applied_usd: Money;
  /** `sequence_number` de las cuotas que recibieron dinero. */
  installments_touched: number[];
  outstanding_usd: Money;
  paid_off: boolean;
}

/** Un comprobante por operación bancaria, aunque cubra varios créditos. */
export interface EmployeePayment {
  id: string;
  amount_usd: Money;
  amount_bs: Money;
  usd_to_bs_rate: Money;
  provider_reference: string;
  bank_reference: string | null;
  confirmed_at: string;
  applied: PaymentApplied;
  loans: EmployeePaymentLoan[];
  remaining_outstanding_usd: Money;
  remaining_outstanding_bs: Money;
}

export type MovementKind = 'disbursement' | 'direct_payment' | 'payroll_deduction';
export type MovementStatus = 'received' | 'in_review' | 'validated' | 'applied';

export interface MovementLoanRef {
  loan_id: string;
  principal_usd: Money;
  disbursed_on: string | null;
  installments_count: number;
  installment_sequences: number[];
}

export interface Movement {
  id: string;
  kind: MovementKind;
  direction: 'in' | 'out';
  occurred_at: string;
  occurred_on: string;
  amount_usd: Money;
  /** Lo transferido si se conoce; si no, el USD a la tasa de ese día; o `null` sin tasa. */
  amount_bs: Money | null;
  status: MovementStatus;
  bank_code: string | null;
  bank_name: string | null;
  reference: string | null;
  loans: MovementLoanRef[];
}

export interface MovementsSummary {
  received_usd: Money;
  received_bs: Money;
  paid_usd: Money;
  paid_bs: Money;
}

/** `GET /app/movements`: `summary` es del mes pedido (sin `month`, del mes actual). */
export interface Movements {
  month: string;
  summary: MovementsSummary;
  items: Movement[];
  total: number;
  limit: number;
  offset: number;
}

/** `/app/payout-accounts`: hasta 3 cuentas de pago móvil, una principal. */
export interface PayoutAccountItem {
  id: string;
  bank_code: string;
  bank_name: string;
  phone: string;
  is_primary: boolean;
  created_at: string;
}

export interface PayoutAccountCreate {
  bank_code: string;
  phone: string;
  national_id: string;
  /** No la pide la PRIMERA cuenta; cualquier otra operación sí. */
  current_password?: string;
  make_primary?: boolean;
}

export type DataChangeField = 'full_name' | 'phone' | 'email';
export type DataChangeStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface DataChangeRequest {
  id: string;
  employee_id: string;
  field: DataChangeField;
  /** Normalizado por el backend (el teléfono queda `584145556677`). */
  requested_value: string;
  employee_note: string | null;
  status: DataChangeStatus;
  /** Motivo del rechazo. */
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export type CalendarInstallmentStatus = 'paid' | 'overdue' | 'scheduled';

export interface CalendarInstallment {
  installment_id: string;
  loan_id: string;
  loan_principal_usd: Money;
  loan_disbursed_on: string | null;
  sequence_number: number;
  installments_count: number;
  is_last: boolean;
  due_date: string;
  /** Negativo si está vencida (`-3` = venció hace 3 días). */
  days_until_due: number;
  total_amount_usd: Money;
  total_amount_bs: Money;
  /** Incluye la mora pendiente. */
  outstanding_usd: Money;
  outstanding_bs: Money;
  mora_usd: Money;
  paid_usd: Money;
  status: CalendarInstallmentStatus;
  paid_at: string | null;
  /** Avance de TODO el crédito, 0 a 100 con 3 decimales. */
  loan_paid_percent: string;
}

export interface CalendarMonth {
  /** `AAAA-MM` */
  month: string;
  total_due_usd: Money;
  total_due_bs: Money;
  pending_count: number;
  paid_count: number;
  by_loan: { loan_id: string; outstanding_usd: Money; outstanding_bs: Money }[];
}

/** `GET /app/installments?from=&to=`: los `*_bs` a la tasa de hoy, redondeados hacia arriba. */
export interface InstallmentsCalendar {
  today: string;
  usd_to_bs_rate: Money;
  fx_rate_date: string;
  items: CalendarInstallment[];
  months: CalendarMonth[];
}
