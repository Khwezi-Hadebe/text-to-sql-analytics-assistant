-- 020_dimensions.sql
-- Lookup tables that hold the business rules as data. The loan-status rules match my
-- project 4 (SQL Server) so both projects report the same default rates. Safe to re-run.

CREATE TABLE IF NOT EXISTS mart.dim_region (
    region_code text PRIMARY KEY,
    region_name text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS mart.dim_state (
    state_code  char(2) PRIMARY KEY,
    state_name  text    NOT NULL,
    region_code text    NOT NULL REFERENCES mart.dim_region (region_code)
);

CREATE TABLE IF NOT EXISTS mart.dim_loan_status (
    loan_status  text    PRIMARY KEY,
    status_group text    NOT NULL
        CHECK (status_group IN ('Paid off', 'Defaulted', 'Late 31-120', 'Performing')),
    is_default   boolean NOT NULL,
    is_resolved  boolean NOT NULL,
    CHECK (NOT is_default OR is_resolved)
);

COMMENT ON TABLE mart.dim_region IS 'The four US Census regions.';
COMMENT ON COLUMN mart.dim_region.region_code IS 'NE, MW, S or W.';
COMMENT ON COLUMN mart.dim_region.region_name IS 'Northeast, Midwest, South or West.';

COMMENT ON TABLE mart.dim_state IS 'US states (and DC) with their Census region.';
COMMENT ON COLUMN mart.dim_state.state_code IS 'Two-letter state code, e.g. CA, NY, TX.';
COMMENT ON COLUMN mart.dim_state.state_name IS 'Full state name, e.g. California.';
COMMENT ON COLUMN mart.dim_state.region_code IS 'Census region; join to dim_region.';

COMMENT ON TABLE mart.dim_loan_status IS
    'How each Lending Club loan status counts for risk reporting.';
COMMENT ON COLUMN mart.dim_loan_status.loan_status IS
    'Raw Lending Club status, e.g. Fully Paid, Charged Off, Current.';
COMMENT ON COLUMN mart.dim_loan_status.status_group IS
    'Paid off, Defaulted, Late 31-120 or Performing.';
COMMENT ON COLUMN mart.dim_loan_status.is_default IS
    'True for Charged Off, Default (121+ days late) and the pre-2011 policy charge-offs.';
COMMENT ON COLUMN mart.dim_loan_status.is_resolved IS
    'True when the outcome is known (paid off or defaulted). Default rates divide by resolved loans.';

INSERT INTO mart.dim_region (region_code, region_name) VALUES
    ('NE', 'Northeast'), ('MW', 'Midwest'), ('S', 'South'), ('W', 'West')
ON CONFLICT (region_code) DO UPDATE SET region_name = EXCLUDED.region_name;

-- US Census Bureau regions. DC is in the South, as the Census Bureau counts it.
INSERT INTO mart.dim_state (state_code, state_name, region_code) VALUES
    ('CT', 'Connecticut', 'NE'), ('ME', 'Maine', 'NE'), ('MA', 'Massachusetts', 'NE'),
    ('NH', 'New Hampshire', 'NE'), ('RI', 'Rhode Island', 'NE'), ('VT', 'Vermont', 'NE'),
    ('NJ', 'New Jersey', 'NE'), ('NY', 'New York', 'NE'), ('PA', 'Pennsylvania', 'NE'),
    ('IL', 'Illinois', 'MW'), ('IN', 'Indiana', 'MW'), ('MI', 'Michigan', 'MW'),
    ('OH', 'Ohio', 'MW'), ('WI', 'Wisconsin', 'MW'), ('IA', 'Iowa', 'MW'),
    ('KS', 'Kansas', 'MW'), ('MN', 'Minnesota', 'MW'), ('MO', 'Missouri', 'MW'),
    ('NE', 'Nebraska', 'MW'), ('ND', 'North Dakota', 'MW'), ('SD', 'South Dakota', 'MW'),
    ('DE', 'Delaware', 'S'), ('DC', 'District of Columbia', 'S'), ('FL', 'Florida', 'S'),
    ('GA', 'Georgia', 'S'), ('MD', 'Maryland', 'S'), ('NC', 'North Carolina', 'S'),
    ('SC', 'South Carolina', 'S'), ('VA', 'Virginia', 'S'), ('WV', 'West Virginia', 'S'),
    ('AL', 'Alabama', 'S'), ('KY', 'Kentucky', 'S'), ('MS', 'Mississippi', 'S'),
    ('TN', 'Tennessee', 'S'), ('AR', 'Arkansas', 'S'), ('LA', 'Louisiana', 'S'),
    ('OK', 'Oklahoma', 'S'), ('TX', 'Texas', 'S'),
    ('AZ', 'Arizona', 'W'), ('CO', 'Colorado', 'W'), ('ID', 'Idaho', 'W'),
    ('MT', 'Montana', 'W'), ('NV', 'Nevada', 'W'), ('NM', 'New Mexico', 'W'),
    ('UT', 'Utah', 'W'), ('WY', 'Wyoming', 'W'), ('AK', 'Alaska', 'W'),
    ('CA', 'California', 'W'), ('HI', 'Hawaii', 'W'), ('OR', 'Oregon', 'W'),
    ('WA', 'Washington', 'W')
ON CONFLICT (state_code) DO UPDATE
    SET state_name = EXCLUDED.state_name, region_code = EXCLUDED.region_code;

-- "Does not meet the credit policy" loans (2007 to 2010) map to their underlying outcome.
INSERT INTO mart.dim_loan_status (loan_status, status_group, is_default, is_resolved) VALUES
    ('Fully Paid',                                          'Paid off',    false, true),
    ('Does not meet the credit policy. Status:Fully Paid',  'Paid off',    false, true),
    ('Charged Off',                                         'Defaulted',   true,  true),
    ('Does not meet the credit policy. Status:Charged Off', 'Defaulted',   true,  true),
    ('Default',                                             'Defaulted',   true,  true),
    ('Late (31-120 days)',                                  'Late 31-120', false, false),
    ('Late (16-30 days)',                                   'Performing',  false, false),
    ('In Grace Period',                                     'Performing',  false, false),
    ('Current',                                             'Performing',  false, false)
ON CONFLICT (loan_status) DO UPDATE
    SET status_group = EXCLUDED.status_group,
        is_default   = EXCLUDED.is_default,
        is_resolved  = EXCLUDED.is_resolved;
