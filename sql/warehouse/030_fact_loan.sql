-- 030_fact_loan.sql
-- Rebuilds mart.fact_loan from stg.loan_raw (every CSV column as text). The loader runs
-- this inside one transaction, so a failed build leaves the previous fact table in place.
--
-- Foreign keys to dim_state and dim_loan_status make the build fail loudly if the file
-- contains a state or status that has no rule, instead of silently dropping loans.

DROP TABLE IF EXISTS mart.fact_loan;
DROP TABLE IF EXISTS mart.portfolio_snapshot;

-- The data's as-of month: the latest payment month anywhere in the file.
CREATE TABLE mart.portfolio_snapshot AS
SELECT max(to_date(last_pymnt_d, 'Mon-YYYY')) AS as_of_month,
       now()                                   AS loaded_at
FROM stg.loan_raw
WHERE id ~ '^[0-9]+$';

CREATE TABLE mart.fact_loan (
    loan_id             bigint        PRIMARY KEY,
    issue_month         date          NOT NULL,
    issue_year          smallint      NOT NULL,
    term_months         smallint      NOT NULL CHECK (term_months IN (36, 60)),
    grade               char(1)       NOT NULL,
    sub_grade           char(2)       NOT NULL,
    interest_rate       numeric(5, 2) NOT NULL,
    installment         numeric(10, 2),
    loan_amount         numeric(12, 2) NOT NULL,
    funded_amount       numeric(12, 2) NOT NULL,
    purpose             text          NOT NULL,
    home_ownership      text,
    employment_years    smallint,
    annual_income       numeric(14, 2),
    income_verification text,
    debt_to_income      numeric(7, 2),
    fico_score          smallint,
    state_code          char(2)       NOT NULL REFERENCES mart.dim_state (state_code),
    loan_status         text          NOT NULL REFERENCES mart.dim_loan_status (loan_status),
    total_payment       numeric(14, 2) NOT NULL,
    principal_repaid    numeric(14, 2) NOT NULL,
    interest_paid       numeric(14, 2) NOT NULL,
    recoveries          numeric(14, 2) NOT NULL,
    last_payment_month  date,
    months_on_book      smallint,
    is_matured          boolean       NOT NULL,
    principal_loss      numeric(14, 2) NOT NULL
);

INSERT INTO mart.fact_loan
WITH typed AS (
    SELECT
        id::bigint                                          AS loan_id,
        to_date(issue_d, 'Mon-YYYY')                        AS issue_month,
        split_part(trim(term), ' ', 1)::smallint            AS term_months,
        grade,
        sub_grade,
        int_rate::numeric                                   AS interest_rate,
        nullif(installment, '')::numeric                    AS installment,
        loan_amnt::numeric                                  AS loan_amount,
        funded_amnt::numeric                                AS funded_amount,
        purpose,
        nullif(home_ownership, '')                          AS home_ownership,
        CASE
            WHEN emp_length = '< 1 year' THEN 0
            WHEN emp_length = '10+ years' THEN 10
            WHEN emp_length ~ '^[0-9]+ years?$' THEN split_part(emp_length, ' ', 1)::smallint
        END                                                 AS employment_years,
        nullif(annual_inc, '')::numeric                     AS annual_income,
        nullif(verification_status, '')                     AS income_verification,
        nullif(dti, '')::numeric                            AS debt_to_income,
        round((nullif(fico_range_low, '')::numeric + nullif(fico_range_high, '')::numeric) / 2)
                                                            AS fico_score,
        addr_state                                          AS state_code,
        loan_status,
        coalesce(nullif(total_pymnt, '')::numeric, 0)       AS total_payment,
        coalesce(nullif(total_rec_prncp, '')::numeric, 0)   AS principal_repaid,
        coalesce(nullif(total_rec_int, '')::numeric, 0)     AS interest_paid,
        coalesce(nullif(recoveries, '')::numeric, 0)        AS recoveries,
        to_date(nullif(last_pymnt_d, ''), 'Mon-YYYY')       AS last_payment_month
    FROM stg.loan_raw
    -- The file ends with "Total amount funded in policy code ..." summary lines.
    WHERE id ~ '^[0-9]+$'
)
SELECT
    t.loan_id,
    t.issue_month,
    extract(year FROM t.issue_month)::smallint,
    t.term_months,
    t.grade,
    t.sub_grade,
    t.interest_rate,
    t.installment,
    t.loan_amount,
    t.funded_amount,
    t.purpose,
    t.home_ownership,
    t.employment_years,
    t.annual_income,
    t.income_verification,
    t.debt_to_income,
    t.fico_score,
    t.state_code,
    t.loan_status,
    t.total_payment,
    t.principal_repaid,
    t.interest_paid,
    t.recoveries,
    t.last_payment_month,
    -- Lending Club gives no charge-off date; months to the last payment is the usual proxy.
    (extract(year FROM age(t.last_payment_month, t.issue_month)) * 12
        + extract(month FROM age(t.last_payment_month, t.issue_month)))::smallint,
    (t.issue_month + make_interval(months => t.term_months)) <= s.as_of_month,
    CASE
        WHEN ls.is_default
            THEN greatest(t.funded_amount - t.principal_repaid - t.recoveries, 0)
        ELSE 0
    END
FROM typed AS t
CROSS JOIN mart.portfolio_snapshot AS s
JOIN mart.dim_loan_status AS ls ON ls.loan_status = t.loan_status;

-- The join above would drop loans whose status has no rule; refuse to finish if any did.
DO $$
DECLARE
    staged_loans bigint;
    built_loans  bigint;
BEGIN
    SELECT count(*) INTO staged_loans FROM stg.loan_raw WHERE id ~ '^[0-9]+$';
    SELECT count(*) INTO built_loans FROM mart.fact_loan;
    IF staged_loans <> built_loans THEN
        RAISE EXCEPTION 'fact_loan has % loans but staging has %: a loan status has no rule in dim_loan_status',
            built_loans, staged_loans;
    END IF;
END $$;

CREATE INDEX fact_loan_issue_year_idx ON mart.fact_loan (issue_year);
CREATE INDEX fact_loan_grade_idx ON mart.fact_loan (grade);
CREATE INDEX fact_loan_state_idx ON mart.fact_loan (state_code);
CREATE INDEX fact_loan_status_idx ON mart.fact_loan (loan_status);

COMMENT ON TABLE mart.portfolio_snapshot IS 'One row: the month the data runs to, and when it was loaded.';
COMMENT ON COLUMN mart.portfolio_snapshot.as_of_month IS 'Latest payment month in the data (first of the month).';
COMMENT ON COLUMN mart.portfolio_snapshot.loaded_at IS 'When the warehouse was last rebuilt.';

COMMENT ON TABLE mart.fact_loan IS 'One row per personal loan issued by Lending Club, 2007 to 2018. Amounts in US dollars.';
COMMENT ON COLUMN mart.fact_loan.loan_id IS 'Lending Club loan id.';
COMMENT ON COLUMN mart.fact_loan.issue_month IS 'Month the loan was issued (first of the month).';
COMMENT ON COLUMN mart.fact_loan.issue_year IS 'Year the loan was issued: the vintage.';
COMMENT ON COLUMN mart.fact_loan.term_months IS 'Loan term: 36 or 60 months.';
COMMENT ON COLUMN mart.fact_loan.grade IS 'Lending Club risk grade, A (safest) to G (riskiest).';
COMMENT ON COLUMN mart.fact_loan.sub_grade IS 'Risk sub-grade A1 to G5.';
COMMENT ON COLUMN mart.fact_loan.interest_rate IS 'Annual interest rate in percent, e.g. 13.99.';
COMMENT ON COLUMN mart.fact_loan.installment IS 'Monthly instalment.';
COMMENT ON COLUMN mart.fact_loan.loan_amount IS 'Amount the borrower applied for.';
COMMENT ON COLUMN mart.fact_loan.funded_amount IS 'Amount lent. Use this for portfolio size and exposure.';
COMMENT ON COLUMN mart.fact_loan.purpose IS 'Loan purpose in snake_case, e.g. debt_consolidation, credit_card, home_improvement, small_business.';
COMMENT ON COLUMN mart.fact_loan.home_ownership IS 'MORTGAGE, RENT, OWN, ANY, OTHER or NONE.';
COMMENT ON COLUMN mart.fact_loan.employment_years IS 'Years employed, 0 (under 1) to 10 (10 or more). Null when unknown.';
COMMENT ON COLUMN mart.fact_loan.annual_income IS 'Self-reported annual income.';
COMMENT ON COLUMN mart.fact_loan.income_verification IS 'Verified, Source Verified or Not Verified.';
COMMENT ON COLUMN mart.fact_loan.debt_to_income IS 'Debt-to-income ratio in percent (monthly debt payments over monthly income).';
COMMENT ON COLUMN mart.fact_loan.fico_score IS 'FICO credit score at application (midpoint of the reported range).';
COMMENT ON COLUMN mart.fact_loan.state_code IS 'Borrower state; join to dim_state for name and region.';
COMMENT ON COLUMN mart.fact_loan.loan_status IS 'Status at the as-of month; join to dim_loan_status for is_default and is_resolved.';
COMMENT ON COLUMN mart.fact_loan.total_payment IS 'Everything the borrower has paid so far.';
COMMENT ON COLUMN mart.fact_loan.principal_repaid IS 'Principal repaid so far.';
COMMENT ON COLUMN mart.fact_loan.interest_paid IS 'Interest paid so far.';
COMMENT ON COLUMN mart.fact_loan.recoveries IS 'Amount recovered after charge-off.';
COMMENT ON COLUMN mart.fact_loan.last_payment_month IS 'Month of the last payment received.';
COMMENT ON COLUMN mart.fact_loan.months_on_book IS 'Months from issue to last payment.';
COMMENT ON COLUMN mart.fact_loan.is_matured IS 'True when the full term has passed by the as-of month, so the loan had its full chance to default.';
COMMENT ON COLUMN mart.fact_loan.principal_loss IS 'For defaulted loans: funded_amount - principal_repaid - recoveries (never below 0). Zero otherwise.';

ANALYZE mart.fact_loan;
