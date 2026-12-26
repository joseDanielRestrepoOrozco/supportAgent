import { Pool } from 'pg';
import { loadDatabaseConfig } from '../src/core/config.js';

const customers = [
  {
    id: 'cust-1001',
    name: 'Acme Corp',
    email: 'ops@acme.test',
    plan: 'pro',
    metadata: { region: 'latam', seats: 25 },
  },
  {
    id: 'cust-1002',
    name: 'Globex',
    email: 'support@globex.test',
    plan: 'starter',
    metadata: { region: 'latam', seats: 4 },
  },
];

const logs = [
  {
    customerId: 'cust-1001',
    service: 'api',
    level: 'error',
    message: 'Upstream timeout while calling billing provider.',
    minutesAgo: 35,
  },
  {
    customerId: 'cust-1001',
    service: 'webhook',
    level: 'warn',
    message: 'Retry scheduled for invoice.sync event.',
    minutesAgo: 20,
  },
  {
    customerId: 'cust-1002',
    service: 'auth',
    level: 'error',
    message: 'Invalid credentials for user login.',
    minutesAgo: 10,
  },
];

const resolvedTickets = [
  {
    id: 'resolved-001',
    customerId: 'cust-1001',
    subject: 'How do I reset my password?',
    body: 'A user cannot log in and needs to reset their password.',
    resolution: 'Open Account > Security > Reset password and follow the email link.',
  },
  {
    id: 'resolved-002',
    customerId: 'cust-1002',
    subject: 'Invoice shows duplicate charge',
    body: 'The customer was charged twice for the March invoice and requested a refund.',
    resolution: 'Verified duplicate charge, refunded the second payment and shared the reference.',
  },
  {
    id: 'resolved-003',
    customerId: 'cust-1001',
    subject: 'Webhook requests time out',
    body: 'Webhook deliveries fail with upstream timeout errors.',
    resolution: 'Increased webhook timeout and retried queued deliveries.',
  },
];

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: loadDatabaseConfig().url });

  try {
    await Promise.all(
      customers.map((customer) =>
        pool.query(
          `INSERT INTO customers (id, name, email, plan, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             email = EXCLUDED.email,
             plan = EXCLUDED.plan,
             metadata = EXCLUDED.metadata`,
          [
            customer.id,
            customer.name,
            customer.email,
            customer.plan,
            JSON.stringify(customer.metadata),
          ],
        ),
      ),
    );

    const existingLogs = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM service_logs',
    );
    if ((existingLogs.rows[0]?.count ?? 0) === 0) {
      await Promise.all(
        logs.map((log) =>
          pool.query(
            `INSERT INTO service_logs (customer_id, service, level, message, logged_at)
             VALUES ($1, $2, $3, $4, now() - ($5 * interval '1 minute'))`,
            [log.customerId, log.service, log.level, log.message, log.minutesAgo],
          ),
        ),
      );
    }

    await Promise.all(
      resolvedTickets.map((ticket) =>
        pool.query(
          `INSERT INTO resolved_tickets (id, customer_id, subject, body, resolution)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET
             customer_id = EXCLUDED.customer_id,
             subject = EXCLUDED.subject,
             body = EXCLUDED.body,
             resolution = EXCLUDED.resolution`,
          [ticket.id, ticket.customerId, ticket.subject, ticket.body, ticket.resolution],
        ),
      ),
    );

    process.stdout.write(
      `Seeded ${customers.length} customers, ${logs.length} service logs and ${resolvedTickets.length} resolved tickets.\n`,
    );
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  await main();
}
