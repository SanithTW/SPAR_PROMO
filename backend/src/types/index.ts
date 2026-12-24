import { Request } from 'express';
import { RoleType, PromoStatus, PromoType } from '@prisma/client';

export interface UserTokenPayload {
  id: string;
  email: string;
  role: RoleType;
  departmentId: string | null;
  name: string;
  firstName: string;
  lastName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: UserTokenPayload;
}

export interface DepartmentData {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  active: boolean;
  headId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserData {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  role: RoleType;
  departmentId?: string | null;
  active: boolean;
  inAppAlerts?: boolean;
  emailAlerts?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromoTypeData {
  id: string;
  code: string;
  name: string;
  description: string;
  /** 'line' = promotion types Staff pick per line on Promo Entry (managed by Master Data); unset = the promo-level types. */
  scope?: 'line' | 'list';
  /** For 'line' types: which template offers it on Promo Entry. Unset means both. */
  appliesTo?: 'both' | 'corporate' | 'ir';
  active: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/** A branch a promo line can run in: a SPAR outlet (Corporate) or an independent retailer (IR). */
export interface OutletData {
  id: string;
  name: string;
  kind: 'corporate' | 'ir';
  /** IR size for the template's T1/T2/T3 columns (big / medium / small); blank for Corporate. */
  tier?: 'T1' | 'T2' | 'T3' | null;
  active: boolean;
  /** Removed by Master Data: hidden everywhere, but an IR name is remembered so older promo lines still count as IR. */
  deleted?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductData {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  category: string;
  departmentId: string;
  baseCost: number;
  retailPrice: number;
  vatRate: number;
  uom: string;
  isActive: boolean;
  // Product Master hierarchy & supplier (present when sourced from the real Product Master API)
  dcCode?: string | null;
  departmentName?: string | null;
  subDepartment?: string | null;
  productClass?: string | null;
  segment?: string | null;
  brand?: string | null;
  supplierName?: string | null;
  supplierCode?: string | null;
  caseSize?: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PromoLineExtendedFields {
  food?: string | null;
  promo?: string | null;
  from?: string | null;
  to?: string | null;
  days?: number | null;
  dept?: string | null;
  subDept?: string | null;
  pClass?: string | null;
  segment?: string | null;
  dc?: string | null;
  pos?: string | null;
  barcode?: string | null;
  desc?: string | null;
  statusText?: string | null;
  nmrp?: number | null;
  normalMargin?: number | null;
  supDisc?: number | null;
  sparDisc?: number | null;
  finalCost?: number | null;
  sellingBeforeRound?: number | null;
  sellingAfterRound?: number | null;
  roundingMargin?: number | null;
  finalMargin?: number | null;
  savingOnNmrp?: number | null;
  savingOnMrpPct?: number | null;
  supplierName?: string | null;
  comment?: string | null;
  rank?: number | null;
  avg3Months?: number | null;
  previousMonth?: number | null;
  lastYear?: number | null;
  salesNet?: number | null;
  depQty?: number | null;
  subDepQty?: number | null;
  productClassQty?: number | null;
  segmentRank?: number | null;
  avgPromoQty?: number | null;
  avgPromoValue?: number | null;
  sparContributionBase?: number | null;
  incSales?: number | null;
  salesIncreasePct?: number | null;
  incSales5?: number | null;
  forecastedQty?: number | null;
  forecastedValue?: number | null;
  totalSavings?: number | null;
  supplierContribution?: number | null;
  sparContribution?: number | null;
  outlets?: string | null;
  tabloid?: string | null;
  /** IR template: which IR sizes the line is for, e.g. "T1, T3" (T1 big, T2 medium, T3 small). */
  sizes?: string | null;
}

export interface PromoLineData extends PromoLineExtendedFields {
  id: string;
  promoListId: string;
  productId: string;
  product?: ProductData;
  promoPrice: number;
  /** Head's per-line review comment (shown to staff on rejected/returned lines). */
  headComment?: string | null;
  /** Head's per-line decision from the latest review. */
  headDecision?: 'APPROVED' | 'REJECTED' | null;
  promoDiscount?: number | null;
  dealCost?: number | null;
  scanDiscount?: number | null;
  fundingMechanism?: string | null;
  rebateAmount?: number | null;
  estimatedVolume?: number | null;
  mechanic?: string | null;
  displayType?: string | null;
  featurePosition?: string | null;
  coopSupport?: number | null;
  notes?: string | null;
  // Authoritative server-calculated metrics
  discountAmount?: number;
  discountPercent?: number;
  netCost?: number;
  marginAmount?: number;
  marginPercent?: number;
  forecastRevenue?: number;
  forecastMargin?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ApprovalData {
  id: string;
  promoListId: string;
  reviewerId: string;
  reviewer?: {
    id: string;
    firstName: string;
    lastName: string;
    name?: string;
    email: string;
    role: RoleType;
  };
  action: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'REOPENED';
  comments?: string | null;
  createdAt: Date;
}

export interface PromoListData {
  id: string;
  promoCode: string;
  title: string;
  promoType: PromoType;
  startDate: Date;
  endDate: Date;
  status: PromoStatus;
  version: number;
  notes?: string | null;
  rejectionReason?: string | null;
  createdById: string;
  departmentId: string;
  department?: DepartmentData;
  creator?: {
    id: string;
    firstName: string;
    lastName: string;
    name?: string;
    email: string;
  };
  headApproverId?: string | null;
  headApprover?: {
    id: string;
    firstName: string;
    lastName: string;
    name?: string;
    email: string;
  };
  headApprovedAt?: Date | null;
  /** IR promos: the IR Head who gave the second (final) approval. */
  irHeadApproverId?: string | null;
  irHeadApprovedAt?: Date | null;
  submittedAt?: Date | null;
  promoLines?: PromoLineData[];
  approvals?: ApprovalData[];
  totalVolume?: number;
  totalRevenue?: number;
  totalMargin?: number;
  blendedMarginPercent?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DashboardSummaryResponse {
  drafts: number;
  waitingForMe: number;
  rejected: number;
  approved: number;
  role: RoleType;
  departmentName?: string | null;
}

export type NotificationEventType =
  | 'PROMO_SUBMITTED'
  | 'PROMO_REJECTED'
  | 'PROMO_APPROVED'
  | 'PROMO_REOPENED';

export interface NotificationData {
  id: string;
  userId: string;
  promoListId?: string | null;
  type: NotificationEventType | string;
  title: string;
  message: string;
  isRead: boolean;
  linkUrl?: string | null;
  createdAt: Date;
  readAt?: Date | null;
}

export { RoleType, PromoStatus, PromoType };

