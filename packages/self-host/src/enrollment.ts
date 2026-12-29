import crypto from "node:crypto";

export interface EnrollmentTokenRecord {
  readonly tokenHash: string;
  readonly installationId: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly claimedByUserId: string | null;
  readonly claimedAt: string | null;
}

export interface EnrollmentClaimResult {
  readonly ok: boolean;
  readonly code:
    "CLAIMED" | "INVALID_TOKEN" | "EXPIRED" | "ALREADY_CLAIMED" | "INSTALLATION_MISMATCH";
  readonly operatorUserId: string | null;
  readonly message: string;
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.byteLength !== bufB.byteLength) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Single-use, expiring, operator-issued initial owner enrollment store.
 * Never promotes the first public signup to an administrator.
 */
export class OperatorEnrollmentService {
  private readonly installationId: string;
  private token: EnrollmentTokenRecord | null = null;
  private operatorUserIds = new Set<string>();
  private claiming = false;

  constructor(installationId: string) {
    this.installationId = installationId;
  }

  issueToken(
    ttlMs = 15 * 60 * 1000,
    now = Date.now(),
  ): {
    readonly rawToken: string;
    readonly record: EnrollmentTokenRecord;
  } {
    if (this.operatorUserIds.size > 0) {
      throw new Error(
        "ENROLLMENT_CLOSED: Initial instance operator is already enrolled. Use CLI recovery for changes.",
      );
    }
    const rawToken = `orb_enroll_${crypto.randomBytes(24).toString("base64url")}`;
    const record: EnrollmentTokenRecord = {
      tokenHash: hashToken(rawToken),
      installationId: this.installationId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      claimedByUserId: null,
      claimedAt: null,
    };
    this.token = record;
    return { rawToken, record };
  }

  /**
   * Serialized atomic claim so concurrent requests always allow at most one winner.
   */
  async claim(params: {
    readonly rawToken: string;
    readonly installationId: string;
    readonly userId: string;
    readonly now?: number;
  }): Promise<EnrollmentClaimResult> {
    if (this.claiming) {
      return {
        ok: false,
        code: "ALREADY_CLAIMED",
        operatorUserId: null,
        message: "Enrollment claim already in progress.",
      };
    }
    this.claiming = true;
    try {
      const now = params.now ?? Date.now();
      if (params.installationId !== this.installationId) {
        return {
          ok: false,
          code: "INSTALLATION_MISMATCH",
          operatorUserId: null,
          message: "Enrollment token does not belong to this installation.",
        };
      }
      if (!this.token) {
        return {
          ok: false,
          code: "INVALID_TOKEN",
          operatorUserId: null,
          message: "No active operator enrollment token exists.",
        };
      }
      if (this.token.claimedByUserId !== null || this.operatorUserIds.size > 0) {
        return {
          ok: false,
          code: "ALREADY_CLAIMED",
          operatorUserId: null,
          message: "Operator enrollment token has already been used.",
        };
      }
      if (now > Date.parse(this.token.expiresAt)) {
        return {
          ok: false,
          code: "EXPIRED",
          operatorUserId: null,
          message: "Operator enrollment token has expired.",
        };
      }
      const presentedHash = hashToken(params.rawToken);
      if (!timingSafeHexEqual(presentedHash, this.token.tokenHash)) {
        return {
          ok: false,
          code: "INVALID_TOKEN",
          operatorUserId: null,
          message: "Invalid operator enrollment token.",
        };
      }
      this.token = {
        ...this.token,
        claimedByUserId: params.userId,
        claimedAt: new Date(now).toISOString(),
      };
      this.operatorUserIds.add(params.userId);
      return {
        ok: true,
        code: "CLAIMED",
        operatorUserId: params.userId,
        message: "Initial instance operator enrolled successfully.",
      };
    } finally {
      this.claiming = false;
    }
  }

  isInstanceOperator(userId: string): boolean {
    return this.operatorUserIds.has(userId);
  }

  getPublicStatus() {
    return {
      installationId: this.installationId,
      operatorCount: this.operatorUserIds.size,
      enrollmentOpen:
        this.operatorUserIds.size === 0 &&
        this.token !== null &&
        this.token.claimedByUserId === null,
      expiresAt: this.token?.expiresAt ?? null,
    };
  }

  exportSnapshot(): {
    readonly token: EnrollmentTokenRecord | null;
    readonly operatorUserIds: readonly string[];
  } {
    return { token: this.token, operatorUserIds: [...this.operatorUserIds] };
  }

  restoreSnapshot(snapshot: {
    readonly token: EnrollmentTokenRecord | null;
    readonly operatorUserIds: readonly string[];
  }): void {
    this.token = snapshot.token;
    this.operatorUserIds = new Set(snapshot.operatorUserIds);
  }
}
