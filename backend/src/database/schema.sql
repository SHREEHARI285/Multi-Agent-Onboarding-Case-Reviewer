CREATE TABLE IF NOT EXISTS onboarding_cases (
  id TEXT PRIMARY KEY NOT NULL,
  case_reference TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL CHECK(customer_type IN ('RETAIL','SME')),
  identity_details TEXT NOT NULL CHECK(json_valid(identity_details)),
  address_details TEXT NOT NULL CHECK(json_valid(address_details)),
  employment_details TEXT NOT NULL CHECK(json_valid(employment_details)),
  risk_indicators TEXT NOT NULL CHECK(json_valid(risk_indicators)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS case_documents (
  id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL REFERENCES onboarding_cases(id),
  document_type TEXT NOT NULL CHECK(document_type IN ('IDENTITY','ADDRESS_PROOF','BUSINESS_REGISTRATION','REPRESENTATIVE_IDENTITY')),
  document_reference TEXT NOT NULL,
  document_data TEXT NOT NULL CHECK(json_valid(document_data)),
  verification_status TEXT NOT NULL CHECK(verification_status IN ('VERIFIED','UNVERIFIED','INVALID')),
  created_at TEXT NOT NULL,
  UNIQUE(case_id, document_reference)
) STRICT;

CREATE TABLE IF NOT EXISTS review_runs (
  id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL REFERENCES onboarding_cases(id),
  autonomy_mode TEXT NOT NULL CHECK(autonomy_mode IN ('HUMAN_APPROVAL_REQUIRED','HUMAN_REVIEW_ON_EXCEPTION')),
  workflow_status TEXT NOT NULL CHECK(workflow_status IN ('PENDING','RUNNING','AWAITING_HUMAN_APPROVAL','AWAITING_EXCEPTION_REVIEW','COMPLETED','FAILED')),
  recommendation TEXT CHECK(recommendation IN ('APPROVE','REJECT','MANUAL_REVIEW')),
  final_reason TEXT,
  risk_level TEXT CHECK(risk_level IN ('LOW','MEDIUM','HIGH')),
  requires_human_review INTEGER NOT NULL DEFAULT 0 CHECK(requires_human_review IN (0,1)),
  final_outcome TEXT CHECK(final_outcome IN ('APPROVE','REJECT')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  CHECK((workflow_status = 'COMPLETED') = (final_outcome IS NOT NULL)),
  CHECK((workflow_status IN ('COMPLETED','FAILED')) = (completed_at IS NOT NULL)),
  CHECK(requires_human_review = (workflow_status IN ('AWAITING_HUMAN_APPROVAL','AWAITING_EXCEPTION_REVIEW')))
) STRICT;
CREATE INDEX IF NOT EXISTS reviews_by_case ON review_runs(case_id, started_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_review ON review_runs(case_id)
  WHERE workflow_status IN ('PENDING','RUNNING','AWAITING_HUMAN_APPROVAL','AWAITING_EXCEPTION_REVIEW');

CREATE TABLE IF NOT EXISTS agent_executions (
  id TEXT PRIMARY KEY NOT NULL,
  review_run_id TEXT NOT NULL REFERENCES review_runs(id),
  agent_name TEXT NOT NULL CHECK(agent_name IN ('DOCUMENT_COMPLETENESS','IDENTITY_CONSISTENCY','RISK_INDICATOR','RECOMMENDATION')),
  execution_status TEXT NOT NULL CHECK(execution_status IN ('PENDING','RUNNING','SUCCEEDED','FAILED','SKIPPED')),
  attempt_number INTEGER NOT NULL CHECK(attempt_number BETWEEN 1 AND 2),
  input_json TEXT CHECK(json_valid(input_json)),
  output_json TEXT CHECK(json_valid(output_json)),
  error_message TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE(review_run_id, agent_name, attempt_number)
) STRICT;

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY,
  review_run_id TEXT NOT NULL REFERENCES review_runs(id),
  event_type TEXT NOT NULL,
  event_details TEXT NOT NULL CHECK(json_valid(event_details)),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS audit_by_run ON audit_events(review_run_id, id);

CREATE TABLE IF NOT EXISTS human_decisions (
  id TEXT PRIMARY KEY NOT NULL,
  review_run_id TEXT NOT NULL REFERENCES review_runs(id),
  decision TEXT NOT NULL CHECK(decision IN ('APPROVE','REJECT','RETURN_FOR_REVIEW')),
  reviewer_name TEXT NOT NULL CHECK(length(trim(reviewer_name)) BETWEEN 1 AND 100),
  comments TEXT NOT NULL CHECK(length(trim(comments)) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS decisions_by_run ON human_decisions(review_run_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_final_human_decision ON human_decisions(review_run_id)
  WHERE decision IN ('APPROVE','REJECT');
