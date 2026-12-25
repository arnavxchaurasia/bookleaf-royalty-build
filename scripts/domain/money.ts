/**
 * Immutable INR Money value object backed by integer paise.
 */
export class Money {
  private readonly paise: number;

  private constructor(paise: number) {
    if (!Number.isFinite(paise) || !Number.isInteger(paise)) {
      throw new Error(`Money requires finite integer paise, got: ${String(paise)}`);
    }
    this.paise = paise === 0 ? 0 : paise;
  }

  static fromRupees(rupees: number): Money {
    if (!Number.isFinite(rupees)) {
      throw new Error(`Money.fromRupees requires a finite number, got: ${String(rupees)}`);
    }
    return new Money(Math.round(rupees * 100));
  }

  static fromPaise(paise: number): Money {
    if (!Number.isFinite(paise)) {
      throw new Error(`Money.fromPaise requires a finite number, got: ${String(paise)}`);
    }
    return new Money(Math.round(paise));
  }

  static zero(): Money {
    return new Money(0);
  }

  plus(other: Money): Money {
    return new Money(this.paise + other.paise);
  }

  minus(other: Money): Money {
    return new Money(this.paise - other.paise);
  }

  clampNonNegative(): Money {
    return this.paise < 0 ? Money.zero() : this;
  }

  isZero(): boolean {
    return this.paise === 0;
  }

  isNegative(): boolean {
    return this.paise < 0;
  }

  gte(other: Money): boolean {
    return this.paise >= other.paise;
  }

  lt(other: Money): boolean {
    return this.paise < other.paise;
  }

  equals(other: Money): boolean {
    return this.paise === other.paise;
  }

  toPaise(): number {
    return this.paise;
  }

  toRupees(): number {
    return this.paise / 100;
  }

  format(): string {
    const sign = this.paise < 0 ? "-" : "";
    const absPaise = Math.abs(this.paise);
    const rupees = absPaise / 100;
    if (absPaise % 100 === 0) {
      return `${sign}₹${rupees.toLocaleString("en-IN")}`;
    }
    return `${sign}₹${rupees.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}
