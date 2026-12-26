export interface Customer {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly plan: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface ServiceLog {
  readonly id: number;
  readonly customerId: string;
  readonly service: string;
  readonly level: string;
  readonly message: string;
  readonly loggedAt: string;
}

export interface SimilarTicket {
  readonly id: string;
  readonly customerId: string | null;
  readonly subject: string;
  readonly body: string;
  readonly resolution: string;
  readonly resolvedAt: string;
}
