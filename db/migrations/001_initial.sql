CREATE TABLE IF NOT EXISTS customers (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  plan text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_logs (
  id bigserial PRIMARY KEY,
  customer_id text NOT NULL,
  service text NOT NULL,
  level text NOT NULL,
  message text NOT NULL,
  logged_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS service_logs_customer_time_idx
  ON service_logs (customer_id, logged_at DESC);

CREATE TABLE IF NOT EXISTS resolved_tickets (
  id text PRIMARY KEY,
  customer_id text,
  subject text NOT NULL,
  body text NOT NULL,
  resolution text NOT NULL,
  resolved_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS resolved_tickets_search_idx
  ON resolved_tickets USING gin (to_tsvector('simple', subject || ' ' || body));

CREATE TABLE IF NOT EXISTS tickets (
  id text PRIMARY KEY,
  customer_id text NOT NULL,
  message text NOT NULL,
  route_type text NOT NULL CHECK (route_type IN ('faq', 'technical', 'complaint', 'action')),
  confidence double precision NOT NULL,
  probabilities jsonb NOT NULL,
  needs_review boolean NOT NULL,
  status text NOT NULL CHECK (
    status IN (
      'draft_pending_approval',
      'diagnostic_draft',
      'escalated',
      'action_pending_approval',
      'reply_sent',
      'action_executed',
      'handed_to_human',
      'rejected'
    )
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tickets_customer_idx ON tickets (customer_id);

CREATE TABLE IF NOT EXISTS approvals (
  id uuid PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reply', 'diagnostic_draft', 'action')),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  proposed_text text,
  action_payload jsonb,
  final_text text,
  edit_distance integer,
  reviewer text,
  execution_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  executed_at timestamptz
);

CREATE INDEX IF NOT EXISTS approvals_status_idx ON approvals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS approvals_ticket_idx ON approvals (ticket_id);

CREATE TABLE IF NOT EXISTS escalations (
  id uuid PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  summary text NOT NULL,
  reason text NOT NULL,
  review_outcome text CHECK (review_outcome IN ('correct', 'incorrect')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS escalations_outcome_idx ON escalations (review_outcome);
CREATE INDEX IF NOT EXISTS escalations_ticket_idx ON escalations (ticket_id);
